# Despliegue en AWS

## Orden del despliegue

Una **pila** agrupa recursos que CloudFormation administra juntos. En este proyecto, cada `serverless.yml` define un servicio y [Serverless crea o actualiza su pila](https://www.serverless.com/framework/docs/providers/aws/guide/deploying). Con `STAGE=dev`, el nombre de la pila termina en `-dev`.

**Siete pilas, ocho operaciones.** La infraestructura se despliega en dos fases. Las Lambda necesitan la red antes de publicar las API. Después, Nginx necesita las URL de esas API para dirigir las peticiones del navegador.

```mermaid
flowchart TD
    A["1 · campus-infra-dev<br/>Red y EC2 de búsqueda"]
    B["2 a 6 · Cinco pilas de API<br/>Usuarios, organizaciones, horarios, cursos y compras"]
    C["7 · sync-elasticsearch-dev<br/>Tres consumidores y un bucket de compras"]
    D["8 · Actualización de campus-infra-dev<br/>Balanceador y una o dos EC2 web"]
    A -->|Subredes privadas y acceso al buscador| B
    B -->|Eventos de cursos, horarios y compras| C
    B -->|Cinco URL para Nginx| D
    C -.->|Siguiente paso del script| D
```

### Qué define cada serverless.yml

| Paso | Pila y archivo | Lambda | Recursos y función |
|---|---|---:|---|
| 1 y 8 | [campus-infra-dev](../infrastructure/serverless.yml) | 0 | VPC, subredes, seguridad, perfil de EC2, búsqueda, balanceador y web. |
| 2 | [api-usuario-dev](../services/users/serverless.yml) | 7 | Registro, acceso y sesiones. Tablas `t_usuario` y `t_token`. |
| 3 | [api-org-dev](../services/organizations/serverless.yml) | 5 | Instituciones y preparación del índice de búsqueda. Tabla `t_org`. |
| 4 | [api-horario-dev](../services/schedules/serverless.yml) | 6 | Turnos y validación de cruces. Tabla `t_horario` con stream. |
| 5 | [api-curso-dev](../services/courses/serverless.yml) | 6 | Catálogo, edición y búsqueda con FastAPI. Tabla `t_curso` con stream. |
| 6 | [api-compras-dev](../services/purchases/serverless.yml) | 5 | Reservas, cancelaciones e inscripciones. Tabla `t_compras` con stream. |
| 7 | [sync-elasticsearch-dev](../services/streams/serverless.yml) | 3 | Actualiza Elasticsearch al cambiar cursos u horarios y guarda compras en S3. |

Las cinco API suman 29 Lambda, incluidas las que sirven OpenAPI. Los tres consumidores completan las 32 funciones. Las [seis tablas](database.md) llevan el prefijo del entorno, por ejemplo `dev-t_curso`.

Para leer un manifiesto, empieza por `service` (nombre) y `provider` (entorno y permisos). En los servicios de aplicación, `functions` enlaza cada función con una ruta HTTP o un stream. `resources` declara los recursos adicionales. Los archivos de [red](../infrastructure/network.yml), [seguridad](../infrastructure/security.yml), [permisos](../infrastructure/iam.yml), [cómputo](../infrastructure/compute.yml) y [balanceador](../infrastructure/load-balancer.yml) son partes de una sola pila.

### Qué hace cada script

Desde Git Bash en tu PC o desde AWS CloudShell, usa [deploy.sh](../deploy.sh). Los demás scripts se cargan desde él, se ejecutan en EC2 o forman parte de las pruebas.

| Dónde se ejecuta | Script | Responsabilidad |
|---|---|---|
| Terminal | [deploy.sh](../deploy.sh) | Interpreta el comando y coordina el orden de ejecución. |
| Terminal | [scripts/check.sh](../scripts/check.sh) | Lee `.env`, valida la cuenta, el commit publicado y la pertenencia de las pilas. |
| Terminal | [scripts/deploy-infra.sh](../scripts/deploy-infra.sh) | Despliega la red, lee las salidas de CloudFormation y conecta la web con las API. |
| Terminal | [services/deploy.sh](../services/deploy.sh) | Prepara cada servicio con su código compartido y llama a Serverless. |
| Terminal | [scripts/status.sh](../scripts/status.sh) | Consulta al balanceador y muestra qué instancias responden y cuál es la URL. |
| Terminal | [scripts/destroy.sh](../scripts/destroy.sh) | Pide confirmación y retira primero los consumidores, luego las API y por último la infraestructura. |
| EC2 web | [frontend-init.sh](../infrastructure/scripts/frontend-init.sh) | Prepara memoria para la compilación y arranca React y Nginx con Docker Compose. |
| EC2 de búsqueda | [search-init.sh](../infrastructure/scripts/search-init.sh) | Inicia FastAPI y un nodo compartido de Elasticsearch con Docker Compose. |
| Cada EC2 | [update.sh](../infrastructure/scripts/update.sh) | Aplica un commit de `main` y trata de volver al anterior si falla. |
| Local o CI | [scripts/test.sh](../scripts/test.sh) | Revisa los scripts y ejecuta las pruebas con Docker. Escribe datos ficticios en la demo. |
| Local o CI | [tests/contracts/packages.sh](../tests/contracts/packages.sh) | Comprueba los paquetes de cada servicio. Simula las respuestas de AWS y Serverless. |

## Desplegar en una cuenta personal

**El plan gratuito dura hasta seis meses o hasta agotar los créditos, lo que ocurra primero.** Revisa el saldo y la fecha de vencimiento en [AWS Billing](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html). Las instancias y el [balanceador](https://aws.amazon.com/elasticloadbalancing/pricing/) pueden consumir créditos aunque no haya usuarios conectados. Comprueba qué servicios admite tu cuenta y retira los recursos al terminar la prueba.

### Configuración inicial

| Función | [Tipo T4g](https://aws.amazon.com/ec2/instance-types/t4/) | vCPU | RAM | Disco gp3 |
|---|---|---:|---:|---:|
| Web con Nginx | `t4g.micro` | 2 | 1 GiB | 12 GiB |
| FastAPI y Elasticsearch | `t4g.small` | 2 | 2 GiB | 16 GiB |

**Cuota regional.** Las dos EC2 necesitan 4 vCPU disponibles. Con `FRONTEND_INSTANCES=2` se añade otra web en la segunda zona y el total sube a 6 vCPU. AWS publica una [cuota inicial de 5 vCPU](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-quotas.html). Antes de desplegar, busca «Running On-Demand Standard» en Service Quotas para EC2 en tu región. Resta las vCPU que ya usan otras instancias de ese grupo.

**Coste de referencia.** En `us-east-1`, 730 horas de Linux bajo demanda para la [web](https://instances.vantage.sh/aws/ec2/t4g.micro) y la [búsqueda](https://instances.vantage.sh/aws/ec2/t4g.small) suman unos 18,40 USD de cómputo antes de créditos. Añade el balanceador, las [IPv4 públicas](https://aws.amazon.com/vpc/pricing/), los discos y el consumo de los demás servicios. Comprueba los [tipos y las imágenes admitidos por tu plan](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html).

La imagen de Ubuntu es ARM64. Si ya tienes un `.env`, actualiza los dos tipos de instancia según [`.env.example`](../.env.example). El modo de CPU estándar limita el rendimiento al agotar los créditos de ráfaga. La primera compilación puede tardar varios minutos. Para migrar desde x86 hay que reemplazar las instancias mediante la pila de infraestructura. Guarda los datos necesarios antes del cambio y reconstruye los índices desde DynamoDB.

### 1. Requisitos

- Bash, Git, AWS CLI v2, Node.js 22 y Serverless Framework v4 autenticado. En Windows usa Git Bash o WSL con todas las herramientas en la misma terminal. La instalación de la CLI y su inicio de sesión son independientes del perfil de AWS.
- Python 3.11 o superior con las [dependencias de ingesta](../ingestion/requirements.txt) para `admin`, `seed` y `reindex`.
- Una copia limpia de `main` ya publicada en un repositorio público de GitHub. La URL HTTPS debe ser la de `origin` o estar definida en `REPOSITORY_URL`. Las EC2 descargan el SHA exacto del despliegue.
- Permisos para CloudFormation, Lambda, API Gateway REST, EC2, VPC, S3, DynamoDB, CloudWatch Logs, lectura del parámetro SSM de Ubuntu y uso de los roles correspondientes. El operador necesita permisos de IAM para crear y gestionar los roles y el perfil de EC2, así como delegar los roles con `iam:PassRole`.
- Para HTTPS, un certificado de ACM en la región elegida y control del dominio. Configura el registro DNS hacia el nombre del balanceador mostrado por `status`.

Consulta las referencias sobre [recursos de Serverless](https://www.serverless.com/framework/docs/providers/aws/guide/resources), [roles de ejecución](https://www.serverless.com/framework/docs/providers/aws/guide/iam) y [arranque de EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/user-data.html).

### 2. Configurar una sesión

```bash
cp .env.example .env
```

Edita el archivo como texto plano, sin comillas ni espacios alrededor de `=`. Se excluye de Git. No pegues claves ni tokens en el repositorio.

En tu PC, cambia `AWS_PROFILE=personal` por el nombre del [perfil de AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html) que tengas configurado. Si usas el perfil predeterminado, indica `AWS_PROFILE=default`. En CloudShell elimina esa línea para utilizar la sesión de la consola. Comprueba que no haya credenciales de otra cuenta en las variables de entorno.

Por defecto se usan la región `us-east-1` y el entorno `dev`. Los roles de Lambda y el perfil de EC2 se crean en tu cuenta durante el despliegue.

Elige una modalidad de acceso antes de publicar la web.

- **HTTPS**. Define `CERTIFICATE_ARN` y `PUBLIC_DOMAIN`. El listener HTTP redirige a HTTPS.
- **Práctica temporal**. Solo si aceptas que HTTP transmite los datos sin cifrar, usa `ALLOW_HTTP_DEMO=true` con identidades y contraseñas ficticias. El valor predeterminado bloquea el alta de infraestructura sin certificado.

### 3. Comprobar la cuenta y desplegar

```bash
./deploy.sh check
```

Comprueba que la cuenta y la región mostradas sean las que elegiste. El comando valida la identidad y las herramientas. Los permisos para crear recursos se comprueban durante el despliegue.

```bash
./deploy.sh all
```

El script ejecuta las ocho operaciones y muestra el estado al terminar. El primer arranque puede demorar varios minutos. Si una fase falla, revisa los eventos de esa pila antes de repetirla.

### 4. Preparar la primera organización

En una terminal con el entorno de Python activo, instala las dependencias de proyecto antes de ejecutar los comandos de datos.

```bash
python3 -m pip install -r ingestion/requirements.txt
./deploy.sh admin udemy
```

El operador escribe el DNI ficticio, el nombre y la contraseña en la terminal. El script invoca la función de alta de organización, espera al índice y registra al administrador en DynamoDB. Abre la web, elige la institución y accede con el perfil Administrador. Crea un instructor desde Usuarios. Los estudiantes pueden registrarse desde el acceso.

**Catálogo de prueba.** Ejecuta `./deploy.sh seed` para cargar en Udemy un instructor, un alumno y tres cursos con un turno cada uno. Hay una matrícula, una reserva y un curso libre. En total se crean hasta 11 registros contando la institución. Las sesiones se crean al iniciar sesión. Para probar otra institución usa `./deploy.sh seed cursarplus` o `./deploy.sh seed edutec`.

La carga respeta las claves existentes. Las cuentas ficticias tienen contraseñas aleatorias. Usa el administrador que registraste para gestionar usuarios o regístrate como estudiante.

Comprueba el recorrido completo creando un curso y un horario, buscando el título, reservando y confirmando una matrícula. Verifica los registros de los consumidores en CloudWatch y el JSON en el bucket de compras.

### 5. Cambios posteriores

| Comando | Alcance |
|---|---|
| `./deploy.sh infra` | Prepara la infraestructura. En el primer despliegue la web espera las URL de las API. |
| `./deploy.sh api` | Las cinco API |
| `./deploy.sh api users` | Solo usuarios. También admite organizations, courses, schedules y purchases. |
| `./deploy.sh streams` | Los tres consumidores |
| `./deploy.sh status` | Salidas de infraestructura y salud de los destinos web |

Publicar un commit en GitHub ejecuta validaciones. Las máquinas existentes conservan su versión hasta que el operador la actualiza.

Desde una terminal autorizada de la EC2, por ejemplo Session Manager si está disponible, ejecuta el script instalado durante el primer arranque.

```bash
sudo /usr/local/bin/update.sh
```

Puede pasarse el SHA de un commit de `main` para fijar la versión. El script también queda enlazado en `/home/ubuntu/update.sh`. Actualiza una máquina a la vez. Para reducir interrupciones, retírala temporalmente del grupo de destino, espera el drenaje, actualízala y vuelve a registrarla. Comprueba que aparezca saludable antes de pasar a la otra. Se necesitan permisos del balanceador para esa operación. El script intenta volver al commit anterior si falla el arranque.

Las URL se guardan en `/etc/campus.env` en cada frontend. Si reemplazas una API y cambia su URL, actualiza los valores con las nuevas salidas antes de reiniciar el frontend. User Data se ejecuta en el primer arranque. En búsqueda, Compose actualiza los contenedores y conserva el volumen de índices en la misma EC2.

### 6. Recuperar la búsqueda

**¿Hace falta `reindex`?** Solo para recuperar datos de búsqueda. En el uso normal, cada cambio de curso u horario genera un evento que actualiza Elasticsearch. La demo local también reconstruye el índice al arrancar.

Si una EC2 pierde el disco del buscador, los cursos siguen en DynamoDB. Los [streams conservan los eventos hasta 24 horas](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Streams.html), así que esperar nuevos eventos puede dejar cursos antiguos fuera de la búsqueda. Una vez recuperado FastAPI, ejecuta `./deploy.sh reindex` desde la terminal del operador.

El [script de recuperación](../scripts/reindex.py) prepara el índice de cada institución y envía las claves de los cursos actuales al [consumidor](../services/streams/handlers/eventos.js). El consumidor vuelve a leer los horarios. Esta operación no modifica las tablas, no restaura las compras en S3 y no elimina documentos huérfanos de un índice existente.

### 7. Diagnóstico y retirada

- **Acceso denegado**. Identifica la acción indicada por AWS. Revisa la política de la sesión, el rol y las restricciones de tu cuenta. La consola aplica las mismas restricciones.
- **Destino no saludable**. Consulta `/var/log/cloud-init-output.log`, el estado de Docker y los listeners. En la EC2 de búsqueda, revisa la memoria con `docker stats --no-stream` y los registros desde `/opt/campus` con `docker compose -f search/docker-compose.yml -f search/compose.ec2.yml logs --tail 50`.
- **Índice sin datos**. Revisa primero la creación de la organización, la conectividad interna y los registros de los Streams.

**Borrado irreversible.** Detén las pruebas y espera a que se procesen las compras pendientes. Ejecuta `./deploy.sh destroy` y confirma con `cuenta/región/entorno`. Se eliminan las siete pilas, incluido el balanceador, las EC2, sus discos, las seis tablas y el bucket de compras. También se borran las cuentas y los datos creados manualmente. La política de eliminación se aplica igualmente al borrar las pilas desde la consola.

El operador necesita permisos para consultar las pilas, comprobar el versionado del bucket, listar sus objetos y borrarlos. El script vacía únicamente el bucket de compras de la pila verificada. Si detecta versiones, se detiene para proteger el historial. Si la retirada falla, revisa los eventos de CloudFormation antes de repetirla. Comprueba si quedan registros, artefactos de Serverless u otros recursos facturables fuera de las pilas.

**Nueva prueba desde cero.** Tras la retirada completa, con la misma configuración y los requisitos ya preparados, ejecuta lo siguiente en Git Bash.

```bash
./deploy.sh all
./deploy.sh seed
./deploy.sh admin udemy
```

El último paso es opcional si solo necesitas el registro de estudiantes. Si usas un dominio propio, actualiza su DNS con el nuevo balanceador. Las tablas y los buckets que quedaron sueltos de despliegues anteriores con política `Retain` requieren revisión manual si sus nombres ya existen.

La configuración se valida localmente con pruebas de contratos, compilación y esquemas de CloudFormation. La confirmación del despliegue completo requiere una sesión de AWS y una prueba real en la cuenta de destino.
