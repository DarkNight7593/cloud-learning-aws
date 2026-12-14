# Acceso y permisos

El formulario solicita organización, perfil, DNI de ocho dígitos y contraseña. Las credenciales se verifican en la [Lambda de usuarios](../services/users/handlers/main.py). Elegir un perfil en pantalla solo identifica la cuenta a consultar.

| Operación | Estudiante | Instructor | Administrador |
|---|---|---|---|
| Alta de cuenta | Registro público | Alta por administrador | Operador autorizado |
| Reservar y confirmar | Propias | — | — |
| Crear cursos y gestionar horarios | — | Cursos propios | Supervisión institucional |
| Consultar inscritos | — | Cursos propios | Institución |
| Listar usuarios y editar organización | — | — | Institución |

## Sesión

Las contraseñas se procesan con PBKDF2-HMAC-SHA256 y una sal aleatoria por cuenta. Cada sesión dura una hora. Solo se guarda el hash SHA-256 del token aleatorio. Si se activa una segunda EC2 web, ambas instancias consultan la misma sesión en DynamoDB.

La cookie `campus` usa `HttpOnly` y `SameSite=Strict`. En AWS exige `Secure` por defecto. Solo se admite HTTP al activar expresamente el modo de demostración. No uses credenciales reales con ese modo.

Las solicitudes de escritura requieren la cabecera `X-Campus: web`. Nginx ofrece un único origen y la API no habilita CORS general. Las Lambdas validan el perfil y el propietario del recurso. La caducidad se comprueba al leer y el logout elimina la sesión. TTL limpia los registros vencidos en AWS.

## Operaciones restringidas

La creación de organizaciones requiere firma IAM en API Gateway. El alta de administradores se realiza desde el [script del operador](../ingestion/main.py) con permisos AWS y contraseña solicitada sin eco. La aplicación pública no admite el alta de administradores.

El perfil de AWS CLI identifica al operador. Los roles de Lambda permiten ejecutar la lógica del servicio. El perfil EC2 se asigna a las máquinas. Estos permisos son independientes de los perfiles de la aplicación.
