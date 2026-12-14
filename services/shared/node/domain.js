const { check, get, query, put } = require('./db')

async function course(user, id) {
  check(id)
  const item = await get('curso', { tenant_id: user.tenant, curso_id: id })
  check(item, 404, 'Curso no disponible.')
  return item
}

async function managedCourse(user, id) {
  const item = await course(user, id)
  const owner = user.rol === 'instructor' && item.instructor_dni === user.dni
  check(user.rol === 'admin' || owner, 403, 'No puedes modificar este curso.')
  return item
}

function scheduleKey(tenant, courseId, scheduleId) {
  return { tenant_id_curso_id: tenant + '#' + courseId, horario_id: scheduleId }
}

function schedules(item) {
  return query('horario', 'tenant_id_curso_id', item.tenant_id + '#' + item.curso_id)
}

function purchases(item) {
  return query('compras', 'tenant_id_curso_id', item.tenant_id + '#' + item.curso_id, 'tenant_curso_index')
}

function purchasePartition(user, state) {
  return [user.tenant, user.dni, state].join('#')
}

async function mine(user) {
  // Cada estado ocupa una partición distinta para separar el carrito de las matrículas.
  const groups = await Promise.all(['reservado', 'inscrito'].map(state =>
    query('compras', 'tenant_id_dni_estado', purchasePartition(user, state))
  ))
  return groups.flat()
}

function updatePurchase(record, changes) {
  return put('compras', { ...record, ...changes }, 'horario_id = :id', { ':id': record.horario_id })
}

module.exports = { course, managedCourse, scheduleKey, schedules, purchases, purchasePartition, mine, updatePurchase }
