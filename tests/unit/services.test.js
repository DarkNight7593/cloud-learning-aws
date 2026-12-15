const { test } = require('node:test')
const assert = require('node:assert/strict')
const { crearCompra } = require('../../services/shared/node/compra')
const { aplicarHorario } = require('../../services/streams/handlers/catalogo')
const { batch } = require('../../services/streams/handlers/eventos')
const { endpoint } = require('../../services/shared/node/api')

// Intenta combinar un curso y un turno de instituciones distintas.
test('impide reservar un horario que pertenece a otra organización', () => {
  const student = { dni: '12345678' }
  const course = { tenant_id: 'sur', curso_id: 'sql' }
  const foreignSlot = { tenant_id_curso_id: 'norte#sql' }
  assert.throws(() => crearCompra(student, course, foreignSlot, 'reservado'), /pertenece/)
})

// Repite el alta de un turno y comprueba que un único borrado lo retire.
test('un evento repetido mantiene una sola copia del horario', () => {
  const slot = { horario_id: 'h1', inicio_hora: '10:00', fin_hora: '11:00' }
  const first = aplicarHorario([], 'INSERT', slot)
  const repeated = aplicarHorario(first, 'INSERT', slot)
  assert.equal(repeated.length, 1)
  assert.deepEqual(aplicarHorario(repeated, 'REMOVE', slot), [])
})

// Verifica que el lote se detenga en el primer evento fallido.
test('un fallo parcial indica dónde reanudar el lote', async () => {
  const visited = []
  // Simula un fallo al recibir el segundo registro.
  const handler = batch('t_curso', async record => {
    visited.push(record.dynamodb.SequenceNumber)
    if (visited.length === 2) throw new Error('fallo simulado')
  })
  const Records = ['1', '2', '3'].map(SequenceNumber => ({ dynamodb: { SequenceNumber } }))
  const result = await handler({ Records })

  // Procesar el tercer evento antes del reintento alteraría el orden del lote.
  assert.deepEqual(visited, ['1', '2'])
  assert.deepEqual(result.batchItemFailures, [{ itemIdentifier: '2' }])
})

// Comprueba el rechazo de escrituras sin cabecera o sin sesión válida.
test('las escrituras requieren cabecera propia y una sesión', async () => {
  // Detecta si la solicitud llega al controlador sin superar la validación.
  const fn = endpoint(() => assert.fail('no debe ejecutarse'))
  const post = { httpMethod: 'POST' }
  assert.equal((await fn(post)).statusCode, 403)
  assert.equal((await fn({ ...post, headers: { 'x-campus': 'web' } })).statusCode, 401)
})
