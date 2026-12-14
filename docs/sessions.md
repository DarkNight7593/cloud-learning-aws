# Autenticación y sesiones en AWS

Al iniciar sesión, el navegador recibe una cookie válida durante **una hora**. Las dos webs envían sus peticiones a funciones Lambda que consultan la misma tabla de DynamoDB. Así, si el balanceador envía la siguiente petición al otro servidor, la sesión sigue activa.

[Arquitectura](../README.md#arquitectura-en-aws) · [Permisos por perfil](authentication.md) · [Tablas e índices](database.md)

## Del inicio de sesión a una reserva

El navegador llama a `/api`. [Nginx](../frontend/nginx/default.conf.template) dirige cada petición a API Gateway, que invoca la Lambda correspondiente. El gráfico sigue una reserva después de un inicio de sesión correcto.

```mermaid
sequenceDiagram
    participant B as Navegador
    participant U as Lambda de usuarios
    participant D as DynamoDB
    participant C as Lambda de compras
    B->>U: Iniciar sesión
    U->>D: Leer cuenta en t_usuario
    D-->>U: Cuenta y hash de contraseña
    U->>U: Verificar contraseña y generar token
    U->>D: Guardar hash del token y vencimiento en t_token
    U-->>B: Cookie campus y perfil
    B->>C: Reservar turno con la cookie
    C->>D: Leer t_token por institución y hash
    D-->>C: Sesión o registro ausente
    alt Sesión ausente o vencida
        C-->>B: 401 · Iniciar sesión de nuevo
    else Perfil sin permiso
        C-->>B: 403 · Reserva no permitida
    else Estudiante con turno disponible
        C->>D: Actualizar t_horario y t_compras
        C-->>B: Reserva registrada
    end
```

## Qué se guarda y dónde

| Lugar | Datos | Para qué se usan |
|---|---|---|
| `dev-t_usuario` | Claves `tenant_id_rol` y `dni`. El campo `password` guarda algoritmo, iteraciones, sal y hash. | Localizar la cuenta y [verificar la contraseña](../services/shared/python/credentials.py) con PBKDF2-HMAC-SHA256 y 600 000 iteraciones. |
| Cookie `campus` | Identificador de institución y token aleatorio de 32 bytes en hexadecimal, separados por un punto. | El navegador envía la cookie en cada petición. React recibe el perfil y deja que el navegador gestione el token. |
| `dev-t_token` | Claves `tenant_id` y `token`. El campo `token` contiene el hash SHA-256 del token original. También guarda `dni`, `full_name`, `rol` y `expires_at`. | Identificar la sesión y comprobar su vencimiento en segundos Unix. |

El prefijo `dev-` corresponde al entorno. Por ejemplo, al entrar como estudiante de Udemy, la [Lambda de inicio de sesión](../services/users/handlers/main.py) busca la combinación `udemy#alumno` y el DNI. Si las credenciales son válidas, crea una sesión nueva.

## Cuándo se admite una petición

Al abrir el campus, [React](../frontend/src/App.tsx) llama a `POST /api/usuario/validar` para recuperar el perfil. Después, cada Lambda protegida verifica la cookie mediante el código compartido de [Python](../services/shared/python/http_api.py) o [Node.js](../services/shared/node/api.js). Calcula el hash, lee la sesión y exige que `expires_at` sea posterior a la hora actual.

| Situación | Respuesta |
|---|---|
| Sesión vigente y operación permitida | La Lambda continúa con las reglas de negocio, como comprobar que exista el turno y que la reserva no esté duplicada. |
| Falta la cookie, el token es inválido o la sesión venció | La API responde `401`. La [web](../frontend/src/modelo.ts) vuelve al acceso al detectar la respuesta. |
| La sesión es válida pero el perfil no puede realizar la acción | La API responde `403`. Por ejemplo, un instructor no puede [reservar como alumno](../services/purchases/handlers/main.js). |

Las peticiones de escritura también requieren la cabecera `X-Campus: web`. Si falta, la API devuelve `403` antes de procesar la operación.

**Caducidad.** Si entras a las 10:00 y consultas un curso a las 10:59, a las 11:00 debes iniciar sesión de nuevo. Consultar el curso no renueva el plazo. El [TTL de DynamoDB](../services/users/serverless.yml) limpia los registros vencidos en segundo plano. La Lambda rechaza el token aunque [la fila siga presente](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ttl-expired-items.html).

**Cierre manual.** `POST /api/usuario/logout` elimina la sesión vigente de `t_token` y devuelve la cookie con `Max-Age=0`. Las demás sesiones de la misma cuenta conservan su propio vencimiento.

**Límite de la demo.** La cookie usa `HttpOnly` y `SameSite=Strict`. Con `ALLOW_HTTP_DEMO=true`, la contraseña y la cookie viajan por HTTP sin cifrar. Usa únicamente datos ficticios.
