FROM node:22-alpine AS build
WORKDIR /web
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ARG VITE_TARGET=aws
ENV VITE_TARGET=$VITE_TARGET
RUN npm run lint && npm run build

# La imagen de ejecución solo incluye Nginx y el sitio compilado.
FROM nginx:1.28-alpine
COPY --from=build /web/dist /usr/share/nginx/html
COPY nginx/default.conf.template /etc/nginx/templates/
HEALTHCHECK --interval=10s --timeout=3s --retries=6 CMD wget -q -O - http://127.0.0.1/health || exit 1
