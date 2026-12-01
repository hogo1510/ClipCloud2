package org.ClipCloud.server;

import com.google.gson.*;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;

import java.io.*;
import java.net.InetSocketAddress;
import org.ClipCloud.Save2File;
import java.nio.charset.StandardCharsets;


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

            // Start the server
            server.setExecutor(null); // Use the default executor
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
}
