from fastapi import FastAPI
from requests import RequestException

from .routes import router

app = FastAPI(title="Cloud Learning · Búsqueda", docs_url=None, redoc_url=None)
app.include_router(router)


@app.exception_handler(RequestException)
async def unavailable(request, error):
    from fastapi.responses import JSONResponse
    return JSONResponse({"error": "Índice no disponible."}, status_code=503)


@app.get("/health")
def health():
    return {"ok": True}
