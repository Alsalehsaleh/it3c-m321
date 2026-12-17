package ch.benedict.m321.chatservice.repository;

import ch.benedict.m321.chatservice.dto.ChatMessage;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Liest den Verlauf eines Raums aus der Tabelle message.
 *
 * Diese Klasse liest nur. Geschrieben wird die Tabelle weiterhin allein vom
 * batch-writer; das bleibt so, damit es genau einen Schreiber gibt.
 */
@Repository
@RequiredArgsConstructor
public class MessageHistoryRepository {

    /**
     * Die letzten Nachrichten eines Raums, neueste zuerst. Genau für diese
     * Abfrage gibt es den Index idx_message_room_sent (room_id, sent_at DESC).
     * Die id als zweites Sortierkriterium macht die Reihenfolge eindeutig, wenn
     * zwei Nachrichten dieselbe Zeit haben.
     */
    private static final String SELECT_LATEST = """
            SELECT id, room_id, sender_id, sender_name, content, sent_at
            FROM message
            WHERE room_id = ?
            ORDER BY sent_at DESC, id DESC
            LIMIT ?
            """;

    private final JdbcTemplate jdbcTemplate;

    /**
     * Gibt die letzten limit Nachrichten eines Raums zurück, älteste zuerst.
     *
     * Die Datenbank liefert die neuesten zuerst, weil nur so LIMIT die
     * richtigen Zeilen abschneidet. Für die Anzeige drehen wir die Liste danach
     * um: oben steht die älteste Nachricht.
     */
    public List<ChatMessage> findLatest(UUID roomId, int limit) {
        List<ChatMessage> newestFirst = jdbcTemplate.query(SELECT_LATEST, this::toChatMessage, roomId, limit);
        List<ChatMessage> oldestFirst = new ArrayList<>();
        for (int i = newestFirst.size() - 1; i >= 0; i--) {
            ChatMessage message = newestFirst.get(i);
            oldestFirst.add(message);
        }
        return oldestFirst;
    }

    /**
     * Macht aus einer Tabellenzeile eine ChatMessage. JdbcTemplate ruft diese
     * Methode für jede Zeile einmal auf.
     */
    private ChatMessage toChatMessage(ResultSet row, int rowNumber) throws SQLException {
        UUID id = row.getObject("id", UUID.class);
        UUID roomId = row.getObject("room_id", UUID.class);
        String senderId = row.getString("sender_id");
        String senderName = row.getString("sender_name");
        String content = row.getString("content");
        Timestamp sentAtTimestamp = row.getTimestamp("sent_at");
        Instant sentAt = sentAtTimestamp.toInstant();
        return new ChatMessage(id, roomId, senderId, senderName, content, sentAt);
    }
}
