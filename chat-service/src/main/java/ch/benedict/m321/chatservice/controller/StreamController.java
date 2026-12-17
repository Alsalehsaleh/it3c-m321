package ch.benedict.m321.chatservice.controller;

import ch.benedict.m321.chatservice.service.RoomStream;
import ch.benedict.m321.chatservice.service.RoomStreamRegistry;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.UUID;

/**
 * Der Anzeigeweg nach aussen: GET /stream?roomId=… öffnet einen
 * Server-Sent-Events-Stream, über den der Client jede Nachricht seines Raums
 * sofort bekommt (Spec 2.2).
 *
 * Gesendet wird hier nichts. Der Controller öffnet den Stream nur und meldet
 * ihn beim RoomStream des Raums an; zugestellt wird von dort.
 */
@RestController
@RequiredArgsConstructor
public class StreamController {

    /**
     * 0 heisst: Der Stream läuft nie ab. Ohne eigene Angabe gälte das
     * Async-Zeitlimit von Tomcat, und jeder Stream bräche nach 30 s ab (Spec 2.2).
     */
    private static final long NO_TIMEOUT = 0L;

    /** Inhalt der Kommentarzeile direkt nach dem Anmelden: ":connected". */
    private static final String CONNECTED_COMMENT = "connected";

    private final RoomStreamRegistry roomStreamRegistry;

    /**
     * Öffnet einen Stream für einen Raum.
     *
     * Fehlt roomId oder ist sie keine UUID, antwortet Spring selbst mit 400,
     * bevor diese Methode läuft. Der Header Last-Event-ID ist freiwillig: Der
     * Browser schickt ihn nur beim automatischen Neuverbinden (Spec 2.3).
     *
     * Nach dem Anmelden geht sofort ":connected" hinaus (Bewertung 3, siehe
     * sendConnectedComment).
     */
    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter openStream(
            @RequestParam UUID roomId,
            @RequestHeader(name = "Last-Event-ID", required = false) String lastEventId) throws IOException {
        SseEmitter emitter = new SseEmitter(NO_TIMEOUT);
        RoomStream roomStream = roomStreamRegistry.getOrCreate(roomId);
        registerCleanup(emitter, roomStream);
        roomStream.subscribe(emitter, lastEventId);
        sendConnectedComment(emitter);
        return emitter;
    }

    /**
     * Schickt die Kommentarzeile ":connected", sobald der Stream angemeldet ist.
     *
     * Spring schickt die Kopfzeilen erst mit dem ersten Ereignis. Ohne diese
     * Zeile bliebe die Antwort in einem ruhigen Raum bis zum ersten
     * Lebenszeichen stumm, bis zu 15 s, und der Browser meldete so lange kein
     * "open". Die Oberfläche lädt den Verlauf erst nach "open": Dann ist der
     * Stream sicher angemeldet, und keine Nachricht fällt zwischen Verlauf und
     * Live-Zustellung durch. Clients ignorieren Kommentarzeilen, data: und id:
     * bleiben unverändert.
     */
    private void sendConnectedComment(SseEmitter emitter) throws IOException {
        SseEmitter.SseEventBuilder connected = SseEmitter.event();
        connected.comment(CONNECTED_COMMENT);
        emitter.send(connected);
    }

    /**
     * Trägt den Stream aus, sobald er endet: sauber beendet, abgelaufen oder
     * mit Fehler abgebrochen. Ohne diese Rückrufe blieben tote Streams in der
     * Liste des Raums liegen (Spec 3.2.6).
     */
    private void registerCleanup(SseEmitter emitter, RoomStream roomStream) {
        emitter.onCompletion(() -> roomStream.unsubscribe(emitter));
        emitter.onTimeout(() -> roomStream.unsubscribe(emitter));
        emitter.onError(error -> roomStream.unsubscribe(emitter));
    }
}
