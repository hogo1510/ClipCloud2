FROM php:8.3-apache
COPY src/main/java/org/ClipCloud/frontend/ /var/www/html/
ENV BACKEND_URL=http://backend:8000
EXPOSE 80
