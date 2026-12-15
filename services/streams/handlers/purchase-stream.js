const { S3Client, DeleteObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3')
const { exportarCompra } = require('./exportarCompra')
const { batch, imagen } = require('./eventos')

// Escribe o elimina el archivo JSON de la compra en S3.
async function guardar(s3, Bucket, item, eliminar) {
  const { tenant_id_dni_estado: clave, curso_id } = item
  if (!clave || !curso_id) throw new Error('Compra sin clave')
  // Una clave estable permite repetir el evento sin duplicar objetos.
  const Key = clave.split('#')[0] + '/' + clave + '#' + curso_id + '.json'
  const command = eliminar
    ? new DeleteObjectCommand({ Bucket, Key })
    : new PutObjectCommand({ Bucket, Key, ContentType: 'application/json', Body: JSON.stringify(exportarCompra(item)) })
  await s3.send(command)
  return eliminar ? 'DeleteObject' : 'PutObject'
}

exports.guardar = guardar
// Procesa los cambios de compras y retira el archivo de los registros eliminados.
exports.handler = batch('t_compras', async (record, context) => {
  const s3 = context?.s3 || new S3Client({})
  return guardar(s3, context?.bucket || process.env.BUCKET_COMPRAS, imagen(record), record.eventName === 'REMOVE')
})
