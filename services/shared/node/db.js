const { DynamoDBClient } = require('@aws-sdk/client-dynamodb')
const { DynamoDBDocument } = require('@aws-sdk/lib-dynamodb')

const db = DynamoDBDocument.from(new DynamoDBClient({}))
// Forma el nombre de la tabla con el prefijo del entorno.
const table = name => process.env.STAGE + '-t_' + name

class Problem extends Error {
  // Guarda el código HTTP y el mensaje del error.
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Interrumpe la operación si no se cumple la condición indicada.
function check(condition, status = 400, message = 'Revisa los campos ingresados.') {
  if (!condition) throw new Problem(status, message)
}

// Lee un registro por su clave con consistencia fuerte.
async function get(name, Key) {
  return (await db.get({ TableName: table(name), Key, ConsistentRead: true })).Item
}

// Recorre todas las páginas de una tabla o índice y reúne sus registros.
async function query(name, field, key, index) {
  const rows = []
  let cursor
  do {
    const page = await db.query({
      // Los índices secundarios globales solo admiten lecturas con consistencia eventual.
      TableName: table(name), IndexName: index, ConsistentRead: !index,
      KeyConditionExpression: '#field = :key', ExpressionAttributeNames: { '#field': field },
      ExpressionAttributeValues: { ':key': key }, ExclusiveStartKey: cursor
    })
    rows.push(...page.Items)
    cursor = page.LastEvaluatedKey
  } while (cursor)
  return rows
}

// Ejecuta hasta 100 operaciones como una sola transacción.
async function transact(actions) {
  check(actions.length <= 100, 409, 'Demasiadas inscripciones para una edición en línea.')
  if (actions.length) await db.transactWrite({ TransactItems: actions })
}

// Prepara una escritura con una condición para la transacción.
const put = (name, Item, ConditionExpression, values) => ({
  Put: { TableName: table(name), Item, ConditionExpression, ExpressionAttributeValues: values }
})
// Prepara un borrado que solo se aplica si se cumple la condición.
const remove = (name, Key, condition, values) => ({
  Delete: { TableName: table(name), Key, ConditionExpression: condition, ExpressionAttributeValues: values }
})

module.exports = { db, table, get, query, put, remove, transact, check, Problem }
