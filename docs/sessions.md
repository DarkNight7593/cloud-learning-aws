# Autenticación y sesiones

La [Lambda de usuarios](../services/users/handlers/main.py) emite un token aleatorio por inicio de sesión. DynamoDB centraliza las sesiones de ambas instancias web. **Cada sesión dura una hora, sin renovación automática.**

[Arquitectura](../README.md#arquitectura-en-aws) · [Permisos por perfil](authentication.md) · [Modelo de datos](database.md)

## Inicio de sesión y reserva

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

## Almacenamiento

| Componente | Implementación |
|---|---|
| `t_usuario` | La combinación de institución, perfil y DNI identifica la cuenta. [PBKDF2-HMAC-SHA256](../services/shared/python/credentials.py) deriva el hash de la contraseña con una sal aleatoria y 600 000 iteraciones. |
| Cookie `campus` | Contiene la institución y el token de 32 bytes en hexadecimal. Usa `HttpOnly`, `SameSite=Strict` y `Max-Age=3600`. |
| `t_token` | La clave combina `tenant_id` con el hash SHA-256 del token. El registro incluye `dni`, `full_name`, `rol` y `expires_at`. |

## Validación y revocación

- **Validación.** [React](../frontend/src/App.tsx) recupera el perfil con `POST /api/usuario/validar`. Cada Lambda protegida calcula el hash del token recibido y consulta la sesión mediante los módulos de [Python](../services/shared/python/http_api.py) y [Node.js](../services/shared/node/api.js).
- **Caducidad.** Las Lambda rechazan la sesión desde el instante indicado en `expires_at`. El [TTL de DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/ttl-expired-items.html) elimina los registros vencidos en segundo plano.
- **Cierre.** `POST /api/usuario/logout` elimina la sesión activa de `t_token` y borra la cookie con `Max-Age=0`.

**Demo HTTP.** El modo `ALLOW_HTTP_DEMO=true` transmite la contraseña y la cookie sin cifrar. Uso exclusivo con datos ficticios.
