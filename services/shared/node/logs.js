// Solo se registran identificadores generados por el servicio o por la carga de ejemplo.
const courseId = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|(?:udemy|cursarplus|edutec)-\d{2})$/
const states = ['reservado', 'inscrito', 'cancelado']
const knownErrors = new Set([
  'AccessDenied', 'AccessDeniedException', 'ResourceNotFoundException', 'NoSuchBucket',
  'ThrottlingException', 'TimeoutError', 'AbortError', 'TypeError', 'ValidationException'
])

// Conserva solo categorías conocidas, nunca el mensaje original de la excepción.
function errorType(error) {
  return knownErrors.has(error?.name) ? error.name : 'Error'
}

// Selecciona campos de negocio sin copiar cuerpos, claves de compras ni datos personales.
function businessFields(id, state) {
  return {
    curso_id: typeof id === 'string' && courseId.test(id) ? id : undefined,
    estado: states.includes(state) ? state : undefined
  }
}

// Emite un único registro JSON con la duración de la operación y el ID de invocación.
function write(context, start, fields) {
  const entry = {
    funcion: context?.functionName,
    requestId: context?.awsRequestId,
    duracion_ms: Math.round(performance.now() - start),
    ...fields
  }
  const line = JSON.stringify(entry)
  if (fields.resultado === 'error') console.error(line)
  else console.log(line)
}

// Distingue rechazos del cliente y errores del servidor sin incluir mensajes de excepción.
function logHttp(context, start, status, { id, state, error } = {}) {
  const resultado = status >= 500 ? 'error' : status >= 400 ? 'rechazado' : 'ok'
  write(context, start, {
    tipo: 'api', resultado, http_status: status,
    error: error ? errorType(error) : undefined,
    ...businessFields(id, state)
  })
}

// Identifica el cambio de DynamoDB y su destino, incluso en entregas repetidas.
function logStream(context, start, table, record, { action, error }) {
  const { eventName, dynamodb } = record
  const image = eventName === 'REMOVE' ? dynamodb.OldImage : dynamodb.NewImage
  const sequence = dynamodb.SequenceNumber
  write(context, start, {
    tipo: 'stream', tabla: table, destino: table === 't_compras' ? 's3' : 'elasticsearch',
    evento: ['INSERT', 'MODIFY', 'REMOVE'].includes(eventName) ? eventName : undefined,
    secuencia: typeof sequence === 'string' && /^\d{1,40}$/.test(sequence) ? sequence : undefined,
    resultado: error ? 'error' : 'ok',
    accion: ['PutObject', 'DeleteObject', 'indexar', 'retirar'].includes(action) ? action : undefined,
    error: error ? errorType(error) : undefined,
    ...businessFields(image?.curso_id?.S, image?.estado?.S)
  })
}

module.exports = { logHttp, logStream }
