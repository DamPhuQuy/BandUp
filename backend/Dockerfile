FROM eclipse-temurin:25-jdk AS backend-build
WORKDIR /app/backend
COPY backend ./
RUN --mount=type=cache,target=/root/.gradle \
    JAVA_TOOL_OPTIONS="-XX:ActiveProcessorCount=2" ./gradlew --no-daemon --max-workers=2 bootJar

FROM eclipse-temurin:25-jre-alpine AS base
ARG APP_UID=10001
ARG APP_GID=10001
WORKDIR /app
RUN apk add --no-cache su-exec \
    && addgroup -S -g "$APP_GID" studywell \
    && adduser -S -D -H -u "$APP_UID" -G studywell studywell
COPY --chmod=0755 backend/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

FROM base AS dev
COPY --from=backend-build /app/backend/build/libs/app.jar /app/app.jar
CMD ["java", "-XX:+UseCompactObjectHeaders", "-jar", "app.jar"]

FROM base AS runtime
RUN --network=none --mount=from=backend-build,source=/app/backend/build/libs,target=/jars \
    java -XX:ActiveProcessorCount=2 -Djarmode=tools -jar /jars/app.jar extract --destination /app
# Train offline with the same object layout and collector as the runtime.
RUN --network=none DB_PASSWORD=unused JWT_SECRET=offline-training-only-placeholder \
    java -Xmx512m -XX:ActiveProcessorCount=2 -XX:+UseG1GC -XX:+UseCompactObjectHeaders \
        -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh \
        -Dspring.liquibase.enabled=false -Dspring.jpa.hibernate.ddl-auto=none \
        -Dspring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false \
        -Dspring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect \
        -jar app.jar && test -s app.aot
CMD ["java", "-XX:+UseG1GC", "-XX:+UseCompactObjectHeaders", "-XX:AOTCache=app.aot", "-jar", "app.jar"]
