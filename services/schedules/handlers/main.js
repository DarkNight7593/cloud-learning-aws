const { randomUUID } = require('node:crypto')
const { check, get, transact, put, remove, table } = require('../../shared/node/db')
const { course, managedCourse, scheduleKey, schedules, purchases, updatePurchase } = require('../../shared/node/domain')
const { endpoint, docs } = require('../../shared/node/api')

// Entrega el contrato OpenAPI de horarios.
exports.Lambda_Doc = docs(require('../openapi.json'))

const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const time = /^([01]\d|2[0-3]):[0-5]\d$/

// Comprueba los días de clase y que la hora de inicio sea anterior a la de fin.
function validateSlot({ dias, inicio_hora, fin_hora }) {
  check(Array.isArray(dias) && dias.length > 0)
  check(dias.every(day => weekdays.includes(day)) && new Set(dias).size === dias.length)
  check(time.test(inicio_hora) && time.test(fin_hora) && inicio_hora < fin_hora,
    400, 'Revisa la hora inicial y final.')
}

// Detecta si dos turnos distintos coinciden en día y franja horaria.
function overlaps(slot, other) {
  if (slot.horario_id === other.horario_id) return false
  const sameDay = slot.dias.some(day => other.dias.includes(day))
  // Dos turnos consecutivos pueden compartir la hora de salida y entrada.
  return sameDay && slot.inicio_hora < other.fin_hora && slot.fin_hora > other.inicio_hora
}

// Prepara un cambio de días y horas que conserva el contador de plazas ocupadas.
function updateSlot(key, fields) {
  return {
    Update: {
      TableName: table('horario'),
      Key: key,
      UpdateExpression: 'SET dias=:d, inicio_hora=:i, fin_hora=:f',
      ExpressionAttributeValues: { ':d': fields.dias, ':i': fields.inicio_hora, ':f': fields.fin_hora },
      ConditionExpression: 'attribute_exists(horario_id)'
    }
  }
}

// Valida el turno y guarda sus cambios junto con los de las compras vinculadas.
async function save(user, data, creating) {
  const item = await managedCourse(user, data.curso_id)
  validateSlot(data)
  const { dias, inicio_hora, fin_hora } = data
  const fields = { dias, inicio_hora, fin_hora }
  const id = creating ? randomUUID() : data.horario_id
  const key = scheduleKey(user.tenant, data.curso_id, id)
  const existing = await schedules(item)
  const current = existing.find(slot => slot.horario_id === id)
  check(creating || current, 404, 'Horario no disponible.')

  const row = { ...current, ...key, tenant_id: user.tenant, curso_id: data.curso_id, ...fields }
  check(!existing.some(slot => overlaps(row, slot)), 409, 'El turno se superpone a otro horario del curso.')

  const courseExists = {
    ConditionCheck: {
      TableName: table('curso'),
      Key: { tenant_id: user.tenant, curso_id: item.curso_id },
      ConditionExpression: 'attribute_exists(curso_id)'
    }
  }
  if (creating) {
    await transact([courseExists, put('horario', row, 'attribute_not_exists(horario_id)')])
  } else {
    const updates = (await purchases(item))
      .filter(record => record.horario_id === id)
      .map(record => updatePurchase(record, fields))
    await transact([courseExists, updateSlot(key, fields), ...updates])
  }
  return row
}

// Lista los turnos de un curso de la institución.
exports.Lambda_ListarHorario = endpoint(async (user, data) => schedules(await course(user, data.curso_id)))

// Busca un turno concreto por curso y horario.
exports.Lambda_BuscarHorario = endpoint(async (user, { curso_id, horario_id }) => {
  check(curso_id && horario_id)
  const row = await get('horario', scheduleKey(user.tenant, curso_id, horario_id))
  check(row, 404, 'Horario no disponible.')
  return row
})

// Añade un turno nuevo al curso.
exports.Lambda_CrearHorario = endpoint((user, data) => save(user, data, true))
// Modifica un turno existente y actualiza sus reservas e inscripciones.
exports.Lambda_ModiHorario = endpoint((user, data) => save(user, data, false))

// Elimina el turno solo si no tiene reservas ni inscripciones activas.
exports.Lambda_EliminarHorario = endpoint(async (user, { curso_id, horario_id }) => {
  const item = await managedCourse(user, curso_id)
  check(horario_id)
  const occupied = (await purchases(item)).some(record => record.horario_id === horario_id)
  check(!occupied, 409, 'Hay reservas o inscripciones activas.')

  const key = scheduleKey(user.tenant, curso_id, horario_id)
  const empty = 'attribute_exists(horario_id) AND (attribute_not_exists(ocupados) OR ocupados = :zero)'
  await transact([remove('horario', key, empty, { ':zero': 0 })])
  return { horario_id }
})
