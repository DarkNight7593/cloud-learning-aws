# Modelo de datos en DynamoDB

Cada entorno utiliza un prefijo, por ejemplo `dev-t_curso`. El identificador de institución se obtiene de la sesión y forma parte de las claves. Las seis tablas usan capacidad bajo demanda.

| Tabla | Clave de partición | Clave de orden | Consulta |
|---|---|---|---|
| [t_org](../services/organizations/serverless.yml) | tenant_id | — | Datos de la organización |
| [t_usuario](../services/users/serverless.yml) | tenant_id_rol | dni | Usuarios de un perfil |
| [t_token](../services/users/serverless.yml) | tenant_id | token | Verificar una sesión por su hash |
| [t_curso](../services/courses/serverless.yml) | tenant_id | curso_id | Oferta de una institución |
| [t_horario](../services/schedules/serverless.yml) | tenant_id_curso_id | horario_id | Turnos del curso |
| [t_compras](../services/purchases/serverless.yml) | tenant_id_dni_estado | curso_id | Carrito o matrículas de una persona |

Se unen los componentes de una clave con `#`. Por ejemplo, `sur#10000001#reservado` agrupa las reservas de una cuenta ficticia.

## Índices secundarios

- `tenant_instructor_index` agrupa los cursos de un docente de la institución.
- `tenant_horario_index` permite localizar horarios por institución.
- `tenant_curso_index` recupera las compras por curso y estudiante.
- `tenant_curso_horario_index` permite consultar por curso y horario.

Los índices secundarios globales pueden tardar en reflejar cambios. Las lecturas de tablas base utilizan consistencia fuerte en las operaciones críticas. Las consultas internas recorren las páginas con `LastEvaluatedKey`.

## Consistencia

Una persona puede reservar un único turno por curso. La [transacción](../services/purchases/handlers/main.js) comprueba que no exista una inscripción previa. Para confirmar debe existir una reserva del mismo horario. Un intento duplicado devuelve 409. Al cancelar una reserva se libera el turno.

Los cambios de precio respetan el precio de una inscripción confirmada. La edición de horarios conserva el contador de ocupación. Las modificaciones que excedan las 100 acciones de una transacción se rechazan. Las actualizaciones de datos derivados consultan índices secundarios y deben reconciliarse ante cambios simultáneos.

## Eventos

Las tablas de cursos, horarios y compras publican la imagen anterior y nueva. Los [consumidores](../services/streams/serverless.yml) procesan lotes de cinco registros. Los de curso y horario vuelven a leer las tablas para reconstruir el documento. El de compras mantiene un objeto privado por clave de compra y retira el de una reserva cancelada. Es una proyección del estado actual, sin historial de auditoría inmutable.

Los objetos de compras incluyen información del alumno. En el laboratorio solo deben utilizarse datos ficticios.
