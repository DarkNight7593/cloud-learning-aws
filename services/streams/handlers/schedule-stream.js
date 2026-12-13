const { consumidor } = require('./eventos')

exports.handler = consumidor(turno => turno.tenant_id_curso_id.split('#'))
