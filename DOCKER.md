# ClipCloud in Docker

## Opbouw

ClipCloud bestaat uit twee delen, elk in een eigen container:

| Onderdeel | Wat | Container | Poort |
|-----------|-----|-----------|-------|
| Backend   | Java `org.ClipCloud.server.HttpServer` (gson); slaat de laatste 10 berichten op als `0.json` t/m `9.json` in `src/main/java/org/ClipCloud/berichten/` (of `DATA_DIR`) | `clipcloud-backend` | 8000 (alleen intern) |
| Frontend  | PHP (`index.php`, `api.php`, `auth.php`) op Apache; praat met de backend en regelt het koppelen van apparaten | `clipcloud-frontend` | 80 |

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

- **Zet `CLIPCLOUD_PIN` en `CLIPCLOUD_SECRET` op de frontend-container**, bijvoorbeeld in `docker-compose.yml`:
  ```yaml
  frontend:
    environment:
      CLIPCLOUD_PIN: "kies-een-pincode"
      CLIPCLOUD_SECRET: "lange-willekeurige-tekst"   # bv. uitvoer van: openssl rand -hex 32
  ```
  Zonder pincode kun je geen eerste apparaat koppelen. Zonder secret worden alle apparaten ontkoppeld zodra de container opnieuw wordt aangemaakt.
- **De backend zelf heeft geen koppeling.** Laat poort 8000 dus intern (zoals nu): alleen de frontend mag hem bereiken.

- **Maximaal 10 berichten**: elk bericht is een eigen bestand (`0.json` t/m `9.json`); het elfde overschrijft het oudste.
- **Foto's/bestanden**: max. 10 MB, als `N.bin` naast `N.json`. De PHP-limiet staat in `docker/frontend.Dockerfile` (`upload_max_filesize`). Alleen gewone afbeeldingen worden in de pagina getoond; al het andere (ook SVG en HTML) wordt altijd als download uitgeleverd, met `nosniff` en een `sandbox`-CSP.
- **Oude bestanden** (`0000.json`, `0001.json`, … uit de vorige versie) worden genegeerd en kun je uit het volume verwijderen.
- **Bestanden in de datamap zijn eigendom van root**, omdat de container als root draait.
- **Na een codewijziging opnieuw bouwen** met `docker compose up -d --build` in `~/services/infra/clipcloud`.
