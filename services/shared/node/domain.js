const { check, get, query, put } = require('./db')

// Busca un curso dentro de la institución de la sesión.
async function course(user, id) {
  check(id)
  const item = await get('curso', { tenant_id: user.tenant, curso_id: id })
  check(item, 404, 'Curso no disponible.')
  return item
}

// Comprueba que el usuario sea el instructor del curso o un administrador de la institución.
async function managedCourse(user, id) {
  const item = await course(user, id)
  const owner = user.rol === 'instructor' && item.instructor_dni === user.dni
  check(user.rol === 'admin' || owner, 403, 'No puedes modificar este curso.')
  return item
}

// Combina institución, curso y turno para localizar un horario.
function scheduleKey(tenant, courseId, scheduleId) {
  return { tenant_id_curso_id: tenant + '#' + courseId, horario_id: scheduleId }
}

// Recupera todos los turnos de un curso.
function schedules(item) {
  return query('horario', 'tenant_id_curso_id', item.tenant_id + '#' + item.curso_id)
}

// Consulta las reservas e inscripciones del curso mediante su índice.
function purchases(item) {
  return query('compras', 'tenant_id_curso_id', item.tenant_id + '#' + item.curso_id, 'tenant_curso_index')
}

// Agrupa las compras por institución, DNI del alumno y estado.
function purchasePartition(user, state) {
  return [user.tenant, user.dni, state].join('#')
}

// Consulta en paralelo las reservas e inscripciones del estudiante.
async function mine(user) {
  const groups = await Promise.all(['reservado', 'inscrito'].map(state =>
    query('compras', 'tenant_id_dni_estado', purchasePartition(user, state))
  ))
  return groups.flat()
}

// Prepara la actualización de una compra si todavía conserva el mismo turno.
function updatePurchase(record, changes) {
  return put('compras', { ...record, ...changes }, 'horario_id = :id', { ':id': record.horario_id })
}

module.exports = { course, managedCourse, scheduleKey, schedules, purchases, purchasePartition, mine, updatePurchase }
