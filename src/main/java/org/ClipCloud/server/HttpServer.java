package org.ClipCloud.server;

import com.google.gson.*;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;

import java.io.*;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import org.ClipCloud.Save2File;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executors;


public class HttpServer {
    public static void main(String[] args)
    {
        try {
            // Create an HttpServer instance
            com.sun.net.httpserver.HttpServer server = com.sun.net.httpserver.HttpServer.create(new InetSocketAddress(8000), 0);

            // Create a context for a specific path and set the handler
            server.createContext("/", new TestHandler());
            server.createContext("/post", new PostHandler());
            server.createContext("/get", new GetHandler());
            server.createContext("/upload", new UploadHandler());
            server.createContext("/file", new FileHandler());

            // Een paar threads, zodat een upload het verversen niet blokkeert
            server.setExecutor(Executors.newFixedThreadPool(4));
            server.start();

            System.out.println("Server is running on port http://localhost:8000");
        } catch (IOException e) {
            System.out.println("Error starting the server: " + e.getMessage());
        }
    }

    // Define a custom HttpHandler
    static class TestHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            // Handle the request
            String response = "Hello, this is a test";
            exchange.sendResponseHeaders(200, response.length());
            OutputStream os = exchange.getResponseBody();
            os.write(response.getBytes());
            os.close();
        }
    }
    static class PostHandler implements HttpHandler {
        private static final Gson gson = new Gson();

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if ("POST".equals(exchange.getRequestMethod())) {
                try {
                    // Lees de binnenkomende data
                    String requestData = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                    System.out.println("Ontvangen data: " + requestData);

                    // Sla op als los bestand (max. 10, oudste wordt overschreven)
                    JsonObject saved = Save2File.save(requestData);

                    // Stuur response terug naar PHP
                    JsonObject body = new JsonObject();
                    body.addProperty("status", "success");
                    body.addProperty("message", "Bericht ontvangen");
                    body.addProperty("id", saved.get("id").getAsLong());
                    byte[] response = gson.toJson(body).getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
                    exchange.sendResponseHeaders(200, response.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(response);
                    }

                } catch (Exception e) {
                    JsonObject err = new JsonObject();
                    err.addProperty("error", String.valueOf(e.getMessage()));
                    byte[] error = gson.toJson(err).getBytes(StandardCharsets.UTF_8);
                    exchange.sendResponseHeaders(500, error.length);
                    try (OutputStream os = exchange.getResponseBody()) {
                        os.write(error);
                    }
                }
            } else {
                exchange.sendResponseHeaders(405, -1); // Method not allowed
            }
        }
    }

    static class GetHandler implements HttpHandler {
        private static final Gson gson = new Gson();

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            try {
                // Laatste 10 berichten, nieuwste eerst
                JsonArray messages = new JsonArray();
                Save2File.readAll().forEach(messages::add);

                exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
                exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");

                byte[] responseBytes = gson.toJson(messages).getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, responseBytes.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(responseBytes);
                }

            } catch (Exception e) {
                String error = "{\"error\":\"Server error\"}";
                exchange.sendResponseHeaders(500, error.length());
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(error.getBytes());
                }
            }
        }
    }

    /* ---------- bestanden ---------- */

    /** POST /upload?name=foto.jpg&mime=image/jpeg met de ruwe bytes als body. */
    static class UploadHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equals(exchange.getRequestMethod())) {
                exchange.sendResponseHeaders(405, -1);
                exchange.close();
                return;
            }
            try {
                Map<String, String> q = query(exchange);
                byte[] data;
                try (InputStream in = exchange.getRequestBody()) {
                    // één byte meer lezen dan mag, om "te groot" te herkennen
                    data = in.readNBytes(Save2File.MAX_BESTAND + 1);
                }
                if (data.length == 0) {
                    sendJson(exchange, 400, error("Het bestand is leeg."));
                    return;
                }
                if (data.length > Save2File.MAX_BESTAND) {
                    sendJson(exchange, 413, error("Het bestand is te groot."));
                    return;
                }
                JsonObject saved = Save2File.saveFile(data, q.get("name"), q.get("mime"));
                JsonObject body = new JsonObject();
                body.addProperty("status", "success");
                body.addProperty("id", saved.get("id").getAsLong());
                sendJson(exchange, 200, body);
            } catch (Exception e) {
                sendJson(exchange, 500, error(String.valueOf(e.getMessage())));
            }
        }
    }

    /** GET /file?id=N geeft de ruwe bytes; 404 als het bestand er niet (meer) is. */
    static class FileHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            byte[] data = null;
            try {
                data = Save2File.readFile(Long.parseLong(query(exchange).getOrDefault("id", "-1")));
            } catch (NumberFormatException ignored) {
                // ongeldig id: gewoon 404
            }
            if (data == null) {
                sendJson(exchange, 404, error("Bestand niet gevonden."));
                return;
            }
            exchange.getResponseHeaders().set("Content-Type", "application/octet-stream");
            exchange.sendResponseHeaders(200, data.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(data);
            }
        }
    }

    private static final Gson GSON = new Gson();

    private static JsonObject error(String message) {
        JsonObject err = new JsonObject();
        err.addProperty("error", message);
        return err;
    }

    private static void sendJson(HttpExchange exchange, int status, JsonObject body) throws IOException {
        byte[] bytes = GSON.toJson(body).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static Map<String, String> query(HttpExchange exchange) {
        Map<String, String> result = new HashMap<>();
        String raw = exchange.getRequestURI().getRawQuery();
        if (raw == null) {
            return result;
        }
        for (String pair : raw.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                result.put(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
                           URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
            }
        }
        return result;
    }
}
