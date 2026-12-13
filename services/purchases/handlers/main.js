const { check, get, table, transact, put, remove } = require('../../shared/node/db')
const { course, purchases, mine, updatePurchase } = require('../../shared/node/domain')
const { crearCompra } = require('../../shared/node/compra')
const { endpoint, docs } = require('../../shared/node/api')

exports.Lambda_Doc = docs(require('../openapi.json'))

async function enroll(user, { curso_id, horario_id, estado }) {
  check(user.rol === 'alumno',403,'Solo los estudiantes pueden inscribirse.')
  check(horario_id && ['reservado','inscrito','cancelado'].includes(estado))
  const item = await course(user, curso_id)
  const Key = { tenant_id_curso_id: user.tenant + '#' + curso_id, horario_id }
  const slot = await get('horario', Key)
  check(slot,404,'Horario no disponible.')
  const key = state => ({ tenant_id_dni_estado: [user.tenant,user.dni,state].join('#'), curso_id })
  const actions = []
  if (estado === 'reservado') {
    actions.push({ ConditionCheck: { TableName: table('compras'), Key: key('inscrito'),
      ConditionExpression: 'attribute_not_exists(curso_id)' } })
  } else {
    actions.push(remove('compras',key('reservado'),'horario_id = :h',{ ':h': horario_id }))
  }
  if (estado !== 'cancelado') {
    actions.push(put('compras',crearCompra(user,item,slot,estado),'attribute_not_exists(curso_id)'))
  }
  if (estado !== 'inscrito') {
    actions.push({ Update: { TableName: table('horario'), Key,
      UpdateExpression: 'ADD ocupados :delta', ConditionExpression: 'attribute_exists(horario_id)',
      ExpressionAttributeValues: { ':delta': estado === 'reservado' ? 1 : -1 } } })
  }
  await transact(actions)
  return { estado }
}

exports.Lambda_Comprar = endpoint(enroll)
exports.Lambda_EliminarCompra = endpoint((user,data) => enroll(user,{ ...data, estado: 'cancelado' }))
exports.Lambda_ListarCompras = endpoint(async (user,data) => {
  const student = user.rol === 'alumno'
  const records = student ? await mine(user) : await purchases(await course(user,data.curso_id,true))
  return { compras: records.filter(r => student ? !data.estado || data.estado === r.estado : r.estado === 'inscrito') }
})
exports.Lambda_ActuCompras = endpoint(async (user,data) => {
  const item = await course(user,data.curso_id,true)
  const records = await purchases(item)
  await transact(records.map(row => updatePurchase(row, {
    curso_nombre: item.nombre, fecha_inicio: item.inicio, fecha_fin: item.fin
  })))
  return { actualizadas: records.length }
})
