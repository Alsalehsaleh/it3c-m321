/*
 * Die Live-Verbindung zu einem Raum: ein SSE-Stream über /api/stream, dazu der
 * Verlauf über /api/messages.
 *
 * Ablauf bei jedem Verbinden, auch beim Neuverbinden:
 * 1. Stream öffnen.
 * 2. Sobald der Server "open" meldet, ist der Stream angemeldet. Erst jetzt den
 *    Verlauf laden. Was vorher gesendet wurde, steht im Verlauf; was danach
 *    kommt, kommt live. Dazwischen fällt nichts durch.
 * 3. Verlauf und Live-Nachrichten gehen in dieselbe MessageList. Die zeigt jede
 *    id nur einmal, deshalb gibt es keine Doppelten, auch wenn sich beide überschneiden.
 *
 * Bricht der Stream ab, schliesst diese Klasse ihn selbst und verbindet nach
 * kurzer Zeit neu. Auf das eingebaute Neuverbinden von EventSource ist kein
 * Verlass: Antwortet der gateway mit 502, weil der chat-service gerade neu
 * startet, gibt EventSource für immer auf.
 */

/** Die Zustände, die die Seite dem Benutzer anzeigt. */
export const ConnectionStatus = {
  CONNECTING: "connecting",
  CONNECTED: "connected",
  DISCONNECTED: "disconnected",
};

/**
 * Verbindet einen Raum mit einer MessageList.
 *
 * Alles, was von aussen kommt, wird übergeben statt fest eingebaut: wie ein
 * Stream geöffnet wird, wie der Verlauf geladen wird, wie gewartet wird. So
 * lässt sich die Klasse im Test ohne Browser und ohne Server prüfen.
 */
export class RoomConnection {
  /** Übernimmt alle Teile aus options. Verbunden wird erst mit start(). */
  constructor(options) {
    this.roomId = options.roomId;
    this.messageList = options.messageList;
    this.openEventSource = options.openEventSource;
    this.loadHistory = options.loadHistory;
    this.onStatusChange = options.onStatusChange;
    this.onNewMessage = options.onNewMessage;
    this.reconnectDelayMillis = options.reconnectDelayMillis;
    this.scheduleTimer = options.scheduleTimer;
    this.cancelTimer = options.cancelTimer;
    this.eventSource = null;
    this.reconnectTimer = null;
    this.stopped = false;
  }

  /** Öffnet die Verbindung zum ersten Mal. */
  start() {
    this.stopped = false;
    this.connect();
  }

  /**
   * Schliesst die Verbindung endgültig, etwa beim Raumwechsel. Danach kommt
   * aus diesem Raum nichts mehr in die Liste, auch kein später Verlauf.
   */
  stop() {
    this.stopped = true;
    this.closeEventSource();
    if (this.reconnectTimer !== null) {
      this.cancelTimer(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /** Öffnet einen neuen Stream und hängt die drei Rückrufe daran. */
  connect() {
    this.onStatusChange(ConnectionStatus.CONNECTING);
    const encodedRoomId = encodeURIComponent(this.roomId);
    const url = "/api/stream?roomId=" + encodedRoomId;
    const eventSource = this.openEventSource(url);
    eventSource.onopen = () => this.handleOpen(eventSource);
    eventSource.onmessage = (event) => this.handleLiveEvent(eventSource, event);
    eventSource.onerror = () => this.handleError(eventSource);
    this.eventSource = eventSource;
  }

  /**
   * Der Stream ist angemeldet: Status zeigen und den Verlauf nachladen. Das
   * passiert auch nach jedem Neuverbinden, so kommt alles nach, was während
   * des Abbruchs gesendet wurde.
   */
  async handleOpen(eventSource) {
    if (eventSource !== this.eventSource) {
      return;
    }
    this.onStatusChange(ConnectionStatus.CONNECTED);
    let messages;
    try {
      messages = await this.loadHistory(this.roomId);
    } catch (error) {
      // Ohne Verlauf bleibt der Stream trotzdem offen. Beim nächsten
      // Neuverbinden wird der Verlauf noch einmal geladen.
      console.warn("Verlauf nicht geladen:", error.message);
      return;
    }
    if (eventSource !== this.eventSource) {
      // In der Zwischenzeit wurde der Raum gewechselt oder neu verbunden.
      return;
    }
    for (const message of messages) {
      this.messageList.add(message);
    }
  }

  /** Eine Live-Nachricht: data: ist die Nachricht als JSON. */
  handleLiveEvent(eventSource, event) {
    if (eventSource !== this.eventSource) {
      return;
    }
    let message;
    try {
      message = JSON.parse(event.data);
    } catch (error) {
      console.warn("Ereignis ohne gültiges JSON übersprungen");
      return;
    }
    const isNew = this.messageList.add(message);
    if (isNew && this.onNewMessage) {
      this.onNewMessage(message);
    }
  }

  /**
   * Der Stream ist abgebrochen oder liess sich nicht öffnen. Status zeigen,
   * den Stream selbst schliessen und nach kurzer Zeit neu verbinden.
   */
  handleError(eventSource) {
    if (eventSource !== this.eventSource || this.stopped) {
      return;
    }
    this.onStatusChange(ConnectionStatus.DISCONNECTED);
    this.closeEventSource();
    this.reconnectTimer = this.scheduleTimer(() => this.reconnect(), this.reconnectDelayMillis);
  }

  /** Läuft nach der Wartezeit: verbindet neu, wenn die Verbindung nicht inzwischen beendet wurde. */
  reconnect() {
    this.reconnectTimer = null;
    if (this.stopped) {
      return;
    }
    this.connect();
  }

  /** Schliesst den aktuellen Stream, falls einer offen ist. */
  closeEventSource() {
    if (this.eventSource !== null) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }
}
