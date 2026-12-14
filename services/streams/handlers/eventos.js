const { unmarshall } = require('@aws-sdk/util-dynamodb')
const { get, query } = require('../../shared/node/db')
const { documentoCurso, aplicarHorario } = require('./catalogo')

function imagen(record) {
  return unmarshall(record.eventName === 'REMOVE' ? record.dynamodb.OldImage : record.dynamodb.NewImage)
}

// Releer ambas tablas permite recibir primero el evento de horario.
async function indexar(tenant_id, curso_id) {
  const [course, rows] = await Promise.all([
    get('curso',{ tenant_id, curso_id }),
    query('horario','tenant_id_curso_id',tenant_id + '#' + curso_id)
  ])
  const slots = rows.reduce((all,item) => aplicarHorario(all,'INSERT',item),[])
  const url = process.env.FASTAPI_URL + '/documentos/' + tenant_id + '/' + curso_id
  const result = await fetch(url, {
    method: course ? 'PUT' : 'DELETE', headers: { 'Content-Type': 'application/json' },
    body: course ? JSON.stringify(documentoCurso(course,slots)) : undefined,
    signal: AbortSignal.timeout(4500)
  })
  if (!result.ok) throw new Error('Índice no disponible')
}

function batch(processRecord) {
  return async ({ Records }, context) => {
    for (const record of Records) {
      try {
        await processRecord(record,context)
      } catch (error) {
        // Lambda retoma el lote a partir de la primera secuencia fallida.
        const itemIdentifier = record.dynamodb.SequenceNumber
        console.error('Error procesando evento', itemIdentifier, error.name)
        return { batchItemFailures: [{ itemIdentifier }] }
      }
    }
    return { batchItemFailures: [] }
  }
}

function consumidor(keys) {
  return batch(async (record, context) => {
    const [tenant, id] = keys(imagen(record))
    if (!tenant || !id) throw new Error('Evento incompleto')
    await (context?.actualizar || indexar)(tenant,id)
  })
}
module.exports = { consumidor, imagen, batch, indexar }
