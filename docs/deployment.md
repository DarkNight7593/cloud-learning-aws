# Despliegue en AWS

El despliegue crea recursos facturables. Comprueba antes la cuenta, región, presupuesto, cuotas y permisos. El modo Academy usa recursos preexistentes del laboratorio. Cada curso puede aplicar restricciones distintas.

## 1. Requisitos

- Bash, Git, AWS CLI v2, Node.js 22 y Serverless Framework v4 autenticado. En Windows usa Git Bash o WSL con todas las herramientas en la misma terminal. La instalación de la CLI y su inicio de sesión son independientes del perfil de AWS.
- Python 3.11 o superior con las [dependencias de ingesta](../ingestion/requirements.txt) para `admin`, `seed` y `reindex`.
- Una copia limpia de `main` ya publicada en un repositorio público de GitHub. La URL HTTPS debe ser la de `origin` o estar definida en `REPOSITORY_URL`. Las EC2 descargan el SHA exacto del despliegue.
- Permisos para CloudFormation, Lambda, API Gateway REST, EC2, VPC, S3, DynamoDB, CloudWatch Logs, lectura del parámetro SSM de Ubuntu y uso de los roles correspondientes. En Standard se necesita crear roles y perfiles. En Academy comprueba `LabRole` y `LabInstanceProfile`, permisos de delegación, cuotas y tipos de instancias.
- Para HTTPS, un certificado de ACM en la región elegida y control del dominio. Configura el registro DNS hacia el nombre del balanceador mostrado por `status`.

Consulta las referencias sobre [recursos de Serverless](https://www.serverless.com/framework/docs/providers/aws/guide/resources), [roles de ejecución](https://www.serverless.com/framework/docs/providers/aws/guide/iam) y [arranque de EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/user-data.html).

## 2. Configurar una sesión

```bash
cp .env.example .env
```

Edita el archivo como texto plano, sin comillas ni espacios alrededor de `=`. Se excluye de Git. No pegues claves ni tokens en el repositorio.

| Entorno | AWS_MODE | AWS_PROFILE |
|---|---|---|
| PC con Learner Lab | academy | academy |
| Terminal autenticada del laboratorio | academy | Omitir la línea |
| PC con cuenta propia | standard | Nombre del perfil local |
| CloudShell de cuenta propia | standard | Omitir la línea |

El perfil temporal de Academy debe incluir las tres credenciales de la sesión en el [archivo de perfiles de AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html). Renuévalas al caducar. No mezcles variables de credenciales de otra cuenta con el perfil elegido.

El archivo de ejemplo usa `us-east-1`, el entorno `dev`, dos `t3.micro` para la web y una `t3.medium` para búsqueda. Se admite una o dos instancias web. El ALB sigue necesitando dos zonas.

Elige una modalidad de acceso antes de publicar la web.

- **HTTPS**. Define `CERTIFICATE_ARN` y `PUBLIC_DOMAIN`. El listener HTTP redirige a HTTPS.
- **Práctica temporal**. Solo si aceptas que HTTP transmite los datos sin cifrar, usa `ALLOW_HTTP_DEMO=true` con identidades y contraseñas ficticias. El valor predeterminado bloquea el alta de infraestructura sin certificado.

## 3. Revisar y desplegar

```bash
./deploy.sh plan
./deploy.sh check
./deploy.sh all
./deploy.sh status
```

`plan` resume la topología sin llamar a AWS. No calcula gastos ni el conjunto de cambios de CloudFormation. `check` verifica identidad y herramientas, y consulta los roles del laboratorio cuando corresponde. No garantiza permisos de creación.

El [coordinador](../deploy.sh) prepara la pila de red y búsqueda, despliega las API, conecta los consumidores y lee las URL de API Gateway. Una segunda actualización de infraestructura habilita el frontend y el balanceador. El despliegue espera las comprobaciones de salud de las instancias web. El primer arranque puede demorar varios minutos. Si falla una fase, revisa los eventos de la pila antes de volver a ejecutarla.

## 4. Preparar la primera organización

En una terminal con el entorno de Python activo, instala las dependencias de proyecto antes de ejecutar los comandos de datos.

```bash
python3 -m pip install -r ingestion/requirements.txt
./deploy.sh admin udemy
./deploy.sh seed udemy
```

El operador escribe el DNI ficticio, el nombre y la contraseña en la terminal. El script invoca la función de alta de organización, espera al índice y registra al administrador en DynamoDB. Abre la web, elige la institución y accede con el perfil Administrador. Crea un instructor desde Usuarios. Los estudiantes pueden registrarse desde el acceso.

`seed udemy` carga un catálogo. `seed` sin argumentos prepara los tres. En AWS las cuentas generadas para poblar el catálogo tienen contraseñas aleatorias no publicadas. Usa las cuentas que hayas registrado para acceder. Las instituciones predeterminadas son `udemy`, `cursarplus` y `edutec`. Cada una ocupa un contenedor de búsqueda. El límite inicial de tres protege la memoria de la EC2.

Comprueba el recorrido completo creando un curso y un horario, buscando el título, reservando y confirmando una matrícula. Verifica los registros de los consumidores en CloudWatch y el JSON en el bucket de compras.

## 5. Cambios posteriores

| Comando | Alcance |
|---|---|
| `./deploy.sh infra` | Prepara la infraestructura. En el primer despliegue la web espera las URL de las API. |
| `./deploy.sh api` | Las cinco API |
| `./deploy.sh api users` | Solo usuarios. También admite organizations, courses, schedules y purchases. |
| `./deploy.sh streams` | Los tres consumidores |
| `./deploy.sh reindex` | Prepara los índices y vuelve a procesar las claves de cursos de DynamoDB |
| `./deploy.sh status` | Salidas de infraestructura y salud de los destinos web |

Publicar un commit en GitHub ejecuta validaciones. Las máquinas existentes conservan su versión hasta que el operador la actualiza.

Desde una terminal autorizada de la EC2, por ejemplo Session Manager si está disponible, ejecuta el script instalado durante el primer arranque.

```bash
cd /opt/campus
sudo /usr/local/bin/update.sh
```

Puede pasarse el SHA de un commit de `main` para fijar la versión. El script también queda enlazado en `/home/ubuntu/update.sh`. Actualiza una máquina a la vez. Para reducir interrupciones, retírala temporalmente del grupo de destino, espera el drenaje, actualízala y vuelve a registrarla. Comprueba que aparezca saludable antes de pasar a la otra. Se necesitan permisos del balanceador para esa operación. El script intenta volver al commit anterior si falla el arranque.

Las URL se guardan en `/etc/campus.env` en cada frontend. Si reemplazas una API y cambia su URL, actualiza los valores con las nuevas salidas antes de reiniciar el frontend. User Data se ejecuta en el primer arranque. En búsqueda el mismo comando reinicia FastAPI y conserva los volúmenes de Elasticsearch del host.

## 6. Diagnóstico y retirada

- **Acceso denegado**. Identifica la acción indicada por AWS. Revisa la política de la sesión, el rol y los límites del laboratorio. La consola aplica las mismas restricciones.
- **Destino no saludable**. Consulta `/var/log/cloud-init-output.log`, el estado de Docker y los listeners. En búsqueda revisa `journalctl -u campus-search` y la memoria de la EC2.
- **Índice sin datos**. Revisa primero la creación de la organización, la conectividad interna y los registros de los Streams. Tras recuperar el host usa `./deploy.sh reindex`.

`./deploy.sh destroy` pide la cuenta y el entorno antes de retirar las pilas etiquetadas por el proyecto. Se eliminan instancias y discos. Las tablas y el bucket de compras tienen política de retención. Pueden seguir generando gastos e impedir un nuevo despliegue con los mismos nombres. Haz una copia antes de migrar o eliminar datos y revisa también los artefactos de Serverless, registros y recursos que hayan quedado fuera de las pilas.

La configuración se valida localmente con pruebas de contratos, compilación y esquemas de CloudFormation. La confirmación del despliegue completo requiere una sesión de AWS y una prueba real en la cuenta de destino.
