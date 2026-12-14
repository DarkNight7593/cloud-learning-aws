const { randomUUID } = require('node:crypto')
const { check, get, transact, put, remove, table } = require('../../shared/node/db')
const { course, schedules, purchases, updatePurchase } = require('../../shared/node/domain')
const { endpoint, docs } = require('../../shared/node/api')

exports.Lambda_Doc = docs(require('../openapi.json'))
const weekdays = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
const key = (user, data) => ({ tenant_id_curso_id: user.tenant + '#' + data.curso_id, horario_id: data.horario_id })

exports.Lambda_ListarHorario = endpoint(async (user, data) => schedules(await course(user, data.curso_id)))
exports.Lambda_BuscarHorario = endpoint(async (user, data) => {
  check(data.curso_id && data.horario_id)
  const row = await get('horario', key(user,data))
  check(row,404,'Horario no disponible.')
  return row
})

async function save(user, data, creating) {
  const item = await course(user, data.curso_id, true)
  const { dias, inicio_hora, fin_hora } = data
  check(Array.isArray(dias) && dias.length && dias.every(d => weekdays.includes(d)) && new Set(dias).size === dias.length)
  check([inicio_hora,fin_hora].every(h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)) && inicio_hora < fin_hora,
    400,'Revisa la hora inicial y final.')
  const all = await schedules(item)
  const horario_id = creating ? randomUUID() : data.horario_id
  check(creating || all.some(h => h.horario_id === horario_id),404,'Horario no disponible.')
  check(!all.some(h => h.horario_id !== horario_id && h.dias.some(d => dias.includes(d)) &&
    inicio_hora < h.fin_hora && fin_hora > h.inicio_hora),409,'El turno se superpone a otro horario del curso.')
  const fields = { dias, inicio_hora, fin_hora }
  const row = { ...all.find(h => h.horario_id === horario_id), ...key(user,{ ...data, horario_id }), tenant_id: user.tenant, curso_id: data.curso_id, ...fields }
  const updates = creating ? [] : (await purchases(item)).filter(p => p.horario_id === horario_id)
    .map(p => updatePurchase(p,fields))
  await transact([{ ConditionCheck: { TableName: table('curso'), Key: { tenant_id: user.tenant, curso_id: item.curso_id },
    ConditionExpression: 'attribute_exists(curso_id)' } },
    creating ? put('horario',row,'attribute_not_exists(horario_id)') : {
      Update: { TableName: table('horario'), Key: key(user,data),
        UpdateExpression: 'SET dias=:d, inicio_hora=:i, fin_hora=:f',
        ExpressionAttributeValues: { ':d': dias, ':i': inicio_hora, ':f': fin_hora },
        ConditionExpression: 'attribute_exists(horario_id)' }
    }, ...updates])
  return row
}

exports.Lambda_CrearHorario = endpoint((user,data) => save(user,data,true))
exports.Lambda_ModiHorario = endpoint((user,data) => save(user,data,false))
exports.Lambda_EliminarHorario = endpoint(async (user,data) => {
  const item = await course(user,data.curso_id,true)
  check(data.horario_id)
  check(!(await purchases(item)).some(p => p.horario_id === data.horario_id),409,'Hay reservas o inscripciones activas.')
  await transact([remove('horario',key(user,data),'attribute_exists(horario_id) AND (attribute_not_exists(ocupados) OR ocupados = :zero)',{ ':zero':0 })])
  return { horario_id: data.horario_id }
})
