FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY runtime-config.template.js /etc/nginx/templates/runtime-config.js.template
COPY --from=build /app/dist /usr/share/nginx/html

ENV NGINX_ENVSUBST_FILTER=API_BASE_URL \
    NGINX_ENVSUBST_OUTPUT_DIR=/usr/share/nginx/html

EXPOSE 8080
