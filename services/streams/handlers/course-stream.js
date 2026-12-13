const { consumidor } = require('./eventos')

exports.handler = consumidor(curso => [curso.tenant_id, curso.curso_id])
