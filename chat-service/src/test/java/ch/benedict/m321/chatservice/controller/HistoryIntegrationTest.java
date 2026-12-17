package ch.benedict.m321.chatservice.controller;

import ch.benedict.m321.chatservice.dto.BufferedMessage;
import ch.benedict.m321.chatservice.dto.ChatMessage;
import ch.benedict.m321.chatservice.service.RoomStream;
import ch.benedict.m321.chatservice.service.RoomStreamRegistry;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Prüft den Verlauf GET /messages?roomId=… mit echtem Postgres: die letzten 50,
 * älteste zuerst, und Datenbank und Puffer ohne Doppelte zusammengeführt.
 *
 * Postgres bekommt dasselbe Init-Skript wie im Stack. Maven startet die Tests
 * im Modulverzeichnis chat-service/, deshalb "../". RabbitMQ läuft mit, weil
 * der Kontext des chat-service ohne Broker nicht startet.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class HistoryIntegrationTest {

    @Container
    @ServiceConnection
    static RabbitMQContainer rabbitMq = new RabbitMQContainer("rabbitmq:3.13-management");

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = createPostgres();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private RoomStreamRegistry roomStreamRegistry;

    @Autowired
    private ObjectMapper objectMapper;

    /** Dasselbe Image und dasselbe Schema wie in docker-compose.yml. */
    private static PostgreSQLContainer<?> createPostgres() {
        MountableFile schemaFile = MountableFile.forHostPath("../postgres/init/01-schema.sql");
        PostgreSQLContainer<?> container = new PostgreSQLContainer<>("postgres:17");
        container.withCopyFileToContainer(schemaFile, "/docker-entrypoint-initdb.d/01-schema.sql");
        return container;
    }

    /**
     * 60 Nachrichten in der Datenbank: Zurück kommen genau die letzten 50,
     * älteste oben. Das ist S2 aus Sicht des Servers.
     */
    @Test
    void returnsLatestFiftyOldestFirst() throws Exception {
        UUID roomId = UUID.randomUUID();
        Instant start = Instant.parse("2026-12-01T10:00:00Z");
        for (int i = 1; i <= 60; i++) {
            Instant sentAt = start.plusSeconds(i);
            ChatMessage message = createMessage(roomId, "Nachricht " + i, sentAt);
            insertIntoDatabase(message);
        }

        List<ChatMessage> history = loadHistory(roomId);

        assertEquals(50, history.size());
        ChatMessage oldest = history.get(0);
        ChatMessage newest = history.get(49);
        assertEquals("Nachricht 11", oldest.content());
        assertEquals("Nachricht 60", newest.content());
    }

    /**
     * Eine Nachricht steht in Datenbank UND Puffer, eine nur im Puffer (der
     * batch-writer hat sie noch nicht geschrieben). Jede kommt genau einmal,
     * in der Reihenfolge ihrer Zeit. Das braucht die Seite nach einer
     * Neuverbindung (S5).
     */
    @Test
    void mergesDatabaseAndBufferWithoutDuplicates() throws Exception {
        UUID roomId = UUID.randomUUID();
        Instant start = Instant.parse("2026-12-01T10:00:00Z");
        ChatMessage first = createMessage(roomId, "erste", start.plusSeconds(1));
        ChatMessage second = createMessage(roomId, "zweite", start.plusSeconds(2));
        ChatMessage third = createMessage(roomId, "dritte", start.plusSeconds(3));
        insertIntoDatabase(first);
        insertIntoDatabase(second);
        putIntoBuffer(second);
        putIntoBuffer(third);

        List<ChatMessage> history = loadHistory(roomId);

        List<String> contents = new ArrayList<>();
        for (ChatMessage message : history) {
            contents.add(message.content());
        }
        assertEquals(List.of("erste", "zweite", "dritte"), contents);
    }

    /** Ein Raum, in dem nie etwas gesendet wurde, hat einen leeren Verlauf, keinen Fehler. */
    @Test
    void returnsEmptyListForUnknownRoom() throws Exception {
        UUID roomId = UUID.randomUUID();

        List<ChatMessage> history = loadHistory(roomId);

        assertEquals(0, history.size());
    }

    /** Fehlt roomId oder ist sie keine UUID, antwortet der Dienst mit 400. */
    @Test
    void rejectsMissingOrInvalidRoomId() throws Exception {
        mockMvc.perform(get("/messages"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/messages").param("roomId", "abc"))
                .andExpect(status().isBadRequest());
    }

    /** Ruft GET /messages auf, erwartet 200 und liest die Antwort als Liste. */
    private List<ChatMessage> loadHistory(UUID roomId) throws Exception {
        MvcResult result = mockMvc.perform(get("/messages").param("roomId", roomId.toString()))
                .andExpect(status().isOk())
                .andReturn();
        String body = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        TypeReference<List<ChatMessage>> listType = new TypeReference<>() {
        };
        return objectMapper.readValue(body, listType);
    }

    /** Baut eine Nachricht mit fester Zeit, damit die Reihenfolge im Test feststeht. */
    private ChatMessage createMessage(UUID roomId, String content, Instant sentAt) {
        UUID messageId = UUID.randomUUID();
        return new ChatMessage(messageId, roomId, "anna", "Anna Muster", content, sentAt);
    }

    /** Schreibt eine Zeile direkt in die Tabelle, so wie es der batch-writer tut. */
    private void insertIntoDatabase(ChatMessage message) {
        Timestamp sentAt = Timestamp.from(message.sentAt());
        jdbcTemplate.update(
                "INSERT INTO message (id, room_id, sender_id, sender_name, content, sent_at) VALUES (?, ?, ?, ?, ?, ?)",
                message.id(), message.roomId(), message.senderId(), message.senderName(), message.content(), sentAt);
    }

    /** Legt eine Nachricht in den Puffer des Raums, so wie der DeliveryListener es tut. */
    private void putIntoBuffer(ChatMessage message) throws Exception {
        String body = objectMapper.writeValueAsString(message);
        BufferedMessage bufferedMessage = new BufferedMessage(message.id(), body);
        RoomStream roomStream = roomStreamRegistry.getOrCreate(message.roomId());
        roomStream.publish(bufferedMessage);
    }
}
