# Modelo de datos en DynamoDB

Las **seis tablas bajo demanda** incluyen la institución en su clave de partición. El nombre de cada tabla incorpora el entorno, como `dev-t_curso`.

## Tablas y patrones de acceso

| Tabla | Clave de partición | Clave de ordenación | Consulta principal |
|---|---|---|---|
| [t_org](../services/organizations/serverless.yml) | `tenant_id` | — | Datos de una institución. |
| [t_usuario](../services/users/serverless.yml) | `tenant_id_rol` | `dni` | Cuenta por institución, perfil y DNI. |
| [t_token](../services/users/serverless.yml) | `tenant_id` | `token` | [Sesión](sessions.md) por el hash del token. |
| [t_curso](../services/courses/serverless.yml) | `tenant_id` | `curso_id` | Catálogo de una institución. |
| [t_horario](../services/schedules/serverless.yml) | `tenant_id_curso_id` | `horario_id` | Turnos de un curso. |
| [t_compras](../services/purchases/serverless.yml) | `tenant_id_dni_estado` | `curso_id` | Reservas o inscripciones de un estudiante. |

La [clave](../services/shared/node/domain.js) `udemy#10000001#reservado` agrupa el carrito de un estudiante. Dentro de esa partición, `curso_id` identifica cada reserva.

## Transacciones de matrícula

La [Lambda de compras](../services/purchases/handlers/main.js) actualiza la reserva y la ocupación de forma atómica.

| Operación | Escritura en `t_compras` | `t_horario.ocupados` |
|---|---|---|
| Reservar | Crea una reserva única por estudiante y curso sin inscripción previa. | +1 |
| Confirmar | Sustituye la reserva del mismo turno por una inscripción. | Sin cambio |
| Cancelar | Elimina la reserva del turno. | −1 |

Las [inscripciones confirmadas](../services/courses/handlers/main.js) conservan el precio original del curso.

## Índices secundarios globales

| Índice | Tabla | Consulta |
|---|---|---|
| `tenant_instructor_index` | `t_curso` | Cursos por instructor. |
| `tenant_horario_index` | `t_horario` | Turnos por institución. |
| `tenant_curso_index` | `t_compras` | Compras por curso y estudiante. |
| `tenant_curso_horario_index` | `t_compras` | Compras por curso y turno. |

Las [lecturas por clave en Node.js](../services/shared/node/db.js) usan consistencia fuerte. Los índices secundarios emplean consistencia eventual.

## DynamoDB Streams

Los [tres consumidores](../services/streams/serverless.yml) procesan lotes de hasta cinco registros.

- **Elasticsearch.** Los [consumidores de cursos y horarios](../services/streams/handlers/eventos.js) reconstruyen el documento del curso con los datos actuales.
- **S3.** El [consumidor de compras](../services/streams/handlers/purchase-stream.js) mantiene un objeto privado por compra y elimina las reservas canceladas.
