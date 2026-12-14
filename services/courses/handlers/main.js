const { randomUUID } = require('node:crypto')
const { check, put, remove, query, transact } = require('../../shared/node/db')
const { endpoint, docs } = require('../../shared/node/api')
const { course, managedCourse, schedules, purchases, mine, updatePurchase } = require('../../shared/node/domain')

// Entrega el contrato OpenAPI de cursos.
exports.Lambda_Doc = docs(require('../openapi.json'))

const batchSize = 8
// Comprueba que el texto tenga contenido y respete el límite de caracteres.
const validText = (value, max) => typeof value === 'string' && value.trim() && value.length <= max

// Comprueba que la fecha exista y tenga el formato AAAA-MM-DD.
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false
  // La conversión inversa detecta fechas normalizadas, como el 31 de febrero.
  return Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value)
}

// Valida los datos del curso y redondea el precio a dos decimales.
function fields({ nombre, descripcion, inicio, fin, precio, modulos }) {
  check(validText(nombre, 100) && validText(descripcion, 700))
  check(validDate(inicio) && validDate(fin) && inicio <= fin)
  check(Number.isFinite(precio) && precio > 0 && precio <= 100000)
  check(Array.isArray(modulos) && modulos.length <= 50 && modulos.every(m => validText(m, 200)))
  return {
    nombre: nombre.trim(), descripcion, inicio, fin,
    precio: Number(precio.toFixed(2)), informacion: { modulos }
  }
}

// Oculta el DNI y la clave interna del instructor en la respuesta.
function publicCourse(item) {
  const copy = { ...item }
  delete copy.instructor_dni
  delete copy.tenant_instructor
  return copy
}

// Crea el curso y asigna como responsable al instructor de la sesión.
exports.Lambda_CrearCurso = endpoint(async (user, data) => {
  check(user.rol === 'instructor', 403, 'Solo los instructores pueden crear cursos.')
  const item = { ...fields(data), curso_id: randomUUID(), tenant_id: user.tenant, instructor_dni: user.dni,
    instructor_nombre: user.full_name, tenant_instructor: user.tenant + '#' + user.dni }
  await transact([put('curso', item, 'attribute_not_exists(curso_id)')])
  return { curso_id: item.curso_id }
})

// Devuelve la información pública de un curso de la institución.
exports.Lambda_BuscarCurso = endpoint(async (user, data) => {
  return publicCourse(await course(user, data.curso_id))
})

// Filtra el catálogo autorizado con los resultados del buscador.
async function searchCourses(rows, tenant, q) {
  if (!q.trim()) return rows
  const result = await fetch(process.env.FASTAPI_URL + '/buscar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenant_id: tenant, q }),
    signal: AbortSignal.timeout(6000)
  })
  check(result.ok, 503, 'Buscador temporalmente no disponible.')

  const ids = new Set(await result.json())
  return rows.filter(item => ids.has(item.curso_id))
}

// Añade los horarios y las matrículas que puede consultar el perfil actual.
async function courseDetails(item, { student, manage, own }) {
  const [horarios, records] = await Promise.all([schedules(item), manage ? purchases(item) : own])
  const matriculas = records
    .filter(record => record.curso_id === item.curso_id && (student || record.estado === 'inscrito'))
    .map(({ horario_id, alumno_nombre, estado }) => ({ horario_id, alumno_nombre, estado }))
  return { ...publicCourse(item), horarios, matriculas }
}

// Reúne los cursos visibles para el usuario y aplica la búsqueda solicitada.
exports.Lambda_ListarCursos = endpoint(async (user, { q = '', vista }) => {
  check(typeof q === 'string' && q.length <= 100)
  const student = user.rol === 'alumno'
  const teaching = user.rol === 'instructor' && vista !== 'catalogo'
  const catalog = teaching
    ? await query('curso', 'tenant_instructor', user.tenant + '#' + user.dni, 'tenant_instructor_index')
    : await query('curso', 'tenant_id', user.tenant)
  const rows = await searchCourses(catalog, user.tenant, q)
  const access = { student, manage: teaching || user.rol === 'admin', own: student ? await mine(user) : [] }

  // Limitar el paralelismo evita una ráfaga de lecturas por cada búsqueda.
  const cursos = []
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize)
    const page = await Promise.all(batch.map(item => courseDetails(item, access)))
    cursos.push(...page.filter(item => !student || item.horarios.length))
  }
  return { perfil: user, cursos }
})

// Actualiza el curso y sus compras en una sola transacción.
exports.Lambda_ModiCurso = endpoint(async (user, data) => {
  const current = await managedCourse(user, data.curso_id)
  const next = fields(data)
  const item = { ...current, ...next, informacion: { ...current.informacion, ...next.informacion } }
  // Las matrículas confirmadas conservan el precio de la inscripción.
  const updates = (await purchases(item)).map(r => updatePurchase(r, {
    curso_nombre: item.nombre, fecha_inicio: item.inicio, fecha_fin: item.fin,
    precio: r.estado === 'inscrito' ? r.precio : item.precio
  }))
  await transact([put('curso', item, 'attribute_exists(curso_id)'), ...updates])
  return { curso_id: item.curso_id }
})

// Elimina el curso solo si ya no tiene horarios ni compras.
exports.Lambda_EliminarCurso = endpoint(async (user, { curso_id }) => {
  const item = await managedCourse(user, curso_id)
  const hasDependencies = (await schedules(item)).length || (await purchases(item)).length
  check(!hasDependencies, 409, 'Retira primero los horarios sin inscripciones.')
  const key = { tenant_id: user.tenant, curso_id }
  await transact([remove('curso', key, 'attribute_exists(curso_id)')])
  return { curso_id }
})
