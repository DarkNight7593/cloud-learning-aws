FROM python:3.12-slim
WORKDIR /search
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app app
COPY mappings mappings
# En local el servicio utiliza el nodo compartido sin acceso al socket de Docker.
USER 1000:1000
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8080","--no-access-log"]
