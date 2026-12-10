# 📋 ClipCloud

**ClipCloud is een kleine web-app om stukjes tekst, linkjes, codes en dergelijke zonder gedoe van je telefoon naar je pc te krijgen.**

Iedereen heeft het wel eens gehad: je hebt een stuk tekst of een link op je telefoon, maar je hebt hem nodig op je laptop. Dus ga je, heel irritant, jezelf mailen, een WhatsApp naar jezelf sturen of het overtypen. ClipCloud lost dat op: plak het op je telefoon, open ClipCloud op je pc en kopieer het daar met één klik.

## Hoe werkt het?

1. Open ClipCloud op je telefoon, tik op **Plakken uit klembord** (of plak zelf) en kies **Plaats bericht**.
2. Op je pc verschijnt het bericht vanzelf bovenaan, zonder te verversen. Klik op **Kopieer** of druk op **C**.
3. Daaronder staat de **geschiedenis** met je vorige berichten.

**Foto's en kleine bestanden** (tot 10 MB): kies **Foto of bestand**, plak een afbeelding met Ctrl/Cmd+V in het tekstvak, of sleep een bestand erop. Foto's (jpg, png, gif, webp, avif) krijgen een voorbeeld met **Kopieer foto**, **Download** en (op de telefoon) **Delen**, bijvoorbeeld om de foto in je fotobibliotheek te bewaren. Andere bestanden kun je downloaden.

ClipCloud bewaart altijd de **laatste 10 berichten**. De teller ("4 van 10") laat zien hoe vol het is. Als het vol is, wordt het oudste bericht vervaagd getoond: dat verdwijnt bij je volgende bericht.

ClipCloud herkent wat je stuurt: **links** zijn klikbaar, **codes** (zoals `482913` of `4K7-ZQ2`) staan groot in een monospace-letter, zodat je een 0 en een O niet verwart, en gewone **tekst** blijft gewone tekst.

Op een telefoon staat het invoerveld bovenaan. Op een pc is het laatste bericht het grootst, met het invoerveld ernaast. Donkere modus volgt je systeeminstelling.

## Privacy: apparaten koppelen

Mensen plakken hier codes, adressen en soms wachtwoorden, dus niet iedereen met de URL mag meelezen. Je hebt geen account nodig, maar wel een **gekoppeld apparaat**:

- **Eerste apparaat:** vul de pincode in die je op de server hebt ingesteld (`CLIPCLOUD_PIN`).
- **Volgende apparaten:** kies op een gekoppeld apparaat **Apparaat koppelen** en scan de QR-code, of vul de 6-cijferige code in. Die code is 2 minuten geldig.
- Een gekoppeld apparaat blijft een jaar gekoppeld (cookie). Je kunt een apparaat ontkoppelen in hetzelfde venster.
- **Alle apparaten ontkoppelen:** verander `CLIPCLOUD_SECRET`.
- Na 5 foute codes moet je een minuut wachten.

QR-codes worden in je browser gemaakt; er gaat niets naar een externe dienst.

## Techniek

| Onderdeel | Wat |
|-----------|-----|
| Backend   | Java (`com.sun.net.httpserver` + Gson) op poort 8000 |
| Frontend  | PHP (`index.php`, `api.php`, `auth.php`) met HTML/CSS/JS (`style.css`, `app.js`) |
| Opslag    | Losse JSON-bestanden `0.json` t/m `9.json` |

### Opslag

Elk bericht is een eigen JSON-bestand:

```json
{"id": 12, "content": "https://example.com", "timestamp": 1796120710}
```

Een bestand (foto) heeft `"type": "file"` plus `name`, `mime` en `size`; de inhoud staat ernaast in `id % 10`.bin (bijv. `3.bin` bij `3.json`). Komt er later een tekstbericht in dat vakje, dan wordt het oude `.bin` verwijderd. Zo staan er nooit meer dan 10 bestanden van maximaal 10 MB.

Elk bericht krijgt een oplopend `id` en wordt opgeslagen in `id % 10`. Bericht 10 overschrijft dus `0.json`, bericht 11 overschrijft `1.json`, enzovoort. Bestanden worden eerst naar een `.tmp`-bestand geschreven en daarna hernoemd, zodat een bericht nooit half wordt opgeslagen.

De map is standaard `src/main/java/org/ClipCloud/berichten/`. Met de env var `DATA_DIR` kies je een andere map.

### API

Java-backend (alleen intern bereikbaar, zonder koppeling):

| Methode | Pad     | Wat |
|---------|---------|-----|
| `POST`  | `/post` | Body (platte tekst) wordt opgeslagen als nieuw bericht |
| `GET`   | `/get`  | JSON-array met de laatste 10 berichten, nieuwste eerst |
| `POST`  | `/upload?name=…&mime=…` | Body (ruwe bytes, max. 10 MB) wordt opgeslagen als bestand-bericht |
| `GET`   | `/file?id=N` | Ruwe bytes van bestand-bericht `N`; 404 als het er niet (meer) is |

PHP-API voor de pagina (alleen voor gekoppelde apparaten):

| Methode | Pad                          | Wat |
|---------|------------------------------|-----|
| `GET`   | `api.php?action=list`        | Laatste berichten (de pagina vraagt dit elke 3 seconden op) |
| `POST`  | `api.php?action=send`        | Nieuw bericht (`message`) |
| `POST`  | `api.php?action=upload`      | Nieuw bestand (`file`, multipart); het type wordt op de server bepaald |
| `GET`   | `api.php?action=file&id=N`   | Bestand ophalen (`&download=1` = altijd downloaden) |
| `GET`   | `api.php?action=pair-code`   | Huidige koppelcode + link voor de QR-code |
| `POST`  | `api.php?action=unpair`      | Dit apparaat ontkoppelen |

### Instellingen (frontend)

| Env var            | Wat |
|--------------------|-----|
| `CLIPCLOUD_PIN`    | Pincode om het eerste apparaat te koppelen. **Verplicht**; zonder pincode kun je niet beginnen. |
| `CLIPCLOUD_SECRET` | Lange willekeurige tekst (min. 16 tekens) om koppelingen te ondertekenen. Aanbevolen: zonder deze var maakt ClipCloud zelf een sleutel in de tijdelijke map, en na het opnieuw aanmaken van de container moet je dan alles opnieuw koppelen. |
| `BACKEND_URL`      | Adres van de Java-backend (standaard `http://localhost:8000`). |

## Lokaal draaien

```bash
# Backend
mvn package
mvn dependency:copy-dependencies -DoutputDirectory=target/lib
java -cp "target/classes:target/lib/*" org.ClipCloud.server.HttpServer

# Frontend (in een tweede terminal)
CLIPCLOUD_PIN=123456 php -S 0.0.0.0:8080 -t src/main/java/org/ClipCloud/frontend
```

Open daarna `http://localhost:8080` en koppel met pincode `123456`. Op je telefoon: `http://<ip-van-je-pc>:8080`, en koppel via **Apparaat koppelen**.

Voor Docker: zie [DOCKER.md](DOCKER.md).

---

*Begonnen als kleine challenge die ik in één nacht heb afgemaakt; nu ben ik het verder aan het verbeteren.*
