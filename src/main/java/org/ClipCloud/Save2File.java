package org.ClipCloud;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/**
 * Slaat elk bericht op als een eigen JSON-bestand, met maximaal {@link #MAX_BERICHTEN} bestanden.
 *
 * Elk bericht krijgt een oplopend id. Het bestand is {@code id % MAX_BERICHTEN}.json
 * (0.json t/m 9.json), dus bericht 10 overschrijft bericht 0, bericht 11 overschrijft 1, enz.
 * Zo staan altijd de laatste 10 berichten op schijf.
 *
 * Een bericht kan ook een bestand zijn (bijv. een foto). De inhoud staat dan in hetzelfde
 * vakje als {@code id % MAX_BERICHTEN}.bin; het JSON-bestand bevat naam, type en grootte.
 * Wordt het vakje later door een tekstbericht hergebruikt, dan wordt het oude bestand verwijderd.
 */
public class Save2File {

    public static final int MAX_BERICHTEN = 10;
    /** Maximale grootte van één bestand: 10 MB. */
    public static final int MAX_BESTAND = 10 * 1024 * 1024;

    private static final Path DIR = Path.of(
            System.getenv().getOrDefault("DATA_DIR", "src/main/java/org/ClipCloud/berichten"));
    private static final Gson gson = new Gson();

    /** Slaat een nieuw tekstbericht op en geeft het opgeslagen bericht terug. */
    public static synchronized JsonObject save(String content) throws IOException {
        Files.createDirectories(DIR);
        long id = nextId();

        JsonObject message = newMessage(id, "text");
        message.addProperty("content", content);

        Files.deleteIfExists(binPath(id)); // bestand van een eerder bericht in dit vakje
        writeAtomic(jsonPath(id), gson.toJson(message).getBytes(StandardCharsets.UTF_8));

        System.out.println("Bericht " + id + " opgeslagen in " + jsonPath(id).getFileName());
        return message;
    }

    /** Slaat een bestand (bijv. een foto) op als nieuw bericht. */
    public static synchronized JsonObject saveFile(byte[] data, String name, String mime) throws IOException {
        if (data.length == 0 || data.length > MAX_BESTAND) {
            throw new IllegalArgumentException("Bestand is leeg of groter dan " + MAX_BESTAND + " bytes");
        }
        Files.createDirectories(DIR);
        long id = nextId();
        String cleanName = cleanName(name);

        JsonObject message = newMessage(id, "file");
        message.addProperty("content", cleanName);
        message.addProperty("name", cleanName);
        message.addProperty("mime", cleanMime(mime));
        message.addProperty("size", data.length);

        // Eerst de inhoud, dan pas het bericht: zo verwijst een bericht nooit naar een half bestand.
        writeAtomic(binPath(id), data);
        writeAtomic(jsonPath(id), gson.toJson(message).getBytes(StandardCharsets.UTF_8));

        System.out.println("Bestand " + id + " opgeslagen (" + data.length + " bytes)");
        return message;
    }

    /** De inhoud van bestand-bericht {@code id}, of null als het er niet (meer) is. */
    public static synchronized byte[] readFile(long id) {
        if (id < 0) {
            return null;
        }
        try {
            JsonObject m = gson.fromJson(Files.readString(jsonPath(id), StandardCharsets.UTF_8), JsonObject.class);
            // Het vakje kan inmiddels door een nieuwer bericht zijn overschreven
            if (m == null || !m.has("id") || m.get("id").getAsLong() != id
                    || !m.has("type") || !"file".equals(m.get("type").getAsString())) {
                return null;
            }
            return Files.readAllBytes(binPath(id));
        } catch (IOException | JsonParseException e) {
            return null;
        }
    }

    /** Alle opgeslagen berichten, nieuwste eerst. */
    public static synchronized List<JsonObject> readAll() {
        List<JsonObject> messages = new ArrayList<>();
        if (!Files.isDirectory(DIR)) {
            return messages;
        }

        try (Stream<Path> files = Files.list(DIR)) {
            files.filter(p -> p.getFileName().toString().matches("^\\d\\.json$"))
                 .forEach(p -> {
                     try {
                         JsonObject m = gson.fromJson(Files.readString(p, StandardCharsets.UTF_8), JsonObject.class);
                         if (m != null && m.has("id") && m.has("content")) {
                             messages.add(m);
                         }
                     } catch (IOException | JsonParseException e) {
                         System.err.println("Kan " + p.getFileName() + " niet lezen, overgeslagen: " + e.getMessage());
                     }
                 });
        } catch (IOException e) {
            System.err.println("Kan map " + DIR + " niet lezen: " + e.getMessage());
        }

        messages.sort(Comparator.comparingLong((JsonObject m) -> m.get("id").getAsLong()).reversed());
        return messages;
    }

    /* ---------- hulpjes ---------- */

    private static long nextId() {
        return readAll().stream()
                .mapToLong(m -> m.get("id").getAsLong())
                .max()
                .orElse(-1) + 1;
    }

    private static JsonObject newMessage(long id, String type) {
        JsonObject message = new JsonObject();
        message.addProperty("id", id);
        message.addProperty("type", type);
        message.addProperty("timestamp", Instant.now().getEpochSecond());
        return message;
    }

    private static Path jsonPath(long id) {
        return DIR.resolve((id % MAX_BERICHTEN) + ".json");
    }

    private static Path binPath(long id) {
        return DIR.resolve((id % MAX_BERICHTEN) + ".bin");
    }

    /** Eerst naar een tijdelijk bestand, dan hernoemen: zo is een bestand nooit half geschreven. */
    private static void writeAtomic(Path target, byte[] data) throws IOException {
        Path tmp = target.resolveSibling(target.getFileName() + ".tmp");
        Files.write(tmp, data);
        Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    }

    /** Alleen de bestandsnaam zelf: geen mappen, geen stuurtekens, niet te lang. */
    static String cleanName(String name) {
        String n = name == null ? "" : name;
        n = n.substring(Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\')) + 1);
        n = n.replaceAll("\\p{Cntrl}", "").trim();
        if (n.length() > 120) {
            n = n.substring(n.length() - 120); // het eind bewaren, daar staat de extensie
        }
        return n.isEmpty() ? "bestand" : n;
    }

    static String cleanMime(String mime) {
        return mime != null && mime.matches("^[\\w.+-]+/[\\w.+-]+$") ? mime.toLowerCase() : "application/octet-stream";
    }
}
