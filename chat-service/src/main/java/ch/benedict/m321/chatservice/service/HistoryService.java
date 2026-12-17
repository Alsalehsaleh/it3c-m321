package ch.benedict.m321.chatservice.service;

import ch.benedict.m321.chatservice.dto.BufferedMessage;
import ch.benedict.m321.chatservice.dto.ChatMessage;
import ch.benedict.m321.chatservice.repository.MessageHistoryRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Baut den Verlauf eines Raums aus zwei Quellen: der Datenbank und dem Puffer
 * des RoomStream dieser Instanz.
 *
 * Die Datenbank allein reicht nicht. Der batch-writer schreibt in Stapeln,
 * eine eben gesendete Nachricht steht also eine kurze Zeit nur in der Queue
 * und im Puffer. Ohne den Puffer würde eine Seite, die genau dann neu
 * verbindet, diese Nachricht nie sehen. Der Puffer allein reicht auch nicht:
 * Nach einem Neustart der Instanz ist er leer.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class HistoryService {

    /** So viele Nachrichten zeigt die Seite beim Betreten eines Raums (PLANUNG.md 3.7). */
    public static final int HISTORY_LIMIT = 50;

    private final MessageHistoryRepository messageHistoryRepository;

    private final RoomStreamRegistry roomStreamRegistry;

    private final ObjectMapper objectMapper;

    /**
     * Gibt die letzten 50 Nachrichten eines Raums zurück, älteste zuerst, jede
     * genau einmal.
     *
     * Zusammengeführt wird über die id: Steht eine Nachricht in der Datenbank
     * und im Puffer, bleibt eine. Danach wird nach Zeit sortiert und vorne
     * abgeschnitten, was über 50 hinausgeht.
     */
    public List<ChatMessage> latestMessages(UUID roomId) {
        Map<UUID, ChatMessage> messagesById = new LinkedHashMap<>();

        List<ChatMessage> storedMessages = loadStoredMessages(roomId);
        for (ChatMessage message : storedMessages) {
            messagesById.put(message.id(), message);
        }

        List<ChatMessage> bufferedMessages = loadBufferedMessages(roomId);
        for (ChatMessage message : bufferedMessages) {
            messagesById.put(message.id(), message);
        }

        List<ChatMessage> sortedMessages = new ArrayList<>(messagesById.values());
        Comparator<ChatMessage> bySentAt = Comparator.comparing(ChatMessage::sentAt);
        Comparator<ChatMessage> bySentAtThenId = bySentAt.thenComparing(ChatMessage::id);
        sortedMessages.sort(bySentAtThenId);

        return keepNewest(sortedMessages);
    }

    /**
     * Liest den Raum aus der Datenbank. Ist Postgres nicht erreichbar, gibt es
     * eine leere Liste und eine Warnung statt eines Fehlers: Der Puffer zeigt
     * dann wenigstens die letzten Live-Nachrichten, und die Seite kann
     * trotzdem neu verbinden.
     */
    private List<ChatMessage> loadStoredMessages(UUID roomId) {
        try {
            return messageHistoryRepository.findLatest(roomId, HISTORY_LIMIT);
        } catch (DataAccessException exception) {
            log.warn("Database not reachable, history of room {} only from buffer: {}", roomId, exception.getMessage());
            return new ArrayList<>();
        }
    }

    /**
     * Liest den Puffer des Raums. Der Puffer hält den Body als Text, genau so,
     * wie er vom Broker kam; hier wird er zurück in eine ChatMessage gelesen.
     * Ein Body, der sich nicht lesen lässt oder keine Zeit hat, wird
     * übersprungen: ohne Zeit lässt er sich nicht einsortieren.
     */
    private List<ChatMessage> loadBufferedMessages(UUID roomId) {
        RoomStream roomStream = roomStreamRegistry.getOrCreate(roomId);
        List<BufferedMessage> buffer = roomStream.copyOfBuffer();
        List<ChatMessage> messages = new ArrayList<>();
        for (BufferedMessage bufferedMessage : buffer) {
            try {
                ChatMessage message = objectMapper.readValue(bufferedMessage.body(), ChatMessage.class);
                if (message.sentAt() == null) {
                    log.warn("Skipping buffered message {} without sentAt", bufferedMessage.id());
                    continue;
                }
                messages.add(message);
            } catch (JsonProcessingException exception) {
                log.warn("Skipping unreadable buffered message {}", bufferedMessage.id());
            }
        }
        return messages;
    }

    /** Behält von einer nach Zeit sortierten Liste nur die letzten 50 Einträge. */
    private List<ChatMessage> keepNewest(List<ChatMessage> sortedMessages) {
        int firstIndex = sortedMessages.size() - HISTORY_LIMIT;
        if (firstIndex < 0) {
            firstIndex = 0;
        }
        List<ChatMessage> newestMessages = new ArrayList<>();
        for (int i = firstIndex; i < sortedMessages.size(); i++) {
            ChatMessage message = sortedMessages.get(i);
            newestMessages.add(message);
        }
        return newestMessages;
    }
}
