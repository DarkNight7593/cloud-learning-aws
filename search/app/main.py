from fastapi import FastAPI
from fastapi.responses import JSONResponse
from requests import RequestException

from .routes import router

app = FastAPI(title="Cloud Learning · Búsqueda", docs_url=None, redoc_url=None)
app.include_router(router)


# Responde con HTTP 503 cuando falla la conexión con Elasticsearch.
@app.exception_handler(RequestException)
async def unavailable(request, error):
    return JSONResponse({"error": "Índice no disponible."}, status_code=503)


# Confirma que FastAPI responde a las comprobaciones de salud.
@app.get("/health")
def health():
    return {"ok": True}
