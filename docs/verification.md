# Verificación local

La revisión de los servicios de la versión `30a9350` usó un clon local limpio y volúmenes independientes. El recorrido de escritura del navegador está en `7bcf68f`. Las credenciales de los ensayos pertenecen a datos ficticios en contenedores locales.

| Control | Ejecución y resultado |
|---|---|
| Arranque | `docker compose up -d --build --wait` terminó con código 0. Se iniciaron siete contenedores. |
| Carga inicial | DynamoDB Local contenía 3 organizaciones, 36 cuentas, 90 cursos, 270 horarios y 30 compras entre reservas e inscripciones. |
| Interfaz | ESLint, TypeScript y Vite pasaron durante la construcción. Chrome recorrió los tres perfiles y la vista de estudiante a 390 px. |
| Navegación completa | `TEST_WRITES=yes node tests/integration/browser.cjs` terminó con código 0. Se creó un curso y su horario, se confirmó la matrícula, se recargó la página y se comprobó el listado docente. |
| Contratos | `python tests/contracts/check.py --lint` terminó con código 0. Se cotejaron 32 funciones, 24 operaciones REST, 6 tablas y los 3 enlaces de Streams. Se validaron los bloques de CloudFormation con valores de prueba. |
| Servicios | `bash deploy.sh test` terminó con código 0. Cuatro pruebas unitarias, validación de paquetes y flujo entre perfiles, aislamiento, reservas duplicadas, cancelación, búsqueda, S3 y logout. El fallo de lote simulado comprueba el punto de reintento. |
| Sesión | Se introdujo temporalmente una sesión ficticia caducada en DynamoDB Local. La validación devolvió 401 y se retiró el registro. |
| Persistencia | Tras detener y volver a crear los contenedores sin borrar volúmenes quedaron 92 cursos, 272 turnos y 32 compras, incluidos los dos recorridos de escritura. |
| Variante AWS | Se compiló la imagen del frontend con destino AWS. `nginx -t` pasó con cinco direcciones de prueba y la red deshabilitada. |

## Límites

La comprobación de CloudFormation cubre los recursos declarados por el proyecto con sustituciones locales. Serverless Framework v4 debe generar y validar los recursos adicionales de API Gateway, permisos y funciones en la cuenta de destino. No se inició sesión en Serverless ni en AWS. Tampoco se ejecutó GitHub Actions en un repositorio remoto.

Antes de considerar validado el despliegue, verifica la creación de las pilas, las cuotas de EC2, las políticas IAM, los endpoints, el certificado y la red. Confirma además la creación de índices por institución, las actualizaciones de ambas instancias, la recuperación y el coste observado. Sigue la [guía de operación](deployment.md).
