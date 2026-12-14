# Arquitectura de Cloud Learning

El caso de uso es la matrícula de un estudiante en una institución que comparte la plataforma con otras. Cada operación parte de una sesión asociada a una sola organización.

## Recorrido de una matrícula

1. El balanceador elige una EC2 saludable. Nginx sirve React y envía las solicitudes bajo `/api` a la API REST correspondiente. El navegador mantiene una cookie del campus.
2. La Lambda de cursos comprueba la sesión. Si hay texto de búsqueda, pide a FastAPI los identificadores del índice de esa institución. Recupera la oferta y los horarios de DynamoDB.
3. Compras obtiene el curso, el precio y el turno del servidor. Una reserva incrementa el contador del horario. Al confirmar la matrícula, la transacción sustituye la reserva por la inscripción.
4. DynamoDB Streams entrega los cambios al consumidor de compras. Este actualiza el objeto JSON en S3. Solo las inscripciones confirmadas aparecen en la lista del instructor.
5. Los otros dos consumidores reconstruyen el documento de búsqueda al cambiar un curso o un turno. La vista de búsqueda puede tardar unos segundos en reflejar cambios.

## Distribución de recursos

| Componente | Diseño y razón |
|---|---|
| [Red](../infrastructure/network.yml) | Dos zonas de disponibilidad, dos subredes públicas y dos privadas. Las funciones que hablan con FastAPI usan interfaces privadas y un endpoint de DynamoDB. |
| [Seguridad](../infrastructure/security.yml) | El balanceador acepta tráfico web. Las EC2 web aceptan conexiones del balanceador. Solo el grupo de las Lambdas autorizadas alcanza FastAPI por 8080. |
| [Cómputo](../infrastructure/compute.yml) | Ubuntu arranca desde una imagen pública de Canonical. User Data descarga un commit del repositorio. Las máquinas usan salida IPv4 mediante Internet Gateway, sin NAT Gateway dedicado. |
| [Balanceador](../infrastructure/load-balancer.yml) | La ruta `/health` mide la disponibilidad de Nginx. La salud de la aplicación se verifica también con login y búsqueda. |
| [Permisos](../infrastructure/iam.yml) | CloudFormation crea un perfil de EC2 para Systems Manager. Cada servicio define los permisos de sus Lambda en su propio `iam.yml`. |
| [Búsqueda](../search/app/elasticsearch.py) | FastAPI consulta un índice por institución en un único nodo de Elasticsearch, tanto en local como en EC2. |

[Docker Compose](../search/docker-compose.yml) limita Elasticsearch a 1 GiB y FastAPI a 256 MiB. Las instituciones comparten la memoria y la capacidad de cómputo del nodo. En [EC2](../search/compose.ec2.yml) se publica solo el puerto 8080 de FastAPI. Elasticsearch queda en la red interna de Docker y FastAPI se ejecuta sin acceso al socket de Docker.

## Decisiones y límites

- Cada servicio conserva su API y su ciclo de publicación. Un único script prepara los archivos compartidos necesarios y despliega en orden. Las APIs intercambian información mediante las tablas y las referencias a los streams.
- La [pasarela local](../local/gateway.mjs) monta los controladores con eventos compatibles con el proxy REST. No emula las políticas IAM, la red de AWS ni todas las garantías de reintento del servicio gestionado.
- La configuración está pensada para pruebas de bajo volumen. El catálogo consulta por institución y agrupa los horarios en lotes de ocho cursos. La búsqueda limita la respuesta a 500 coincidencias. Para crecer habría que paginar la respuesta HTTP y medir las lecturas del catálogo y la memoria de los índices.
- El balanceador apunta inicialmente a una EC2 web. Con `FRONTEND_INSTANCES=2` añade otra en la segunda zona para dar redundancia al frontend. La búsqueda utiliza una única EC2. El volumen de índices se conserva al actualizar los contenedores. Si se reemplaza el disco, hay que reconstruir los índices desde DynamoDB.
- La entrega de eventos puede repetirse. Cada consumidor devuelve el primer número de secuencia fallido para que se reintente el lote desde ese punto. Si el índice se pierde, consulta la [recuperación de la búsqueda](deployment.md#6-recuperar-la-búsqueda).

## Código por componente

[Organizaciones](../services/organizations/handlers/main.py) · [Usuarios](../services/users/handlers/main.py) · [Cursos](../services/courses/handlers/main.js) · [Horarios](../services/schedules/handlers/main.js) · [Inscripciones](../services/purchases/handlers/main.js) · [Streams](../services/streams/handlers) · [React](../frontend/src) · [Ingesta](../ingestion/main.py)
