const { consumidor } = require('./eventos')

// Extrae de la clave del horario la institución y el curso que se deben reindexar.
exports.handler = consumidor('t_horario', turno => turno.tenant_id_curso_id.split('#'))
