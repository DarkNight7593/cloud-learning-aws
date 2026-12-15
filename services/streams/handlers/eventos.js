const { unmarshall } = require('@aws-sdk/util-dynamodb')
const { get, query } = require('../../shared/node/db')
const { logStream } = require('../../shared/node/logs')
const { documentoCurso, aplicarHorario } = require('./catalogo')

// Lee la versión anterior si se borró el registro y la nueva en los demás casos.
function imagen(record) {
  return unmarshall(record.eventName === 'REMOVE' ? record.dynamodb.OldImage : record.dynamodb.NewImage)
}

// Reconstruye el documento con los datos actuales o lo retira si se eliminó el curso.
async function indexar(tenant_id, curso_id) {
  // Se consultan ambas tablas porque los eventos pueden llegar en distinto orden.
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
  return course ? 'indexar' : 'retirar'
}

// Prepara un consumidor de lotes que permite reintentar desde el primer fallo.
function batch(table, processRecord) {
  // Procesa los registros en orden y devuelve la secuencia pendiente si alguno falla.
  return async ({ Records }, context) => {
    for (const record of Records) {
      const start = performance.now()
      let action
      try {
        action = await processRecord(record, context)
      } catch (error) {
        const itemIdentifier = record.dynamodb.SequenceNumber
        logStream(context, start, table, record, { error: error || new Error() })
        return { batchItemFailures: [{ itemIdentifier }] }
      }
      logStream(context, start, table, record, { action })
    }
    return { batchItemFailures: [] }
  }
}

// Conecta la extracción de claves de cada tipo de evento con la actualización del índice.
function consumidor(table, keys) {
  // Comprueba la institución y el curso antes de actualizar la búsqueda.
  return batch(table, async (record, context) => {
    const [tenant, id] = keys(imagen(record))
    if (!tenant || !id) throw new Error('Evento incompleto')
    return (context?.actualizar || indexar)(tenant, id)
  })
}
module.exports = { consumidor, imagen, batch, indexar }
