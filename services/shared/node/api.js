const { createHash } = require('node:crypto')
const { get, check, Problem } = require('./db')
const { logHttp } = require('./logs')

const sessionCookie = /(?:^|;\s*)campus=([a-z][a-z0-9-]{2,31})\.([a-f0-9]{64})(?:;|$)/
const conflicts = ['TransactionCanceledException', 'ConditionalCheckFailedException']

// Valida la cookie y recupera el perfil de una sesión vigente.
async function authenticate(headers) {
  const match = sessionCookie.exec(headers.cookie || '')
  check(match, 401, 'Inicia sesión.')

  const [, tenant, secret] = match
  const token = createHash('sha256').update(secret).digest('hex')
  const user = await get('token', { tenant_id: tenant, token })

  // DynamoDB puede conservar el registro después de que expire la sesión.
  check(user && user.expires_at > Date.now() / 1000, 401, 'Sesión caducada.')
  return { tenant, rol: user.rol, full_name: user.full_name, dni: user.dni }
}

// Lee los datos de la petición y valida la institución y los identificadores.
function requestData(event, tenant) {
  let data = event.queryStringParameters || {}
  if (event.httpMethod !== 'GET') {
    try {
      data = JSON.parse(event.body || '{}')
    } catch {
      throw new Problem(400, 'JSON inválido.')
    }
  }

  check(data && typeof data === 'object' && !Array.isArray(data))
  check(!data.tenant_id || data.tenant_id === tenant, 403, 'Organización inválida.')
  for (const key of ['curso_id', 'horario_id']) {
    if (key in data) check(typeof data[key] === 'string' && /^[\w-]{1,80}$/.test(data[key]))
  }
  return data
}

// Construye una respuesta JSON que el navegador no debe almacenar en caché.
function response(statusCode, data) {
  return {
    statusCode,
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  }
}

// Traduce errores de validación, conflictos y fallos internos a respuestas HTTP.
function failure(error) {
  if (error instanceof Problem) return response(error.status, { error: error.message })
  if (conflicts.includes(error.name)) {
    return response(409, { error: 'El registro cambió o ya existe. Actualiza la página.' })
  }
  return response(500, { error: 'No se pudo completar la operación.' })
}

// Prepara un controlador con autenticación y manejo común de errores.
function endpoint(action) {
  // Valida la solicitud antes de pasar el usuario y los datos a la operación.
  return async (event, context) => {
    const start = performance.now()
    let result, detail
    try {
      const headers = {}
      for (const [key, value] of Object.entries(event.headers || {})) {
        headers[key.toLowerCase()] = value
      }
      if (event.httpMethod !== 'GET') check(headers['x-campus'] === 'web', 403, 'Solicitud no autorizada.')
      const user = await authenticate(headers)
      const data = requestData(event, user.tenant)
      const payload = await action(user, data)
      result = response(200, payload)
      detail = { id: payload?.curso_id ?? data.curso_id, state: payload?.estado }
    } catch (error) {
      result = failure(error)
      if (result.statusCode >= 500) detail = { error }
    }
    logHttp(context, start, result.statusCode, detail)
    return result
  }
}

// Crea el controlador que devuelve el contrato OpenAPI del servicio.
const docs = spec => async (event, context) => {
  const start = performance.now()
  const result = response(200, spec)
  logHttp(context, start, result.statusCode)
  return result
}
module.exports = { endpoint, docs }
