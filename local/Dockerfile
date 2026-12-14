FROM amazon/dynamodb-local:2.6.1 AS database
USER root
RUN mkdir -p /home/dynamodblocal/data && chown 1000:1000 /home/dynamodblocal/data
USER 1000:1000

# El adaptador de identidad comparte los controladores Python de AWS.
FROM python:3.12-slim AS identity
WORKDIR /app
COPY local/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY services services
COPY ingestion ingestion
COPY local/identity.py .
ENV PYTHONPATH=/app/services
USER 1000:1000
CMD ["python","identity.py"]

FROM node:22-alpine AS api
WORKDIR /app/services
COPY services/package*.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY services .
WORKDIR /app
RUN ln -s /app/services/node_modules node_modules
COPY local/*.mjs local/
COPY tests/unit tests/unit
USER node
CMD ["node","local/gateway.mjs"]
