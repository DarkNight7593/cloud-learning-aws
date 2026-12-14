# Acceso y permisos

El formulario solicita organización, perfil, DNI de ocho dígitos y contraseña. Las credenciales se verifican en la [Lambda de usuarios](../services/users/handlers/main.py). Elegir un perfil en pantalla solo identifica la cuenta a consultar.

| Operación | Estudiante | Instructor | Administrador |
|---|---|---|---|
| Alta de cuenta | Registro público | Alta por administrador | Operador autorizado |
| Reservar y confirmar | Propias | — | — |
| Crear cursos y gestionar horarios | — | Cursos propios | Supervisión institucional |
| Consultar inscritos | — | Cursos propios | Institución |
| Listar usuarios y editar organización | — | — | Institución |

## Cómo se decide el acceso

La [sesión](sessions.md) identifica la institución, el perfil y el DNI. Después, la Lambda comprueba si esa cuenta puede realizar la operación. Por ejemplo, [`managedCourse`](../services/shared/node/domain.js) busca el curso en la institución de la sesión y admite al instructor responsable o a un administrador de esa institución.

## Operaciones restringidas

La creación de organizaciones requiere firma IAM en API Gateway. El alta de administradores se realiza desde el [script del operador](../ingestion/main.py) con permisos AWS y contraseña solicitada sin eco. La aplicación pública no admite el alta de administradores.

El perfil de AWS CLI identifica al operador. Los roles de Lambda permiten ejecutar la lógica del servicio. El perfil EC2 se asigna a las máquinas. Estos permisos son independientes de los perfiles de la aplicación.
