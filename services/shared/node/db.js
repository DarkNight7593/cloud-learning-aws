const { DynamoDBClient } = require('@aws-sdk/client-dynamodb')
const { DynamoDBDocument } = require('@aws-sdk/lib-dynamodb')

const db = DynamoDBDocument.from(new DynamoDBClient({}))
const table = name => process.env.STAGE + '-t_' + name

class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function check(condition, status = 400, message = 'Revisa los campos ingresados.') {
  if (!condition) throw new Problem(status, message)
}

async function get(name, Key) {
  return (await db.get({ TableName: table(name), Key, ConsistentRead: true })).Item
}

// Un índice secundario global solo admite lecturas con consistencia eventual.
async function query(name, field, key, index) {
  const rows = []
  let cursor
  do {
    const page = await db.query({
      TableName: table(name), IndexName: index, ConsistentRead: !index,
      KeyConditionExpression: '#field = :key', ExpressionAttributeNames: { '#field': field },
      ExpressionAttributeValues: { ':key': key }, ExclusiveStartKey: cursor
    })
    rows.push(...page.Items)
    cursor = page.LastEvaluatedKey
  } while (cursor)
  return rows
}

async function transact(actions) {
  check(actions.length <= 100, 409, 'Demasiadas inscripciones para una edición en línea.')
  if (actions.length) await db.transactWrite({ TransactItems: actions })
}

const put = (name, Item, ConditionExpression, values) => ({
  Put: { TableName: table(name), Item, ConditionExpression, ExpressionAttributeValues: values }
})
const remove = (name, Key, condition, values) => ({
  Delete: { TableName: table(name), Key, ConditionExpression: condition, ExpressionAttributeValues: values }
})

module.exports = { db, table, get, query, put, remove, transact, check, Problem }
