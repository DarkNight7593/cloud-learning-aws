// Las dos fuentes de eventos actualizan el mismo documento de búsqueda.
function documentoCurso(curso, horarios = []) {
  const { curso_id, nombre, descripcion, inicio, fin, precio } = curso
  return { curso_id, nombre, descripcion, inicio, fin, precio, horarios,
    instructor_nombre: curso.instructor_nombre, instructor_dni: curso.instructor_dni, informacion: curso.informacion }
}

// El índice usa minutos desde medianoche para comparar turnos.
function minutos(hora) {
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

function aplicarHorario(horarios, evento, horario) {
  const anteriores = horarios.filter(h => h.horario_id !== horario.horario_id)
  if (evento === 'REMOVE') return anteriores
  if (!['INSERT', 'MODIFY'].includes(evento)) throw new Error('Evento de horario desconocido')
  const nuevo = {
    ...horario,
    inicio_hora_min: minutos(horario.inicio_hora),
    fin_hora_min: minutos(horario.fin_hora)
  }
  return [...anteriores, nuevo].sort((a, b) => a.inicio_hora_min - b.inicio_hora_min)
}

module.exports = { documentoCurso, aplicarHorario }
