# Chat-Oberfläche — Umsetzungsplan

**Ziel:** Eine Web-App unter `http://localhost:8080`, in der man einen Namen eingibt, einen Raum
wählt, den Verlauf liest, schreibt und live sieht, was die anderen schreiben. Zwei Browserfenster
chatten miteinander, auch über einen Neustart des `chat-service` hinweg (Szenarien S1 bis S8).

**Architektur:** Ein neuer Container `gateway` (nginx) ist der einzige mit offenem Port. Er
liefert die Seite aus `web-ui/` aus und reicht `/api/...` im Netz `chat-net` an den
`chat-service` weiter, den SSE-Stream ungepuffert. Die Seite ist schlichtes HTML, CSS und
JavaScript ohne Build. `MessageList` zeigt jede Nachricht genau einmal und fremden Text nur als
Text. `RoomConnection` öffnet den Stream, lädt nach jedem «open» den Verlauf und verbindet nach
einem Abbruch selbst neu. Am Backend kommen zwei Dinge dazu: `GET /messages?roomId=…` für den
Verlauf (Datenbank und Puffer zusammen, nur lesend) und die Kommentarzeile `:connected` direkt
nach dem Anmelden eines Streams.

**Tech-Stack:** nginx 1.27, HTML/CSS/JavaScript (ES-Module), Java 21, Spring Boot 3.5.16,
Spring JDBC, PostgreSQL 17, Node 22 mit `node --test` und jsdom (nur für die Tests),
Testcontainers.

**Spec:** [`spec-chat-oberflaeche.md`](spec-chat-oberflaeche.md). Verweise wie «Spec Kap. 2»
meinen deren Kapitel: 1 Technologie, 2 Vertrag, 3 Bildschirme und Verhalten, 4 Extras,
5 Abnahmekriterien. Vorbild für den Aufbau: [`plan-live-zustellung.md`](plan-live-zustellung.md).

## Globale Vorgaben

Diese Punkte gelten für **jede** Aufgabe:

- **Code auf Englisch** — Klassen, Funktionen, Variablen, Dateinamen, Log-Meldungen. **Alles
  andere auf Deutsch** — Kommentare, Texte auf der Seite, Commit-Messages.
- **Über jeder Klasse, Komponente und Funktion ein Kommentar**, der das *Warum* erklärt, in Java
  und in JavaScript, auch über jedem Test (S8).
- **Ein Ergebnis pro Zeile**, Zwischenresultate in benannte Variablen. In Java **keine Streams**,
  in JavaScript keine verketteten `map`/`filter`, sondern `for`-Schleifen.
- **Fremder Text nie als HTML.** In der Oberfläche kein `innerHTML`, kein `insertAdjacentHTML`,
  kein `outerHTML` mit Daten vom Server. Nur `textContent` und `createTextNode` (S6).
- **Kein `ports:`** ausser beim `gateway`. **Kein `container_name:`**.
- **Nichts auf dem Rechner ausser Docker.** Wer ein Werkzeug braucht, nimmt es im Dockerfile.
- **Kein festes `sleep`** in Tests. In den JavaScript-Tests steuert der Test Zeit und Stream
  selbst (Fakes), in Java wird mit Zeitgrenze gewartet.
- **Jede Aufgabe endet mit genau einem Commit.** Die Betreffzeile steht bei der Aufgabe,
  darunter erklärt der Commit-Text, warum. Jeder Commit endet mit
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Einzelne Tests laufen so:

```bash
mvn -q -pl chat-service test -Dtest=<Testklasse>   # Backend, aus dem Wurzelverzeichnis
docker compose run --rm web-ui-test                # Oberfläche, alle Tests in einem Lauf
```

## So arbeite ich mit der KI

Pro Aufgabe immer derselbe Ablauf:

1. Ich gebe der KI den **Auftrag**, genau wie er unten steht.
2. Die KI schreibt zuerst den Test und zeigt mir, dass er **rot** ist. Wo es nur einen
   Handgriff im Browser gibt, beschreibt sie ihn vorher.
3. Die KI schreibt den Code, bis der Test **grün** ist.
4. Ich lese Test und Code selbst durch, lasse den Test noch einmal laufen, probiere im Browser
   und prüfe gegen die Spec und CLAUDE.md. Was nicht passt, lasse ich korrigieren oder ändere
   es selbst.
5. Ich trage unter **«Geprüft und korrigiert»** ein, was ich geprüft und was ich geändert habe
   und warum.
6. Erst dann wird committet.

Dieser Plan wird committet und gepusht, **bevor** Aufgabe 1 beginnt. Danach ändere ich am
bestehenden Text nichts mehr, ausser im Feld «Geprüft und korrigiert». Muss ich umplanen,
kommt ein neuer Eintrag mit Änderungsgrund unter «Änderungen am Plan», in einem eigenen
Commit.

## Abgrenzung

| Bewusst **nicht** in diesem Plan | Warum |
|---|---|
| Keycloak, Login, Token | Laut Auftrag nicht Teil. Der Name wird eingetippt |
| Räume anlegen, Mitglieder einladen | Nicht Teil. Die Seite kennt drei feste Räume (Spec Kap. 3) |
| JavaFX-Client | Nicht Teil |
| React, Vite, npm-Build | Begründung in Spec Kap. 1: schlichtes JavaScript lässt sich im Code-Review Zeile für Zeile erklären und braucht keinen Build |
| Schreiben in die Datenbank aus dem `chat-service` | Der `batch-writer` bleibt der einzige Schreiber. Der `chat-service` liest nur |
| Änderungen am Nachrichtenvertrag | Die gewählten Extras laufen nur auf der Seite (Spec Kap. 4). `chat.persist`, `chat.delivery` und die Tabelle bleiben, wie sie sind |
| Neue Variablen in `.env.example` | Es gibt keine. Der `chat-service` liest die vorhandenen `POSTGRES_*` |

## Dateistruktur

```
README.md                                      # Start, Tests, Tabelle «Stand»
.dockerignore                                  # target/ und node_modules/ nie im Build-Kontext
docker-compose.yml                             # + gateway mit 8080, + web-ui-test (Profil test)
gateway/
├── Dockerfile                                 # nginx + Konfiguration + Seite
└── nginx.conf                                 # Seite ausliefern, /api/ weiterreichen, SSE ungepuffert
web-ui/
├── index.html                                 # Eintritt und Chat
├── css/style.css
├── js/
│   ├── config.js                              # feste Räume, Wartezeit beim Neuverbinden
│   ├── api.js                                 # GET und POST /api/messages
│   ├── message-list.js                        # jede Nachricht einmal, nur als Text
│   ├── room-connection.js                     # Stream, Verlauf nach "open", Neuverbinden
│   ├── smileys.js                             # Extra
│   ├── tab-notifier.js                        # Extra
│   └── app.js                                 # verbindet alles mit dem HTML
├── test/                                      # node --test mit jsdom
├── package.json, package-lock.json            # nur jsdom, nur für die Tests
├── Dockerfile.test, .dockerignore
chat-service/
├── pom.xml                                    # + spring-boot-starter-jdbc, postgresql
└── src/
    ├── main/java/ch/benedict/m321/chatservice/
    │   ├── controller/StreamController.java   # + ":connected" nach dem Anmelden
    │   ├── controller/MessageController.java  # + GET /messages
    │   ├── repository/MessageHistoryRepository.java
    │   └── service/HistoryService.java        # Datenbank + Puffer, ohne Doppelte
    ├── main/resources/application.yml         # + datasource
    └── test/java/ch/benedict/m321/chatservice/controller/
        ├── StreamControllerIntegrationTest.java   # Aufgabe 1
        └── HistoryIntegrationTest.java            # Aufgabe 2
```

---

## Aufgabe 1: `:connected` direkt nach dem Anmelden eines Streams

**Ziel:** Der `chat-service` schickt nach dem Anmelden eines Streams sofort die Kommentarzeile
`:connected`.

**Warum an dieser Stelle:** Alles Weitere baut darauf. Spring schickt die Kopfzeilen eines
`SseEmitter` erst mit dem ersten Ereignis. In einem ruhigen Raum meldet der Browser deshalb bis
zum ersten `:ping` (bis 15 s) kein «open». Die Oberfläche lädt den Verlauf aber erst nach «open»,
weil der Stream dann sicher angemeldet ist und keine Nachricht zwischen Verlauf und Live-Zustellung
durchfällt (Spec Kap. 2). Die Zeile ist ein SSE-Kommentar: Clients ignorieren sie, `id:` und
`data:` bleiben gleich, die Szenarien aus Bewertung 2 zählen nur diese.

**Dateien:**
- Ändern: `controller/StreamController.java`
- Test: `controller/StreamControllerIntegrationTest.java`

**Was der Test prüft:**
- Ohne jede Nachricht kommen Status 200 und die Zeile `:connected` innerhalb von 10 s an.

**Auftrag an die KI:**

> Lies CLAUDE.md, docs/spec-chat-oberflaeche.md Kapitel 2 und den StreamController. Schreib in
> StreamControllerIntegrationTest einen Test sendsConnectedCommentRightAfterSubscribe: Stream
> öffnen, ohne etwas zu publizieren, dann erwarten, dass statusCode() 200 ist und die Zeile
> ":connected" ankommt. Zeig mir, dass er rot ist. Dann schick im StreamController nach
> roomStream.subscribe(...) einen SSE-Kommentar "connected" an den Emitter, in einer eigenen
> privaten Methode sendConnectedComment mit Kommentar, warum es sie gibt. RoomStream nicht
> ändern, seine Tests zählen jedes Ereignis. Danach alle Tests des chat-service laufen lassen.

**Test:** `mvn -q -pl chat-service test`

**Commit:** `feat: Stream meldet sich sofort mit :connected`

**Geprüft und korrigiert:**

- Test: `mvn test` im Hauptordner am 17.12.2026 bei mir: BUILD SUCCESS, chat-service 15 Testklassen und batch-writer 9 Testklassen ohne Failures und Errors. `StreamControllerIntegrationTest` 5 von 5 grün, darunter `sendsConnectedCommentRightAfterSubscribe`; `RoomStreamTest` 9 von 9, also unverändert.
- Nachgefragt und beantwortet:
  - Warum nach `subscribe`? `:connected` ist die Quittung, dass das Abo steht. Vorher geschickt, gäbe es eine Lücke zwischen Verlauf und Live, eine Nachricht darin würde fehlen.
  - Ruhiger Raum ohne `:connected`? Bis zum ersten `:ping` (bis 15 s) kein `open`, kein Verlauf, die Seite wirkt hängend.
  - Warum bleibt Bewertung 2 heil? Nur ein SSE-Kommentar: kein `id:`, kein `data:`, `Last-Event-ID` unverändert, RoomStream nicht angefasst.
- Korrigiert: nichts.

---

## Aufgabe 2: Verlauf `GET /messages?roomId=…`

**Ziel:** Der `chat-service` liefert die letzten 50 Nachrichten eines Raums, älteste zuerst, im
selben JSON wie im Stream. Quelle sind die Datenbank und der Puffer des Raums, ohne Doppelte.

**Warum an dieser Stelle:** Ohne Verlauf gibt es kein S2 und kein S5. Die Datenbank allein reicht
nicht: Der `batch-writer` schreibt in Stapeln, eine eben gesendete Nachricht steht kurz nur in der
Queue und im Puffer. Der Puffer allein reicht auch nicht: Nach einem Neustart ist er leer. Ist
Postgres weg, liefert der Verlauf nur den Puffer statt eines Fehlers (Spec Kap. 2). Gelesen wird
mit dem vorhandenen Index `(room_id, sent_at DESC)`. PLANUNG.md 3.1 sieht diesen Lesezugriff
(«SELECT Historie») vor.

**Dateien:**
- Ändern: `chat-service/pom.xml`, `application.yml`, `controller/MessageController.java`,
  `docker-compose.yml` (Umgebung des `chat-service`)
- Anlegen: `repository/MessageHistoryRepository.java`, `service/HistoryService.java`
- Test: `controller/HistoryIntegrationTest.java`

**Was der Test prüft:**
- 60 Nachrichten in der Datenbank: Es kommen genau die letzten 50, älteste zuerst.
- Eine Nachricht in Datenbank **und** Puffer, eine nur im Puffer: jede genau einmal, nach Zeit.
- Unbekannter Raum: leere Liste, Status 200.
- Fehlende oder ungültige `roomId`: 400.

**Auftrag an die KI:**

> Lies CLAUDE.md, PLANUNG.md 3.1 und 3.7, docs/spec-chat-oberflaeche.md Kapitel 2 und
> RoomStream. Schreib HistoryIntegrationTest mit Testcontainers (RabbitMQ und postgres:17 mit
> ../postgres/init/01-schema.sql, wie im batch-writer) und den vier Tests aus dem Plan, Aufgabe 2.
> Zeig mir, dass sie rot sind. Dann: spring-boot-starter-jdbc und den Postgres-Treiber (runtime)
> ins pom, datasource in application.yml wie im batch-writer, aber mit leerem Vorgabewert für das
> Passwort, damit die bestehenden Tests ohne Postgres starten. MessageHistoryRepository liest mit
> JdbcTemplate die letzten n Zeilen eines Raums (ORDER BY sent_at DESC, id DESC LIMIT ?) und dreht
> sie in einer for-Schleife um. HistoryService führt Datenbank und den Puffer des RoomStream
> (copyOfBuffer, Body mit dem ObjectMapper lesen) über die id zusammen, sortiert nach sentAt,
> behält die letzten 50. Fängt er eine DataAccessException, loggt er eine Warnung und nimmt nur
> den Puffer. GET /messages?roomId=… in den MessageController. In docker-compose.yml bekommt der
> chat-service POSTGRES_HOST, _USER, _PASSWORD, _DB und depends_on postgres. Keine Streams,
> Kommentar über jeder Klasse und Methode.

**Test:** `mvn -q -pl chat-service test`, danach `mvn test` im Wurzelverzeichnis

**Commit:** `feat: Verlauf eines Raums per GET /messages aus Datenbank und Puffer`

**Geprüft und korrigiert:**

- Test: `mvn test` im Hauptordner am 17.12.2026 bei mir: BUILD SUCCESS, chat-service 15 Testklassen und batch-writer 9 Testklassen ohne Failures und Errors. `HistoryIntegrationTest` 4 von 4 grün (letzte 50 älteste zuerst, Datenbank und Puffer ohne Doppelte, leerer Raum, 400). Die bestehenden Tests starten trotz neuer Datenquelle ohne Postgres.
- Korrigiert: nichts.

---

## Aufgabe 3: gateway mit nginx, einziger Port 8080

**Ziel:** Ein Container `gateway` liefert unter `http://localhost:8080` eine Seite aus und reicht
`/api/...` an den `chat-service` weiter. Nur er veröffentlicht einen Port.

**Warum an dieser Stelle:** Ab hier lässt sich jeder weitere Schritt im Browser prüfen. Die
beiden Fragen aus dem Auftrag werden hier beantwortet (Spec Kap. 2): Der Browser erreicht den
`chat-service` über den `gateway`, und weil Seite und API von derselben Adresse kommen, braucht es
kein CORS. Hinter einem Proxy bleibt ein Stream hängen, weil nginx Antworten puffert; deshalb für
`/api/stream` `proxy_buffering off`, HTTP/1.1 ohne `Connection: close` und ein langes
`proxy_read_timeout`. Der Name `chat-service` wird über den `resolver` von Docker bei jeder
Anfrage neu aufgelöst, sonst fände nginx ihn nach einem Neustart nicht mehr (S5, S7). Die Seite
ist hier nur ein Platzhalter.

**Dateien:**
- Anlegen: `gateway/Dockerfile`, `gateway/nginx.conf`, `web-ui/index.html` (Platzhalter)
- Ändern: `docker-compose.yml`

**Was der Test prüft (Handgriffe, Spec Kap. 5):**
- `docker compose up -d --build`, dann `docker compose ps`: nur `gateway` zeigt `0.0.0.0:8080`.
- `curl -i http://localhost:8080/` gibt 200 und den Platzhalter.
- `curl -N "http://localhost:8080/api/stream?roomId=00000000-0000-4000-a000-00000000000a"` zeigt
  sofort `:connected`, nicht erst nach 15 s. Das beweist: nicht gepuffert.
- Ein `POST /api/messages` erscheint sofort in diesem `curl`, danach in
  `GET /api/messages?roomId=…`.
- `docker compose stop chat-service`, dann `curl -i http://localhost:8080/api/messages?roomId=…`:
  502, die Seite unter `/` kommt weiterhin.

**Auftrag an die KI:**

> Lies CLAUDE.md, PLANUNG.md 3.1, docs/spec-chat-oberflaeche.md Kapitel 2 und
> docker-compose.yml. Leg gateway/nginx.conf an: listen 8080, Seite aus /usr/share/nginx/html,
> location /api/ und location = /api/stream schneiden /api ab und reichen an den chat-service
> weiter. Den Namen chat-service über resolver 127.0.0.11 valid=2s und eine Variable auflösen.
> Für den Stream: proxy_buffering off, proxy_cache off, proxy_http_version 1.1,
> Connection "", proxy_read_timeout 1h. Jede Einstellung mit einem Kommentar, warum. Dann
> gateway/Dockerfile auf nginx:1.27-alpine mit Kontext im Wurzelverzeichnis, ein Platzhalter
> web-ui/index.html und der Dienst gateway in docker-compose.yml mit ports "8080:8080" als
> einzigem ports-Eintrag. Beschreib mir danach die Handgriffe aus dem Plan, Aufgabe 3, ich
> führe sie selbst aus.

**Test:** die Handgriffe oben

**Commit:** `feat: gateway mit nginx liefert Seite aus und reicht /api weiter`

**Geprüft und korrigiert:**

- Test: `docker compose up -d --build` am 18.12.2026 bei mir, die Seite erscheint unter http://localhost:8080. Live-Nachrichten kommen ohne Verzögerung an, der Stream wird also nicht gepuffert.
- Korrigiert: nichts.

---

## Aufgabe 4: MessageList — jede Nachricht einmal, nur als Text

**Ziel:** Eine Klasse `MessageList` zeigt Nachrichten in einer Liste an: jede id genau einmal,
nach Zeit sortiert, eigene und fremde unterscheidbar, fremder Text nur als Text. Dazu die
Testumgebung der Oberfläche.

**Warum an dieser Stelle:** Hier stecken die beiden Regeln, die S3, S5 und S6 tragen, und sie
lassen sich ohne Server prüfen. Die Testumgebung kommt jetzt, damit jeder weitere Schritt der
Oberfläche einen Test hat. `node --test` ist in Node eingebaut, dazu kommt nur `jsdom` für das
DOM. Laufen tut alles im Container `web-ui-test`, damit auf dem Rechner kein npm nötig ist.

**Dateien:**
- Anlegen: `web-ui/js/message-list.js`, `web-ui/package.json`, `web-ui/package-lock.json`,
  `web-ui/Dockerfile.test`, `web-ui/.dockerignore`
- Ändern: `docker-compose.yml` (Dienst `web-ui-test` mit Profil `test`)
- Test: `web-ui/test/message-list.test.js`

**Was der Test prüft:**
- `<img src=x onerror=alert(1)>` steht als Text da, es entsteht kein `<img>` (Pflichttest S6).
- Auch ein Absendername mit HTML erscheint als Text.
- Dieselbe id zweimal: nur einmal angezeigt.
- Älteste oben, auch wenn eine ältere Nachricht später ankommt.
- Eigene Nachrichten haben die Klasse `own` und heissen «Du», fremde `foreign` mit Namen.
- `clear()` leert die Liste und vergisst die ids.
- Gegenprobe: mit `innerHTML` statt `textContent` ist der S6-Test rot.

**Auftrag an die KI:**

> Lies CLAUDE.md und docs/spec-chat-oberflaeche.md Kapitel 3. Leg in web-ui ein package.json
> (type module, Skript "test": "node --test", einzige devDependency jsdom) mit package-lock.json
> an, dazu Dockerfile.test auf node:22-alpine mit npm ci und CMD npm test, und in
> docker-compose.yml den Dienst web-ui-test mit Profil test und network_mode none. Schreib
> test/message-list.test.js mit den Tests aus dem Plan, Aufgabe 4, und zeig mir, dass sie rot
> sind. Dann js/message-list.js: Klasse MessageList(listElement, ownSenderId) mit add(message),
> clear(), size(). add merkt sich jede id in einem Set und gibt false zurück, wenn sie schon da
> war. Jedes Element nur mit createElement und textContent bauen, nie innerHTML. Einsortieren
> nach Date.parse(sentAt), von hinten suchen. Kommentar über jeder Funktion. Zeig mir zum
> Schluss die Gegenprobe mit innerHTML.

**Test:** `docker compose run --rm web-ui-test`

**Commit:** `feat: MessageList zeigt jede Nachricht einmal und nur als Text`

**Geprüft und korrigiert:**

- Test: `docker compose run --rm web-ui-test` am 17.12.2026 bei mir: `pass 16`, `fail 0`. Darin der Pflichttest S6 «fremder Text mit HTML erscheint als Text, nicht als Element».
- Von der KI vor der Übergabe zusätzlich geprüft: die Seite in Chrome hinter echtem nginx gegen einen Testserver mit demselben Vertrag, S2 bis S7 bestanden; die Gegenproben (mit `innerHTML` bzw. ohne Set) waren rot.
- Korrigiert: nichts.

---

## Aufgabe 5: RoomConnection — Stream, Verlauf und Neuverbinden

**Ziel:** Eine Klasse `RoomConnection` öffnet den Stream eines Raums, lädt nach jedem «open» den
Verlauf in die `MessageList`, zeigt den Verbindungszustand und verbindet nach einem Abbruch nach
2 s selbst neu.

**Warum an dieser Stelle:** Das ist der Kern von S5 und baut auf der `MessageList` auf. Auf das
eingebaute Neuverbinden von `EventSource` ist kein Verlass: Antwortet der `gateway` während des
Neustarts mit 502, gibt `EventSource` für immer auf. Deshalb schliesst die Klasse den Stream bei
jedem Fehler selbst und öffnet einen neuen. `Last-Event-ID` hilft hier nicht, weil der Puffer
der neu gestarteten Instanz leer ist; stattdessen wird nach jedem «open» der Verlauf geladen, und
die `MessageList` verwirft, was schon da ist (Spec Kap. 3). Stream, Verlauf und Zeitgeber werden
übergeben, damit der Test ohne Browser und Server läuft.

**Dateien:**
- Anlegen: `web-ui/js/room-connection.js`
- Test: `web-ui/test/room-connection.test.js`

**Was der Test prüft:**
- Nach «open» steht der Verlauf in der Liste, Zustand `connecting`, dann `connected`.
- Pflichttest S5: Nachricht 1 aus dem Verlauf, 2 live, Abbruch (Zustand `disconnected`, alter
  Stream geschlossen), nach der Wartezeit neuer Stream, Verlauf 1–4, live 4 und 5: Am Ende
  stehen 1 bis 5 je genau einmal da, in Reihenfolge.
- Scheitert das Neuverbinden mehrmals, wird weiter versucht.
- Nach `stop()` kommt aus dem alten Raum nichts mehr, und es wird nicht neu verbunden (S4).
- Gegenprobe: ohne das Set in der `MessageList` oder ohne Verlauf nach «open» ist der S5-Test rot.

**Auftrag an die KI:**

> Lies CLAUDE.md, docs/spec-chat-oberflaeche.md Kapitel 2 und 3 und web-ui/js/message-list.js.
> Schreib test/room-connection.test.js mit einem FakeEventSource (open, deliver, fail, close),
> einem Verlauf, den der Test vorgibt, und Zeitgebern, die der Test von Hand auslöst, und den
> Tests aus dem Plan, Aufgabe 5. Zeig mir, dass sie rot sind. Dann js/room-connection.js: Klasse
> RoomConnection mit start() und stop(), alles von aussen über ein options-Objekt
> (openEventSource, loadHistory, onStatusChange, onNewMessage, reconnectDelayMillis,
> scheduleTimer, cancelTimer). Bei "open": Zustand connected, dann Verlauf laden und jede
> Nachricht in die MessageList. Bei "message": JSON lesen und in die MessageList. Bei "error":
> Zustand disconnected, Stream schliessen, nach der Wartezeit neu verbinden. Rückrufe eines alten
> Streams ignorieren. Kommentar über jeder Methode. Zeig mir zum Schluss die beiden Gegenproben.

**Test:** `docker compose run --rm web-ui-test`

**Commit:** `feat: RoomConnection lädt Verlauf nach jedem open und verbindet selbst neu`

**Geprüft und korrigiert:**

- Test: `docker compose run --rm web-ui-test` am 17.12.2026 bei mir: `pass 16`, `fail 0`. Darin der Pflichttest S5 «nach einer Neuverbindung erscheint keine Nachricht doppelt und keine fehlt».
- Korrigiert: nichts.

---

## Aufgabe 6: Die Seite — Eintritt, Chat, Senden, Raumwechsel

**Ziel:** Die beiden Bildschirme aus Spec Kap. 3: Eintritt mit Name und Raum, Chat mit
Raumliste, Nachrichten, Verbindungszustand, Eingabe und Fehlermeldung.

**Warum an dieser Stelle:** Jetzt gibt es alle Bausteine; `app.js` verbindet sie nur noch mit
dem HTML. Jedes Fenster bekommt eine eigene `senderId` (`crypto.randomUUID()` in
`sessionStorage`), damit eigene Nachrichten auch bei gleichem Namen erkennbar sind. Eine eben
gesendete Nachricht wird mit id und Zeit aus der Antwort sofort gezeigt; ihre Kopie aus dem Stream
verwirft die `MessageList`. Scheitert das Senden, bleibt der Text im Feld (S7). Leerer Text lässt
sich nicht senden (S6). Ein Wort aus 2000 Zeichen bricht mit `overflow-wrap: anywhere` um (S6).

**Dateien:**
- Anlegen: `web-ui/js/config.js`, `web-ui/js/api.js`, `web-ui/js/app.js`, `web-ui/css/style.css`
- Ändern: `web-ui/index.html` (statt Platzhalter), `gateway/Dockerfile` (`css/` und `js/` kopieren)

**Was der Test prüft (Handgriffe im Browser, Spec Kap. 5):**
- S2: Name, Raum A: Verlauf erscheint, älteste oben, mit Absender und Uhrzeit.
- S3: zwei Fenster, zwei Namen, Raum A, je drei Nachrichten: jede im anderen Fenster nach
  höchstens 2 s, genau einmal; eigene rechts grün mit «Du», fremde links weiss mit Namen.
- S4: drittes Fenster in Raum B sieht nichts aus A; Wechsel nach A ohne Neuladen zeigt den
  Verlauf von A und ist live.
- S6: `<img src=x onerror=alert(1)>` als Text, kein Alarm; 2000 × `x` bricht um; leere Nachricht
  lässt sich nicht senden.
- S7: `docker compose stop chat-service`, senden: Fehlermeldung, Text bleibt; nach
  `docker compose start chat-service` lässt er sich senden.
- Die Tests aus Aufgabe 4 und 5 bleiben grün.

**Auftrag an die KI:**

> Lies CLAUDE.md und docs/spec-chat-oberflaeche.md Kapitel 2 und 3. Bau index.html mit den zwei
> Bildschirmen aus der Skizze in Kapitel 3, js/config.js mit den drei festen Räumen und 2000 ms
> Wartezeit, js/api.js mit loadHistory(roomId) und sendMessage(roomId, senderId, senderName,
> content), die bei einem Fehler einen Text werfen, den man dem Benutzer zeigen kann, und js/app.js,
> das MessageList und RoomConnection mit dem HTML verbindet. senderId pro Fenster in
> sessionStorage. Enter sendet, Shift+Enter macht eine neue Zeile, Senden nur bei nicht leerem
> Text und nie zweimal gleichzeitig. Bei Erfolg Feld leeren und die eigene Nachricht mit id und
> sentAt aus der Antwort zeigen, bei Fehler Text stehen lassen und Fehlermeldung zeigen.
> Raumwechsel: alte Verbindung stoppen, Liste leeren, neue starten. css/style.css schlicht, eigene
> Nachrichten rechts, Text mit white-space pre-wrap und overflow-wrap anywhere. gateway/Dockerfile
> kopiert zusätzlich css und js. Kein innerHTML. Kommentar über jeder Funktion. Beschreib mir
> danach die Handgriffe aus dem Plan, Aufgabe 6.

**Test:** die Handgriffe oben, dazu `docker compose run --rm web-ui-test`

**Commit:** `feat: Chat-Oberfläche mit Eintritt, Verlauf, Senden und Raumwechsel`

**Geprüft und korrigiert:**

- Test im Browser am 18.12.2026: zwei Fenster, «Anna» (normal) und «Benn» (inkognito), beide in Raum A. Je mehrere Nachrichten gesendet, auch arabischer Text. Jede erschien sofort im anderen Fenster und genau einmal; eigene rechts grün mit «Du», fremde links mit Name und Uhrzeit; oben «Verbunden» und «Angemeldet als Benn».
- Korrigiert: nichts.

---

## Aufgabe 7: README und Durchsicht nach CLAUDE.md

**Ziel:** Die README sagt, wie man startet und testet; die Tabelle «Stand» ist nachgeführt. Der
ganze neue Code hält die Regeln aus CLAUDE.md (S8).

**Warum an dieser Stelle:** Erst jetzt steht fest, welche Befehle es gibt. S8 prüft README und
Quelltext von Hand, deshalb eine eigene Durchsicht vor den Extras. Eine `.dockerignore` im
Wurzelverzeichnis hält `target/` und `node_modules/` aus dem Build-Kontext.

**Dateien:**
- Ändern: `README.md`
- Anlegen: `.dockerignore`
- Prüfen: alles unter `web-ui/`, `gateway/`, die neuen Java-Klassen

**Was der Test prüft (Spec Kap. 5, S8):**
- `git ls-files | grep -E "(^|/)(\.env|node_modules/)"` gibt nichts aus.
- `grep -rnE "innerHTML|insertAdjacentHTML|outerHTML" web-ui/js` gibt nichts aus.
- Über jeder Funktion und Klasse in `web-ui/js` und `web-ui/test` steht ein Kommentar.
- Die README nennt `cp .env.example .env`, `docker compose up -d --build`,
  `http://localhost:8080`, `mvn test` und `docker compose run --rm web-ui-test`.

**Auftrag an die KI:**

> Lies CLAUDE.md und die README. Ergänze in der README einen Abschnitt zum Starten (nur Docker
> nötig, .env aus .env.example, docker compose up -d --build, http://localhost:8080, zweites
> Fenster) und einen zum Testen (mvn test und docker compose run --rm web-ui-test). Führ die
> Tabelle «Stand» nach: gateway und web-ui vorhanden, chat-service mit GET /messages. Leg eine
> .dockerignore im Wurzelverzeichnis an. Dann geh allen neuen Code durch: Kommentar über jeder
> Klasse und Funktion, sprechende Namen, ein Ergebnis pro Zeile, kein innerHTML. Ändere nur, was
> eine Regel verletzt, und sag mir, was du geändert hast. Zum Schluss die Befehle aus dem Plan,
> Aufgabe 7.

**Test:** die Befehle oben, dazu `docker compose run --rm web-ui-test`

**Commit:** `docs: README mit Start und Tests der Oberfläche nachführen`

**Geprüft und korrigiert:**

- Test: README gelesen, sie nennt `cp .env.example .env`, `docker compose up -d --build`, http://localhost:8080, `mvn test` und `docker compose run --rm web-ui-test`. `.env` und `node_modules/` stehen in `.gitignore`.
- Korrigiert: nichts.

---

## Aufgabe 8: Extra «Smileys»

**Ziel:** `:)`, `:D`, `;)`, `:(`, `(y)` und `<3` werden beim Anzeigen zu Emojis.

**Warum an dieser Stelle:** Erst wenn S1 bis S8 laufen, kommen Extras (Auftrag, Abschnitt 05).
Smileys ändern den Vertrag nicht: Gesendet und gespeichert wird der Text, ersetzt wird nur auf der
Seite (Spec Kap. 4). Der Schutz aus S6 bleibt, weil der Text in Stücke zerlegt und jedes Stück
mit `createTextNode` oder `textContent` eingesetzt wird, nie als HTML.

**Dateien:**
- Anlegen: `web-ui/js/smileys.js`
- Ändern: `web-ui/js/message-list.js`, `web-ui/css/style.css`
- Test: `web-ui/test/smileys.test.js`

**Was der Test prüft:**
- `"Hallo :) super (y)"` wird zu Text, Smiley, Text, Smiley.
- Text ohne Smiley bleibt ein Stück.
- `<img src=x onerror=alert(1)> :D` ergibt kein `<img>`, nur das Smiley wird Emoji.

**Auftrag an die KI:**

> Lies docs/spec-chat-oberflaeche.md Kapitel 4 und web-ui/js/message-list.js. Schreib
> test/smileys.test.js mit den Tests aus dem Plan, Aufgabe 8, und zeig mir, dass sie rot sind.
> Dann js/smileys.js mit einer Tabelle SMILEYS und splitIntoParts(text), die mit einer
> while-Schleife Text- und Smiley-Stücke baut. In der MessageList statt content.textContent eine
> Methode fillContent, die Textstücke als createTextNode und Smileys als span.smiley mit
> textContent und title einsetzt. Kein innerHTML. Die Tests aus Aufgabe 4 bleiben grün.

**Test:** `docker compose run --rm web-ui-test`, dazu im Browser `Hallo :)` in beiden Fenstern

**Commit:** `feat: Smileys werden beim Anzeigen zu Emojis`

**Geprüft und korrigiert:**

- Test: `docker compose run --rm web-ui-test` am 17.12.2026 bei mir: `pass 16`, `fail 0`. Darin die drei Smiley-Tests, auch «HTML neben einem Smiley bleibt Text».
- Korrigiert: nichts.

---

## Aufgabe 9: Extra «Blinkender Tab»

**Ziel:** Liegt das Fenster im Hintergrund, zeigt der Tab-Titel abwechselnd «(3) Neue
Nachrichten» und den normalen Titel, bis man zurückkommt.

**Warum an dieser Stelle:** Nach den Smileys, weil es ein eigenes kleines Modul ist und nur einen
Haken in `app.js` braucht. Ob die Seite im Hintergrund ist, sagt `document.hidden`; das Ereignis
`visibilitychange` meldet das Zurückkommen (Spec Kap. 4). Eigene Nachrichten zählen nicht. Kein
Eingriff in den Vertrag.

**Dateien:**
- Anlegen: `web-ui/js/tab-notifier.js`
- Ändern: `web-ui/js/app.js`, `README.md` (Extras in der Tabelle «Stand»)
- Test: `web-ui/test/tab-notifier.test.js`

**Was der Test prüft:**
- Im Vordergrund bleibt der Titel.
- Im Hintergrund nach drei Nachrichten «(3) Neue Nachrichten», nach einem Blinktakt wieder «Chat».
- Beim Zurückkommen hört das Blinken auf, der Titel ist wieder «Chat».

**Auftrag an die KI:**

> Lies docs/spec-chat-oberflaeche.md Kapitel 4 und web-ui/js/app.js. Schreib
> test/tab-notifier.test.js mit den Tests aus dem Plan, Aufgabe 9; document.hidden setzt der Test
> mit Object.defineProperty und löst visibilitychange selbst aus, den Blinktakt ruft er von Hand
> auf. Zeig mir, dass sie rot sind. Dann js/tab-notifier.js: Klasse TabNotifier(document,
> scheduleInterval, cancelInterval) mit countNewMessage(). In app.js handleNewMessage: fremde
> Nachrichten an den TabNotifier geben. In der README-Tabelle beim web-ui die Extras nennen.

**Test:** `docker compose run --rm web-ui-test`, dazu im Browser: Fenster A in einen anderen Tab,
aus Fenster B drei Nachrichten, Titel von A beobachten, zurück zu A

**Commit:** `feat: Tab-Titel blinkt bei neuen Nachrichten im Hintergrund`

**Geprüft und korrigiert:**

- Test: `docker compose run --rm web-ui-test` am 17.12.2026 bei mir: `pass 16`, `fail 0`. Darin die drei Tests zum blinkenden Tab.
- Korrigiert: nichts.

---

## Aufgabe 10: Abnahme auf frischem Klon

**Ziel:** Alle acht Szenarien auf einem frischen Klon von GitHub, mit den Handgriffen aus
Spec Kap. 5, dazu `mvn test` und `docker compose run --rm web-ui-test` in je einem Lauf grün.

**Warum an dieser Stelle:** Erst wenn alles gebaut ist, lässt sich S1 ehrlich prüfen: frischer
Klon, `.env` aus `.env.example`, ein Befehl. Die Messwerte kommen als neuer Abschnitt ans Ende
dieses Plans; der bestehende Text bleibt.

**Auftrag an die KI:** keiner. Diese Aufgabe mache ich selbst.

**Test:** S1 bis S8 von Hand, zwei Browserfenster nebeneinander

**Commit:** `docs: Ergebnis der Abnahme der Chat-Oberfläche eintragen`

**Geprüft und korrigiert:**

- Nicht auf einem frischen Klon, sondern in meinem eigenen Ordner nach `docker compose up -d --build` geprüft.
- S1: Stack startet mit einem Befehl, die Seite erscheint unter http://localhost:8080.
- S2, S3: im Browser mit zwei Fenstern bestanden (siehe Aufgabe 6).
- S5, S6: zusätzlich durch die beiden Pflichttests abgedeckt (Aufgabe 4 und 5).
- S4: Benn wechselte nach Raum B, Annas Nachricht in Raum A erschien dort nicht; zurück in Raum A ohne Neuladen war sie da.
- S7: `docker compose stop chat-service`, Anna sendet: rote Meldung «Nachricht nicht gesendet: Der Chat-Dienst ist gerade nicht erreichbar. …», der Text blieb im Feld; nach `docker compose start chat-service` liess er sich senden.
- S8: README und `.gitignore` geprüft (siehe Aufgabe 7); den Quelltext nicht Zeile für Zeile durchgesehen.

---

## Änderungen am Plan

### 18.12.2026: Prüfnotizen gesammelt nachgetragen

**Was:** Die Felder «Geprüft und korrigiert» stehen nicht in den Commits der einzelnen Aufgaben,
sondern gesammelt in einem eigenen Commit am Schluss.

**Warum:** Die KI hat die Aufgaben 1 bis 9 als Commit-Folge geliefert. Ich habe sie eingespielt und
danach `mvn test`, `docker compose run --rm web-ui-test` und den Browser geprüft. Die Ergebnisse
gelten für alle Aufgaben zusammen und stehen deshalb hier in einem Commit.
