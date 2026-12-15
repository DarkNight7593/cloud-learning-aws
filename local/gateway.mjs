import http from 'node:http'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { conectarEventos, resumen } from './events.mjs'
import { endpoint } from '../services/shared/node/api.js'

// Las rutas de la demo proceden de los mismos archivos que usa API Gateway.
const routes = new Map()
for (const name of ['courses', 'schedules', 'purchases']) {
  const service = parse(readFileSync('services/' + name + '/serverless.yml', 'utf8'))
  const { default: handlers } = await import('../services/' + name + '/handlers/main.js')
  for (const fn of Object.values(service.functions)) {
    for (const { http } of fn.events) {
      const action = fn.handler.split('.')[1]
      routes.set(http.method.toUpperCase() + ' ' + http.path, { run: handlers[action], functionName: action })
    }
  }
}
routes.set('GET /arquitectura', { run: endpoint(user => resumen(user.tenant)), functionName: 'resumen' })
await conectarEventos()
// Adapta cada petición HTTP local al formato que reciben las Lambdas de Node.js.
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local')
  if (url.pathname === '/health') return res.end('ok')
  const fn = routes.get(req.method + ' ' + url.pathname)
  if (!fn) return res.writeHead(404).end()
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const result = await fn.run({
    httpMethod: req.method,
    headers: req.headers,
    queryStringParameters: Object.fromEntries(url.searchParams),
    body: Buffer.concat(chunks).toString()
  }, { functionName: fn.functionName })
  res.writeHead(result.statusCode, result.headers).end(result.body)
}).listen(8000)
