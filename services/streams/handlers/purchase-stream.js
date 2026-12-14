const { S3Client, DeleteObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3')
const { exportarCompra } = require('./exportarCompra')
const { imagen } = require('./eventos')

async function guardar(s3, Bucket, item, eliminar) {
  const { tenant_id_dni_estado: clave, curso_id } = item
  if (!clave || !curso_id) throw new Error('Compra sin clave')
  // Una clave estable permite repetir el evento sin duplicar objetos.
  const Key = clave.split('#')[0] + '/' + clave + '#' + curso_id + '.json'
  const command = eliminar
    ? new DeleteObjectCommand({ Bucket, Key })
    : new PutObjectCommand({ Bucket, Key, ContentType: 'application/json', Body: JSON.stringify(exportarCompra(item)) })
  await s3.send(command)
}

exports.guardar = guardar
exports.handler = require('./eventos').batch(async (record, context) => {
  const s3 = context?.s3 || new S3Client({})
  await guardar(s3, context?.bucket || process.env.BUCKET_COMPRAS, imagen(record), record.eventName === 'REMOVE')
})
