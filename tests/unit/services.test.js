const { test } = require('node:test')
const assert = require('node:assert/strict')
const { crearCompra } = require('../../services/shared/node/compra')
const { aplicarHorario } = require('../../services/streams/handlers/catalogo')
const { batch } = require('../../services/streams/handlers/eventos')
const { endpoint } = require('../../services/shared/node/api')

test('impide reservar un horario que pertenece a otra organización', () => {
  assert.throws(() => crearCompra({dni:'12345678'},{tenant_id:'sur',curso_id:'sql'},
    {tenant_id_curso_id:'norte#sql'},'reservado'),/pertenece/)
})
test('un evento repetido mantiene una sola copia del horario', () => {
  const h = { horario_id:'h1',inicio_hora:'10:00',fin_hora:'11:00' }
  const rows = aplicarHorario(aplicarHorario([],'INSERT',h),'INSERT',h)
  assert.equal(rows.length,1)
  assert.deepEqual(aplicarHorario(rows,'REMOVE',h),[])
})
test('un fallo parcial indica dónde reanudar el lote', async () => {
  const visited = []
  const handler = batch(async r => {
    visited.push(r.dynamodb.SequenceNumber)
    if (visited.length === 2) throw new Error('fallo simulado')
  })
  const result = await handler({Records:['1','2','3'].map(SequenceNumber => ({dynamodb:{SequenceNumber}}))})
  assert.deepEqual(visited,['1','2'])
  assert.deepEqual(result.batchItemFailures,[{itemIdentifier:'2'}])
})
test('las escrituras requieren cabecera propia y una sesión', async () => {
  const fn = endpoint(() => assert.fail('no debe ejecutarse'))
  assert.equal((await fn({httpMethod:'POST'})).statusCode,403)
  assert.equal((await fn({httpMethod:'POST',headers:{'x-campus':'web'}})).statusCode,401)
})
