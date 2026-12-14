// Selecciona los campos que se guardan en S3 y normaliza las fechas y las horas.
function exportarCompra(item) {
  const {
    curso_id,
    curso_nombre,
    alumno_dni,
    alumno_nombre,
    instructor_dni,
    instructor_nombre,
    estado,
    horario_id,
    dias,
    inicio_hora,
    fin_hora,
    precio,
    fecha_inicio,
    fecha_fin
  } = item;

  return {
    curso_id,
    curso_nombre,
    alumno_dni,
    alumno_nombre,
    instructor_dni,
    instructor_nombre,
    estado,
    horario_id,
    dias: dias ?? [],
    inicio_hora: normalizarHora(inicio_hora),
    fin_hora: normalizarHora(fin_hora),
    precio,
    fecha_inicio: normalizarFecha(fecha_inicio),
    fecha_fin: normalizarFecha(fecha_fin)
  };
}

// Convierte la hora a HH:MM:00 o devuelve null si falta el formato esperado.
function normalizarHora(h) {
  if (typeof h !== 'string') return null;
  const m = h.match(/^\d{2}:\d{2}/);
  return m ? `${m[0]}:00` : null;
}

// Extrae la fecha en formato AAAA-MM-DD o devuelve null si falta.
function normalizarFecha(f) {
  if (typeof f !== 'string') return null;
  const match = f.match(/^\d{4}-\d{2}-\d{2}/); // formato YYYY-MM-DD
  return match ? match[0] : null;
}

module.exports = { exportarCompra }
