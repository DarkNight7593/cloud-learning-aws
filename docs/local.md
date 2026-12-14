# Demo local

Desde la raíz del proyecto, con Docker y Compose v2 en ejecución, inicia el campus con un solo comando.

```bash
docker compose up -d --build --wait
```

Abre [localhost:4173](http://localhost:4173). No necesitas `.env` ni una cuenta de AWS. La primera carga prepara 90 cursos en tres instituciones. Usa datos ficticios. Las inscripciones son simuladas.

## Prueba una matrícula

1. Elige **Udemy** y entra como **Administrador**. En **Gestionar usuarios**, registra un instructor y guarda sus datos de acceso.
2. Cierra sesión. Usa la cuenta que acabas de crear con el perfil **Instructor**. Publica un curso y añade un horario.
3. Cierra sesión y usa el acceso rápido **Estudiante** de Udemy. Busca el título, reserva un turno y confirma la inscripción en **Carrito**.
4. Vuelve a la cuenta del instructor. En **Estudiantes** debe aparecer la inscripción.

También puedes explorar cada pantalla con los tres accesos de prueba. El acceso rápido de instructor corresponde a una cuenta distinta de la que acabas de crear.

## Detener la demo

```bash
docker compose down
```

Los datos del campus se conservan en volúmenes locales. Al volver a iniciar, el sistema reconstruye el índice de búsqueda y las exportaciones de compras.

Para revisar cómo se prueban los servicios, consulta el [flujo de integración](../tests/integration/flow.mjs) y las [pruebas del navegador](../tests/integration/browser.cjs).
