FROM php:8.3-apache
# BASE_PATH leeg = ClipCloud op / ; bijv. "/clipcloud" = achter het Invictus-portaal
ARG BASE_PATH=
COPY src/main/java/org/ClipCloud/frontend/ /var/www/html${BASE_PATH}/
ENV BACKEND_URL=http://backend:8000
EXPOSE 80
