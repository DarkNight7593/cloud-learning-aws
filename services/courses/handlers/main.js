const { randomUUID } = require('node:crypto')
const { check, put, remove, query, transact } = require('../../shared/node/db')
const { endpoint, docs } = require('../../shared/node/api')
const { course, schedules, purchases, mine, updatePurchase } = require('../../shared/node/domain')

exports.Lambda_Doc = docs(require('../openapi.json'))

function fields(data) {
  const { nombre, descripcion, inicio, fin, precio, modulos } = data
  const valid = (s,n) => typeof s === 'string' && s.trim() && s.length <= n
  check(valid(nombre,100) && valid(descripcion,700))
  check([inicio,fin].every(d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d)) && inicio <= fin)
  check(Number.isFinite(precio) && precio > 0 && precio <= 100000)
  check(Array.isArray(modulos) && modulos.length <= 50 && modulos.every(m => valid(m,200)))
  return { nombre: nombre.trim(), descripcion, inicio, fin, precio: Number(precio.toFixed(2)), informacion: { modulos } }
}

exports.Lambda_CrearCurso = endpoint(async (user, data) => {
  check(user.rol === 'instructor',403,'Solo los instructores pueden crear cursos.')
  const item = { ...fields(data), curso_id: randomUUID(), tenant_id: user.tenant, instructor_dni: user.dni,
    instructor_nombre: user.full_name, tenant_instructor: user.tenant + '#' + user.dni }
  await transact([put('curso', item, 'attribute_not_exists(curso_id)')])
  return { curso_id: item.curso_id }
})

exports.Lambda_BuscarCurso = endpoint(async (user, data) => {
  const item = await course(user, data.curso_id)
  delete item.instructor_dni
  delete item.tenant_instructor
  return item
})

exports.Lambda_ListarCursos = endpoint(async (user, { q = '', vista }) => {
  check(typeof q === 'string' && q.length <= 100)
  const student = user.rol === 'alumno'
  const teaching = user.rol === 'instructor' && vista !== 'catalogo'
  let rows = teaching
    ? await query('curso','tenant_instructor',user.tenant + '#' + user.dni,'tenant_instructor_index')
    : await query('curso','tenant_id',user.tenant)
  if (q.trim()) {
    const result = await fetch(process.env.FASTAPI_URL + '/buscar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant_id: user.tenant, q }), signal: AbortSignal.timeout(6000)
    })
    check(result.ok,503,'Buscador temporalmente no disponible.')
    const ids = await result.json()
    rows = rows.filter(c => ids.includes(c.curso_id))
  }
  const own = student ? await mine(user) : []
  const cursos = []
  for (let i = 0; i < rows.length; i += 8) {
    const page = await Promise.all(rows.slice(i,i+8).map(async item => {
      const editable = teaching || user.rol === 'admin'
      const [horarios, records] = await Promise.all([schedules(item), editable ? purchases(item) : own])
      const matriculas = records.filter(r => r.curso_id === item.curso_id && (student || r.estado === 'inscrito'))
        .map(({ horario_id, alumno_nombre, estado }) => ({ horario_id, alumno_nombre, estado }))
      delete item.instructor_dni
      delete item.tenant_instructor
      return { ...item, horarios, matriculas }
    }))
    cursos.push(...page.filter(c => !student || c.horarios.length))
  }
  return { perfil: user, cursos }
})

exports.Lambda_ModiCurso = endpoint(async (user, data) => {
  const current = await course(user, data.curso_id, true)
  const next = fields(data)
  const item = { ...current, ...next, informacion: { ...current.informacion, ...next.informacion } }
  const updates = (await purchases(item)).map(r => updatePurchase(r, {
    curso_nombre: item.nombre, fecha_inicio: item.inicio, fecha_fin: item.fin,
    precio: r.estado === 'inscrito' ? r.precio : item.precio
  }))
  await transact([put('curso',item,'attribute_exists(curso_id)'), ...updates])
  return { curso_id: item.curso_id }
})

exports.Lambda_EliminarCurso = endpoint(async (user, { curso_id }) => {
  const item = await course(user, curso_id, true)
  check(!(await schedules(item)).length && !(await purchases(item)).length,409,'Retira primero los horarios sin inscripciones.')
  await transact([remove('curso',{ tenant_id: user.tenant, curso_id }, 'attribute_exists(curso_id)')])
  return { curso_id }
})
