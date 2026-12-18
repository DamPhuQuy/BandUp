FROM node:26-alpine AS frontend-dev
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY frontend ./frontend
COPY vite.config.ts ./
CMD ["npm", "run", "dev:frontend"]

FROM frontend-dev AS frontend-build
RUN npm run build:frontend

FROM nginx:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=frontend-build /app/frontend/dist /usr/share/nginx/html
