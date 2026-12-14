const { check, get, table, transact, put, remove } = require('../../shared/node/db')
const {
  course, managedCourse, purchases, mine, updatePurchase, scheduleKey, purchasePartition
} = require('../../shared/node/domain')
const { crearCompra } = require('../../shared/node/compra')
const { endpoint, docs } = require('../../shared/node/api')

exports.Lambda_Doc = docs(require('../openapi.json'))

function changeOccupancy(key, delta) {
  return {
    Update: {
      TableName: table('horario'),
      Key: key,
      UpdateExpression: 'ADD ocupados :delta',
      ConditionExpression: 'attribute_exists(horario_id)',
      ExpressionAttributeValues: { ':delta': delta }
    }
  }
}

function enrollmentActions(user, item, slot, state) {
  const { curso_id } = item
  const { horario_id } = slot
  const key = scheduleKey(user.tenant, curso_id, horario_id)
  const purchaseKey = status => ({ tenant_id_dni_estado: purchasePartition(user, status), curso_id })

  // Confirmar y cancelar exigen una reserva previa del mismo turno.
  const release = remove('compras', purchaseKey('reservado'), 'horario_id = :h', { ':h': horario_id })
  if (state === 'cancelado') return [release, changeOccupancy(key, -1)]

  const record = crearCompra(user, item, slot, state)
  const save = put('compras', record, 'attribute_not_exists(curso_id)')
  // La reserva ya ocupó una plaza. Confirmarla solo cambia la clave de la compra.
  if (state === 'inscrito') return [release, save]

  const notEnrolled = {
    ConditionCheck: {
      TableName: table('compras'),
      Key: purchaseKey('inscrito'),
      ConditionExpression: 'attribute_not_exists(curso_id)'
    }
  }
  return [notEnrolled, save, changeOccupancy(key, 1)]
}

async function enroll(user, { curso_id, horario_id, estado }) {
  check(user.rol === 'alumno', 403, 'Solo los estudiantes pueden inscribirse.')
  check(horario_id && ['reservado', 'inscrito', 'cancelado'].includes(estado))

  const item = await course(user, curso_id)
  const slot = await get('horario', scheduleKey(user.tenant, curso_id, horario_id))
  check(slot, 404, 'Horario no disponible.')
  await transact(enrollmentActions(user, item, slot, estado))
  return { estado }
}

exports.Lambda_Comprar = endpoint(enroll)
exports.Lambda_EliminarCompra = endpoint((user, data) => enroll(user, { ...data, estado: 'cancelado' }))

exports.Lambda_ListarCompras = endpoint(async (user, data) => {
  if (user.rol === 'alumno') {
    const records = await mine(user)
    return { compras: records.filter(row => !data.estado || data.estado === row.estado) }
  }

  const item = await managedCourse(user, data.curso_id)
  const records = await purchases(item)
  return { compras: records.filter(row => row.estado === 'inscrito') }
})

exports.Lambda_ActuCompras = endpoint(async (user, data) => {
  const item = await managedCourse(user, data.curso_id)
  const records = await purchases(item)
  const changes = { curso_nombre: item.nombre, fecha_inicio: item.inicio, fecha_fin: item.fin }
  await transact(records.map(row => updatePurchase(row, changes)))
  return { actualizadas: records.length }
})
