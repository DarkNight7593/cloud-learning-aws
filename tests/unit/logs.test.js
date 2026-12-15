const { test } = require('node:test')
const assert = require('node:assert/strict')
const { marshall } = require('@aws-sdk/util-dynamodb')
const { endpoint } = require('../../services/shared/node/api')
const { db } = require('../../services/shared/node/db')
const compras = require('../../services/streams/handlers/purchase-stream')
const cursos = require('../../services/streams/handlers/course-stream')
const horarios = require('../../services/streams/handlers/schedule-stream')

// Captura la salida de cada prueba y exige una línea JSON por operación.
function capture(t) {
  const entries = []
  for (const method of ['log', 'error']) {
    t.mock.method(console, method, line => entries.push(JSON.parse(line)))
  }
  return entries
}

// Simula un cambio de DynamoDB con una clave de compra que incluye un DNI ficticio.
function change(eventName, sequence) {
  const image = marshall({
    curso_id: 'udemy-01', tenant_id: 'udemy', tenant_id_curso_id: 'udemy#udemy-01',
    tenant_id_dni_estado: 'udemy#12345678#reservado', estado: 'reservado', alumno_nombre: 'Privado'
  })
  const field = eventName === 'REMOVE' ? 'OldImage' : 'NewImage'
  return { eventName, dynamodb: { SequenceNumber: sequence, [field]: image } }
}

test('la API registra el resultado sin exponer el cuerpo, la sesión ni las excepciones', async t => {
  const entries = capture(t)
  const context = { functionName: 'api-compras-test-comprarCurso', awsRequestId: 'prueba' }
  const event = {
    httpMethod: 'POST', body: JSON.stringify({ curso_id: 'udemy-01', dni: '12345678' }),
    headers: { 'x-campus': 'web', cookie: 'campus=udemy.' + 'a'.repeat(64) }
  }
  t.mock.method(db, 'get', async () => ({ Item: { rol: 'alumno', expires_at: Date.now() / 1000 + 60 } }))
  const handler = endpoint(async () => ({ estado: 'inscrito', alumno_nombre: 'Privado' }))
  await handler(event, context)
  await handler({ ...event, headers: { 'x-campus': 'web' } }, context)
  const broken = endpoint(async () => { throw new Error('Privado') })
  await broken(event, context)
  assert.deepEqual(entries.map(e => [e.http_status, e.resultado]), [[200, 'ok'], [401, 'rechazado'], [500, 'error']])
  assert.equal(entries[0].curso_id, 'udemy-01')
  assert.equal(entries[0].estado, 'inscrito')
  assert.ok(entries.every(e => e.requestId === 'prueba' && e.duracion_ms >= 0))
  assert.doesNotMatch(JSON.stringify(entries), /12345678|Privado|campus=|a{64}/)
})

test('el consumidor de compras registra escrituras y borrados sin la clave privada de S3', async t => {
  const entries = capture(t)
  const Records = [change('INSERT', '10'), change('MODIFY', '11'), change('REMOVE', '12')]
  await compras.handler({ Records }, { bucket: 'prueba', s3: { send: async () => {} } })
  assert.deepEqual(entries.map(e => e.accion), ['PutObject', 'PutObject', 'DeleteObject'])
  assert.deepEqual(entries.map(e => e.evento), ['INSERT', 'MODIFY', 'REMOVE'])
  assert.ok(entries.every(e => e.estado === 'reservado' && e.destino === 's3' && e.curso_id === 'udemy-01'))
  assert.doesNotMatch(JSON.stringify(entries), /12345678|Privado|udemy#/)
})

test('un fallo de indexación registra la secuencia pendiente y detiene el lote', async t => {
  const entries = capture(t)
  const Records = [change('MODIFY', '20'), change('INSERT', '21')]
  await cursos.handler({ Records: Records.slice(0, 1) }, { actualizar: async () => 'indexar' })
  const result = await horarios.handler({ Records }, { actualizar: async () => { throw new Error('Privado') } })
  assert.deepEqual(result.batchItemFailures, [{ itemIdentifier: '20' }])
  assert.deepEqual(entries.map(e => [e.tabla, e.resultado]), [['t_curso', 'ok'], ['t_horario', 'error']])
  assert.equal(entries[1].secuencia, '20')
  assert.doesNotMatch(JSON.stringify(entries), /Privado|12345678/)
})
