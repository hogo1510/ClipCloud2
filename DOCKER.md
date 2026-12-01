# ClipCloud in Docker

## Opbouw

ClipCloud bestaat uit twee delen, elk in een eigen container:

| Onderdeel | Wat | Container | Poort |
|-----------|-----|-----------|-------|
| Backend   | Java `org.ClipCloud.server.HttpServer` (gson); slaat berichten op als `0000.json`, `0001.json`, … in `src/main/java/org/ClipCloud/berichten/` | `clipcloud-backend` | 8000 (alleen intern) |
| Frontend  | PHP (`index.php`, `succes.php`) op Apache; praat met de backend | `clipcloud-frontend` | 80 |

## Bestanden

- `docker/backend.Dockerfile`: multi-stage build. Maven bouwt de jar en kopieert de dependencies, daarna draait de app op `eclipse-temurin:21-jre`. De WORKDIR is `/app`, en de berichtenmap `/app/src/main/java/org/ClipCloud/berichten` is een volume.
- `docker/frontend.Dockerfile`: `php:8.3-apache` met de inhoud van `src/main/java/org/ClipCloud/frontend/`.
- `.dockerignore`: sluit `target/`, `.idea/`, `.git/` en opgeslagen berichten uit van de build.

## Codewijziging

`index.php` en `succes.php` hadden `http://localhost:8000` vast in de code staan. In containers werkt dat niet, omdat de backend dan een andere host is. Het adres komt nu uit de env var `BACKEND_URL`:

```php
getenv('BACKEND_URL') ?: 'http://localhost:8000'
```

Zonder die env var werkt alles lokaal zoals voorheen. In Docker staat hij op `http://backend:8000`.

## Deployment

Het compose-bestand staat in `~/services/infra/clipcloud/docker-compose.yml` (zie de README daar). Het bouwt vanuit deze repo. Een Tailscale-sidecar maakt de frontend bereikbaar als **http://clipcloud** in het tailnet:

```bash
cd ~/services/infra/clipcloud
docker compose up -d --build   # (her)bouwen en starten na codewijzigingen
docker compose logs -f backend
```

## Dingen die je moet weten

- **Stacktrace na elke POST**: `PostHandler` probeert het bestand `test` te lezen (`getData("test")`), dat niet bestaat. Dat geeft een `FileNotFoundException` in de logs. Opslaan werkt wel. Deze fout zat al in de code en komt niet door Docker.
- **Elke post maakt een nieuw JSON-bestand aan** (`0000.json`, `0001.json`, …). Na `9999.json` kan er niets meer worden opgeslagen.
- **Bestanden in de datamap zijn eigendom van root**, omdat de container als root draait.
- **Na een codewijziging opnieuw bouwen** met `docker compose up -d --build` in `~/services/infra/clipcloud`.
