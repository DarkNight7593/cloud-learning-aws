import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const base = 'http://127.0.0.1:' + (process.env.PORT || '4173') + '/api/'
const tenant_id = 'udemy'
const password = 'CampusLocal!2026'
// Genera un identificador ficticio de ocho dígitos para las pruebas.
const id = () => String(randomInt(30000000, 89999999))
// Prepara una cuenta de prueba con la institución y el perfil indicados.
const account = (rol, dni, full_name) => ({ tenant_id, rol, dni, password, full_name })

// Crea un cliente de prueba que mantiene su propia cookie de sesión.
function client() {
  let cookie = ''
  // Envía una petición y comprueba que la API devuelva el código esperado.
  return async (path, data, expected = 200, method = data ? 'POST' : 'GET') => {
    const response = await fetch(base + path, {
      method,
      headers: { cookie, 'content-type': 'application/json', 'x-campus': 'web' },
      body: data && JSON.stringify(data),
      signal: AbortSignal.timeout(15000)
    })
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
    const result = await response.json()
    assert.equal(response.status, expected, path + ' · ' + response.status + ' · ' + (result?.error || ''))
    return result
  }
}

// Espera con un límite de tiempo a que los consumidores reflejen el cambio.
async function eventually(action) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await action()) return
    await sleep(600)
  }
  assert.fail('Evento no procesado a tiempo')
}

const admin = client()
const teacher = client()
const colleague = client()
const student = client()
const other = client()
const instructor = account('instructor', id(), 'Docente de prueba')
const alumno = account('alumno', id(), 'Estudiante de prueba')

assert.equal((await student('org/listar')).length, 3)
await student('usuario/crear', instructor, 401)
await student('usuario/crear', { ...alumno, rol: 'admin' }, 403)
await admin('usuario/login', account('admin', '90000001'))
await admin('usuario/crear', instructor)
await teacher('usuario/login', instructor)
await student('usuario/crear', alumno)
await student('usuario/login', alumno)
await student('usuario/listar', {}, 403)
await colleague('usuario/login', account('instructor', '20000001'))
await other('usuario/login', { ...account('instructor', '20000001'), tenant_id: 'edutec' })
console.log('OK · registro, login, permisos de registro y aislamiento de usuarios')

const searchTerm = id()
const course = {
  nombre: 'Laboratorio ' + searchTerm,
  descripcion: 'Sesión de pruebas',
  inicio: '2027-01-01',
  fin: '2027-04-01',
  precio: 49.50,
  modulos: ['Consultas', 'Laboratorio']
}
await student('curso/crear', course, 403)
await teacher('curso/crear', { ...course, inicio: '2027-02-31' }, 400)
const { curso_id } = await teacher('curso/crear', course)
const detailPath = 'curso/buscar?curso_id=' + curso_id
await other(detailPath, undefined, 404)
await student('curso/listar?tenant_id=edutec', undefined, 403)
const detail = await student(detailPath)
assert.equal(detail.nombre, course.nombre)
assert.equal('instructor_dni' in detail, false)
assert.equal('tenant_instructor' in detail, false)
console.log('OK · fechas válidas y datos públicos del curso')

const horario = { curso_id, dias: ['Martes'], inicio_hora: '10:00', fin_hora: '11:00' }
await colleague('horario/crear', horario, 403)
const { horario_id } = await teacher('horario/crear', horario)
await teacher('horario/crear', horario, 409)
await teacher('horario/modificar', { ...horario, horario_id, inicio_hora: '09:30' }, 200, 'PUT')
await eventually(async () => {
  const { cursos } = await student('curso/listar?q=' + searchTerm)
  return cursos.some(c => c.curso_id === curso_id)
})
console.log('OK · instructor responsable, horarios sin solapamiento y búsqueda tras el stream')

const enrollment = { curso_id, horario_id, estado: 'reservado' }
// Consulta los estudiantes confirmados del curso de prueba.
const enrolled = async () => (await teacher('compra/listar?curso_id=' + curso_id)).compras
// Cuenta los objetos de compras de la institución en S3 local.
const count = async () => (await student('arquitectura')).objetos
const before = await count()
await student('compra/comprar', enrollment)
await eventually(async () => await count() === before + 1)
assert.equal((await enrolled()).length, 0)
await student('compra/comprar', enrollment, 409)
await student('compra/eliminar', enrollment, 200, 'DELETE')
await eventually(async () => await count() === before)

const confirmed = { ...enrollment, estado: 'inscrito' }
await student('compra/comprar', enrollment)
await student('compra/comprar', confirmed)
await student('compra/comprar', confirmed, 409)
await eventually(async () => (await enrolled()).length === 1)
await teacher('horario/eliminar', { curso_id, horario_id }, 409, 'DELETE')
await teacher('curso/eliminar', { curso_id }, 409, 'DELETE')
await eventually(async () => await count() === before + 1)
await student('usuario/logout', {})
await student('curso/listar', undefined, 401)
console.log('OK · carrito, S3, cancelación, inscripción, control de duplicados, listado y logout')
