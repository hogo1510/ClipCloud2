FROM php:8.3-apache
# Foto's en kleine bestanden: max. 10 MB per bestand (gelijk aan de backend)
RUN printf 'upload_max_filesize = 10M\npost_max_size = 12M\nmemory_limit = 128M\n' \
      > /usr/local/etc/php/conf.d/clipcloud.ini
# BASE_PATH leeg = ClipCloud op / ; bijv. "/clipcloud" = achter het Invictus-portaal
ARG BASE_PATH=
COPY src/main/java/org/ClipCloud/frontend/ /var/www/html${BASE_PATH}/
ENV BACKEND_URL=http://backend:8000
EXPOSE 80
