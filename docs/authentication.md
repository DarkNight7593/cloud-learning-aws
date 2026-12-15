# Identidad y permisos

Las Lambda autorizan cada operación según la **institución, el perfil y la titularidad del recurso**. La [sesión](sessions.md) aporta la institución, el rol y el DNI.

| Perfil | Alta | Permisos |
|---|---|---|
| Estudiante | Registro público | Consultar el catálogo, reservar turnos y confirmar matrículas propias. |
| Instructor | Administrador | Publicar cursos, gestionar horarios y consultar inscritos en sus cursos. |
| Administrador | Operador de AWS | Registrar instructores, consultar usuarios y gestionar la institución, sus cursos y horarios. |

## Controles de acceso

- [Usuarios](../services/users/handlers/main.py) verifica las credenciales y restringe el registro público al perfil de estudiante.
- [Organizaciones](../services/organizations/handlers/main.py) limita la edición a la institución del administrador.
- [`managedCourse`](../services/shared/node/domain.js) autoriza cambios al instructor responsable o al administrador de la institución.
- [Compras](../services/purchases/handlers/main.js) vincula cada reserva al estudiante autenticado.

Las rutas protegidas devuelven `401` por sesión ausente, inválida o vencida y `403` por falta de permisos. Las [escrituras web](../services/shared/node/api.js) requieren la cabecera `X-Campus: web`.

## Administración en AWS

La [ruta de alta de instituciones](../services/organizations/serverless.yml) exige autorización IAM. El [operador](../ingestion/main.py) invoca la Lambda de organizaciones y registra al administrador en DynamoDB. La carga de ejemplo conserva al administrador existente y genera una contraseña aleatoria por cada cuenta nueva. Solo muestra la clave al crearla y guarda su hash en `t_usuario`.
