const { createHash } = require('node:crypto')
const { get, check, Problem } = require('./db')

const sessionCookie = /(?:^|;\s*)campus=([a-z][a-z0-9-]{2,31})\.([a-f0-9]{64})(?:;|$)/
const conflicts = ['TransactionCanceledException', 'ConditionalCheckFailedException']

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

function response(statusCode, data) {
  return {
    statusCode,
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  }
}

function failure(error) {
  if (error instanceof Problem) return response(error.status, { error: error.message })
  if (conflicts.includes(error.name)) {
    return response(409, { error: 'El registro cambió o ya existe. Actualiza la página.' })
  }
  console.error('Operación fallida', error.name)
  return response(500, { error: 'No se pudo completar la operación.' })
}

// API Gateway y la demo entregan el mismo contrato a los controladores.
function endpoint(action) {
  return async event => {
    try {
      const headers = {}
      for (const [key, value] of Object.entries(event.headers || {})) {
        headers[key.toLowerCase()] = value
      }
      if (event.httpMethod !== 'GET') check(headers['x-campus'] === 'web', 403, 'Solicitud no autorizada.')
      const user = await authenticate(headers)
      const data = requestData(event, user.tenant)
      return response(200, await action(user, data))
    } catch (error) {
      return failure(error)
    }
  }
}

const docs = spec => async () => response(200, spec)
module.exports = { endpoint, docs }
