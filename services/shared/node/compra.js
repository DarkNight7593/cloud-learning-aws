// Verifica que el turno pertenezca al curso y reúne los datos de la compra.
function crearCompra(alumno, curso, horario, estado) {
  const { tenant_id, curso_id } = curso
  const clave = tenant_id + '#' + curso_id
  if (horario.tenant_id_curso_id !== clave) {
    throw new Error('El horario no pertenece al curso')
  }
  // Conservamos el precio y los datos del turno al registrar la compra.
  return {
    tenant_id_dni_estado: [tenant_id, alumno.dni, estado].join('#'),
    curso_id,
    tenant_id_curso_id: clave,
    alumno_dni: alumno.dni,
    alumno_nombre: alumno.full_name,
    estado,
    horario_id: horario.horario_id,
    fecha_inicio: curso.inicio,
    fecha_fin: curso.fin,
    precio: curso.precio,
    instructor_dni: curso.instructor_dni,
    instructor_nombre: curso.instructor_nombre,
    curso_nombre: curso.nombre,
    dias: horario.dias,
    inicio_hora: horario.inicio_hora,
    fin_hora: horario.fin_hora
  }
}

module.exports = { crearCompra }
