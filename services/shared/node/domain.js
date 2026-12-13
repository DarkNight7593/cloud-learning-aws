const { check, get, query, put } = require('./db')

async function course(user, id, manage = false) {
  check(id)
  const item = await get('curso', { tenant_id: user.tenant, curso_id: id })
  check(item, 404, 'Curso no disponible.')
  if (manage) check(user.rol === 'admin' || (user.rol === 'instructor' && item.instructor_dni === user.dni),
    403, 'No puedes modificar este curso.')
  return item
}

const schedules = c => query('horario', 'tenant_id_curso_id', c.tenant_id + '#' + c.curso_id)
const purchases = c => query('compras', 'tenant_id_curso_id', c.tenant_id + '#' + c.curso_id, 'tenant_curso_index')
async function mine(user) {
  const groups = await Promise.all(['reservado','inscrito'].map(state =>
    query('compras', 'tenant_id_dni_estado', [user.tenant, user.dni, state].join('#'))))
  return groups.flat()
}

function updatePurchase(record, changes) {
  return put('compras', { ...record, ...changes }, 'horario_id = :id', { ':id': record.horario_id })
}

module.exports = { course, schedules, purchases, mine, updatePurchase }
