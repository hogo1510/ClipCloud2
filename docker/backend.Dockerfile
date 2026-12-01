# --- build ---
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -q dependency:go-offline
COPY src ./src
RUN mvn -q package -DskipTests && mvn -q dependency:copy-dependencies -DoutputDirectory=target/lib

# --- runtime ---
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/target/ClipCloud-*.jar /app/clipcloud.jar
COPY --from=build /build/target/lib /app/lib
# De app schrijft berichten naar dit relatieve pad (t.o.v. WORKDIR)
RUN mkdir -p /app/src/main/java/org/ClipCloud/berichten
VOLUME ["/app/src/main/java/org/ClipCloud/berichten"]
EXPOSE 8000
CMD ["java", "-cp", "/app/clipcloud.jar:/app/lib/*", "org.ClipCloud.server.HttpServer"]
