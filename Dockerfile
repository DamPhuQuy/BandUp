FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY backend ./backend
COPY frontend ./frontend
COPY vite.config.ts tsconfig.json ./
RUN npm run build
RUN npm prune --omit=dev

FROM node:26-alpine AS runtime
ENV NODE_ENV=production \
    LP_HOST=0.0.0.0 \
    LP_PORT=8000 \
    LP_DATA_DIR=/data
WORKDIR /app
RUN apk add --no-cache su-exec \
    && addgroup -S -g 10001 studywell \
    && adduser -S -D -H -u 10001 -G studywell studywell \
    && mkdir -p /data \
    && chown studywell:studywell /data
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh
COPY --from=build --chown=studywell:studywell /app/package.json ./package.json
COPY --from=build --chown=studywell:studywell /app/node_modules ./node_modules
COPY --from=build --chown=studywell:studywell /app/backend/dist ./backend/dist
COPY --from=build --chown=studywell:studywell /app/backend/migrations ./backend/migrations
COPY --from=build --chown=studywell:studywell /app/frontend/dist ./frontend/dist
USER root
VOLUME ["/data"]
EXPOSE 8000
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "backend/dist/index.js"]
