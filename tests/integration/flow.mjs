import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const base = 'http://127.0.0.1:'+(process.env.PORT || '4173')+'/api/'
const tenant_id = 'udemy'
const password = 'CampusLocal!2026'
const id = () => String(randomInt(30000000,89999999))

function client() {
  let cookie = ''
  return async (path, data, expected = 200, method = data ? 'POST' : 'GET') => {
    const response = await fetch(base+path, {
      method, headers: { cookie, 'content-type':'application/json','x-campus':'web' },
      body:data && JSON.stringify(data), signal: AbortSignal.timeout(15000)
    })
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
    const result = await response.json()
    assert.equal(response.status, expected, path+' · '+response.status+' · '+(result?.error || ''))
    return result
  }
}

async function eventually(action) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await action()) return
    await sleep(600)
  }
  assert.fail('Evento no procesado a tiempo')
}

const admin = client(), teacher = client(), student = client(), other = client()
const account = (rol,dni,full_name) => ({ tenant_id, rol, dni, password, full_name })
const instructor = account('instructor',id(),'Docente de prueba')
const alumno = account('alumno',id(),'Estudiante de prueba')

assert.equal((await student('org/listar')).length,3)
await student('usuario/crear',instructor,401)
await student('usuario/crear',{...alumno,rol:'admin'},403)
await admin('usuario/login',account('admin','90000001'))
await admin('usuario/crear',instructor)
await teacher('usuario/login',instructor)
await student('usuario/crear',alumno)
await student('usuario/login',alumno)
await student('usuario/listar',{},403)
await other('usuario/login',{...account('instructor','20000001'),tenant_id:'edutec'})
console.log('OK · registro, login, permisos de registro y aislamiento de usuarios')

const course = { nombre:'Laboratorio '+id(), descripcion:'Sesión de pruebas', inicio:'2027-01-01',
  fin:'2027-04-01', precio:49.50, modulos:['Consultas','Laboratorio'] }
await student('curso/crear',course,403)
const { curso_id } = await teacher('curso/crear',course)
await other('curso/buscar?curso_id='+curso_id,undefined,404)
await student('curso/listar?tenant_id=edutec',undefined,403)
const horario = { curso_id, dias:['Martes'], inicio_hora:'10:00', fin_hora:'11:00' }
const { horario_id } = await teacher('horario/crear',horario)
await teacher('horario/crear',horario,409)
await teacher('horario/modificar',{ ...horario, horario_id, inicio_hora:'09:30' },200,'PUT')
await eventually(async () => (await student('curso/listar?q='+course.nombre.split(' ')[1])).cursos.some(c=>c.curso_id===curso_id))
console.log('OK · curso, horarios sin solapamiento y búsqueda tras el stream')

const enrollment = { curso_id, horario_id, estado:'reservado' }
const enrolled = async () => (await teacher('compra/listar?curso_id='+curso_id)).compras
const count = async () => (await student('arquitectura')).objetos
const before = await count()
await student('compra/comprar',enrollment)
await eventually(async () => await count() === before+1)
assert.equal((await enrolled()).length,0)
await student('compra/comprar',enrollment,409)
await student('compra/eliminar',enrollment,200,'DELETE')
await eventually(async () => await count() === before)
await student('compra/comprar',enrollment)
await student('compra/comprar',{...enrollment,estado:'inscrito'})
await student('compra/comprar',{...enrollment,estado:'inscrito'},409)
await eventually(async () => (await enrolled()).length===1)
await teacher('horario/eliminar',{curso_id,horario_id},409,'DELETE')
await teacher('curso/eliminar',{curso_id},409,'DELETE')
await eventually(async () => await count()===before+1)
await student('usuario/logout',{})
await student('curso/listar',undefined,401)
console.log('OK · carrito, S3, cancelación, inscripción, control de duplicados, listado y logout')
