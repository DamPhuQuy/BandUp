FROM eclipse-temurin:25-jdk AS backend-build
WORKDIR /app/backend
COPY config/defaults.env /app/config/defaults.env
COPY backend ./
RUN --mount=type=cache,target=/root/.gradle ./gradlew --no-daemon bootJar

FROM eclipse-temurin:25-jre-alpine AS runtime
ARG APP_UID=10001
ARG APP_GID=10001
WORKDIR /app
RUN apk add --no-cache su-exec \
    && addgroup -S -g "$APP_GID" studywell \
    && adduser -S -D -H -u "$APP_UID" -G studywell studywell
COPY --chmod=0755 backend/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
COPY --from=backend-build /app/backend/build/libs/app.jar /app/app.jar
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["java", "-jar", "/app/app.jar"]
