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
 */
public class Save2File {

    public static final int MAX_BERICHTEN = 10;

    private static final Path DIR = Path.of(
            System.getenv().getOrDefault("DATA_DIR", "src/main/java/org/ClipCloud/berichten"));
    private static final Gson gson = new Gson();

    /** Slaat een nieuw bericht op en geeft het opgeslagen bericht terug. */
    public static synchronized JsonObject save(String content) throws IOException {
        Files.createDirectories(DIR);

        long nextId = readAll().stream()
                .mapToLong(m -> m.get("id").getAsLong())
                .max()
                .orElse(-1) + 1;

        JsonObject message = new JsonObject();
        message.addProperty("id", nextId);
        message.addProperty("content", content);
        message.addProperty("timestamp", Instant.now().getEpochSecond());

        String fileName = (nextId % MAX_BERICHTEN) + ".json";
        Path target = DIR.resolve(fileName);
        Path tmp = DIR.resolve(fileName + ".tmp");

        // Eerst naar een tijdelijk bestand, dan hernoemen: zo is een bestand nooit half geschreven.
        Files.writeString(tmp, gson.toJson(message), StandardCharsets.UTF_8);
        Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);

        System.out.println("Bericht " + nextId + " opgeslagen in " + fileName);
        return message;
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
}
