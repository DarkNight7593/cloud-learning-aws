const { consumidor } = require('./eventos')

// Identifica la institución y el curso que se deben actualizar en el buscador.
exports.handler = consumidor('t_curso', curso => [curso.tenant_id, curso.curso_id])
