import { setTimeout as esperar } from 'node:timers/promises'
import { DescribeTableCommand } from '@aws-sdk/client-dynamodb'
import { DynamoDBStreamsClient, DescribeStreamCommand, GetRecordsCommand, GetShardIteratorCommand } from '@aws-sdk/client-dynamodb-streams'
import { S3Client, CreateBucketCommand, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3'
import { db, table } from '../services/shared/node/db.js'
import { indexar } from '../services/streams/handlers/eventos.js'
import cursos from '../services/streams/handlers/course-stream.js'
import horarios from '../services/streams/handlers/schedule-stream.js'
import compras from '../services/streams/handlers/purchase-stream.js'

const tablas = { curso: table('curso'), horario: table('horario'), compra: table('compras') }
const local = { endpoint: 'http://dynamodb:8000' }
const streams = new DynamoDBStreamsClient(local)
const s3 = new S3Client({ endpoint: 'http://s3:5000', forcePathStyle: true })
const bucket = 'cloud-learning-compras-local'
const consumidores = { curso: cursos, horario: horarios, compra: compras }
const ultimos = new Map()
const fallos = new Set()

const inicializados = new Set()

// Lee todas las páginas de una tabla para reconstruir el estado local.
async function recorrer(TableName) {
  const filas = []
  let cursor
  do {
    const res = await db.scan({ TableName, ExclusiveStartKey: cursor })
    filas.push(...res.Items)
    cursor = res.LastEvaluatedKey
  } while (cursor)
  return filas
}

// Abre la lectura de un segmento del stream o la reanuda desde la última secuencia.
async function abrirLectura(arn, shardId, secuencia, recuperar) {
  const inicio = { ShardIteratorType: recuperar ? 'TRIM_HORIZON' : 'LATEST' }
  if (secuencia) {
    inicio.ShardIteratorType = 'AFTER_SEQUENCE_NUMBER'
    inicio.SequenceNumber = secuencia
  }
  const resultado = await streams.send(new GetShardIteratorCommand({
    StreamArn: arn, ShardId: shardId, ...inicio
  }))
  return resultado.ShardIterator
}

// Entrega el evento al consumidor y actualiza la actividad de la institución.
async function procesar(tipo, record) {
  const functionName = 'stream-' + tipo
  const result = await consumidores[tipo].handler({ Records: [record] }, { s3, bucket, functionName })
  if (result.batchItemFailures.length) throw new Error('Evento pendiente')

  // El panel muestra únicamente el último evento de cada tabla e institución.
  const campos = record.dynamodb.Keys
  const particion = campos.tenant_id || campos.tenant_id_dni_estado || campos.tenant_id_curso_id
  const tenant = particion.S.split('#')[0]
  const registro = ultimos.get(tenant) || {}
  registro[tipo] = { evento: record.eventName, hora: new Date().toISOString() }
  ultimos.set(tenant, registro)
}

// Lee lotes de un segmento y reintenta los eventos pendientes ante un fallo.
async function leer(tipo, arn, shard) {
  const clave = tipo + shard.ShardId
  let recuperar = false
  let secuencia
  let iterator
  while (true) {
    try {
      if (!iterator) {
        iterator = await abrirLectura(arn, shard.ShardId, secuencia, recuperar)
        inicializados.add(tipo)
      }
      const lote = await streams.send(new GetRecordsCommand({ ShardIterator: iterator, Limit: 40 }))
      for (const record of lote.Records) {
        await procesar(tipo, record)
        // Solo avanzamos después de confirmar el procesamiento.
        secuencia = record.dynamodb.SequenceNumber
      }
      fallos.delete(clave)
      iterator = lote.NextShardIterator
      if (!iterator) return
      if (!lote.Records.length) await esperar(500)
    } catch (error) {
      fallos.add(clave)
      console.error('Reintento del stream', tipo, error.name)
      if (error.name === 'ExpiredIteratorException') iterator = undefined
      if (error.name === 'TrimmedDataAccessException') {
        // DynamoDB Local puede recortar el inicio del shard al cancelar una transacción.
        recuperar = true
        secuencia = undefined
        iterator = undefined
      }
      await esperar(1500)
    }
  }
}

// Prepara S3 y el índice local antes de conectar los tres consumidores.
export async function conectarEventos() {
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }))
  } catch (error) {
    if (error.name !== 'BucketAlreadyOwnedByYou') throw error
  }
  // Reconstruye el estado inicial antes de escuchar los cambios nuevos.
  for (const item of await recorrer(tablas.curso)) await indexar(item.tenant_id, item.curso_id)
  for (const item of await recorrer(tablas.compra)) await compras.guardar(s3, bucket, item, false)
  const tipos = Object.keys(consumidores)
  for (const tipo of tipos) {
    const { Table } = await db.send(new DescribeTableCommand({ TableName: tablas[tipo] }))
    const StreamArn = Table.LatestStreamArn
    const { StreamDescription } = await streams.send(new DescribeStreamCommand({ StreamArn }))
    for (const shard of StreamDescription.Shards) {
      if (!shard.SequenceNumberRange.EndingSequenceNumber) void leer(tipo, StreamArn, shard)
    }
  }
  for (let i = 0; i < 60 && inicializados.size < tipos.length; i++) await esperar(200)
  if (inicializados.size < tipos.length) throw new Error('Faltan suscripciones de DynamoDB Streams')
}

// Devuelve la actividad de la institución y el estado de los consumidores locales.
export async function resumen(tenant) {
  const { KeyCount } = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: tenant + '/' }))
  return { eventos: ultimos.get(tenant) || {}, objetos: KeyCount, consumidores: inicializados.size, fallos: fallos.size }
}

// Lee el JSON de una compra de S3 para las pruebas internas del contenedor.
export async function objeto(Key) {
  const { Body } = await s3.send(new GetObjectCommand({ Bucket: bucket, Key }))
  return JSON.parse(await Body.transformToString())
}
