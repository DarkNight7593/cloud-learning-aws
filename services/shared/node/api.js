const { createHash } = require('node:crypto')
const { get, check, Problem } = require('./db')

async function authenticate(headers) {
  const parts = /(?:^|;\s*)campus=([a-z][a-z0-9-]{2,31})\.([a-f0-9]{64})(?:;|$)/.exec(headers.cookie || '')
  check(parts, 401, 'Inicia sesión.')
  const token = createHash('sha256').update(parts[2]).digest('hex')
  const item = await get('token', { tenant_id: parts[1], token })
  check(item && item.expires_at > Date.now() / 1000, 401, 'Sesión caducada.')
  return { tenant: parts[1], rol: item.rol, full_name: item.full_name, dni: item.dni }
}

function response(statusCode, data) {
  return { statusCode, body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
}

function endpoint(action) {
  return async event => {
    try {
      const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k,v]) => [k.toLowerCase(), v]))
      if (event.httpMethod !== 'GET') check(headers['x-campus'] === 'web', 403, 'Solicitud no autorizada.')
      const user = await authenticate(headers)
      let data
      try {
        data = event.httpMethod === 'GET' ? event.queryStringParameters || {} : JSON.parse(event.body || '{}')
      } catch { throw new Problem(400, 'JSON inválido.') }
      check(data && typeof data === 'object' && !Array.isArray(data))
      check(!data.tenant_id || data.tenant_id === user.tenant, 403, 'Organización inválida.')
      for (const key of ['curso_id','horario_id']) {
        if (key in data) check(typeof data[key] === 'string' && /^[\w-]{1,80}$/.test(data[key]))
      }
      return response(200, await action(user, data))
    } catch (e) {
      if (e instanceof Problem) return response(e.status, { error: e.message })
      if (['TransactionCanceledException', 'ConditionalCheckFailedException'].includes(e.name)) {
        return response(409, { error: 'El registro cambió o ya existe. Actualiza la página.' })
      }
      console.error('Operación fallida', e.name)
      return response(500, { error: 'No se pudo completar la operación.' })
    }
  }
}

const docs = spec => async () => response(200, spec)
module.exports = { endpoint, docs }
