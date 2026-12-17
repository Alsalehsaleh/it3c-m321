# Chat-Oberfläche — Spezifikation

## 1. Technologie
Die Seite ist schlichtes HTML, CSS und JavaScript. Der gateway (nginx) liefert sie aus, getestet wird mit node --test und jsdom im Container web-ui-test.

React oder Vue habe ich nicht genommen. Im Code-Review soll jede Zeile so lesbar sein, wie sie im Browser läuft. Es braucht keinen Build, auf dem Rechner kein npm, und es passt zur Regel «keine Magie» aus CLAUDE.md. PLANUNG.md sieht React vor. Davon weiche ich bewusst ab, weil ein Build-Werkzeug für eine so kleine Seite mehr kostet, als es bringt.

nginx übernimmt im Projekt zwei Aufgaben: Es liefert die Dateien der Seite aus und leitet alles unter /api/ an den chat-service weiter. Ein eigener web-ui-Container ist deshalb unnötig. Weil Seite und API vom selben Ursprung kommen (http://localhost:8080), braucht es auch kein CORS.

## 2. Vertrag

### 2.1 Aufrufe
| Seite ruft am gateway | Weiter an chat-service | Anfrage | Antworten | Reaktion der Seite |
|---|---|---|---|---|
| GET /, `/css/*`, `/js/*` | keine Weiterleitung, nginx liefert aus /usr/share/nginx/html |  | 200 + Datei | Seite wird angezeigt |
| GET /api/messages?roomId=`<uuid>` | GET http://chat-service:8080/messages?roomId=`<uuid>` |  | 200 + JSON-Liste (max. 50, älteste zuerst); 400 bei fehlender oder ungültiger roomId; 502 wenn chat-service weg | 200: jede Nachricht an MessageList. 400/502: nichts einfügen |
| POST /api/messages | POST http://chat-service:8080/messages | JSON {roomId, senderId, senderName, content} | 202 + {id, sentAt}; 400 bei leerem Feld; 503 wenn RabbitMQ weg; 502 wenn chat-service weg | 202: Feld leeren, Nachricht anzeigen. Sonst siehe S7 |
| GET /api/stream?roomId=`<uuid>` (EventSource) | GET http://chat-service:8080/stream?roomId=`<uuid>` |  | 200 text/event-stream: zuerst :connected, dann pro Nachricht id:`<uuid>` und data:`<JSON>`, alle 15 s :ping; 502 wenn chat-service weg | siehe S5 |

Eine Nachricht sieht im Stream und im Verlauf gleich aus:

```json
{
  "id": "uuid",
  "roomId": "uuid",
  "senderId": "uuid",
  "senderName": "Anna",
  "content": "Hallo",
  "sentAt": "2026-12-17T17:14:03.120Z"
}
```

sentAt ist ISO-8601 in UTC.

### 2.2 Weg vom Browser zum chat-service

Der chat-service veröffentlicht keinen Port. In docker-compose.yml steht nur beim gateway ports: "8080:8080". Der Browser schickt alles an den gateway, nginx entfernt mit `rewrite ^/api/(.*)$ /$1 break` das Präfix /api und reicht die Anfrage über das Docker-Netz an http://chat-service:8080 weiter.

Schema, Host und Port sind für Seite und API gleich. Der Browser sieht also keine Anfrage an einen fremden Ursprung, und CORS-Header sind überflüssig.

### 2.3 Stream durch nginx

nginx puffert Antworten vom Upstream und gibt sie erst weiter, wenn der Puffer voll ist oder die Antwort endet. Ein SSE-Stream endet nie, ein Ereignis hat nur wenige Bytes. Ohne Anpassung bleibt jede Nachricht in nginx liegen. Für location /api/stream gilt deshalb:

| Einstellung | Grund |
|---|---|
| proxy_buffering off | Bytes gehen sofort an den Browser. |
| proxy_cache off | Ein laufender Stream darf nicht aus einem Cache kommen. |
| proxy_http_version 1.1 | nginx spricht zum Upstream sonst HTTP/1.0, das kennt keine offene Antwort mit unbekannter Länge (chunked). |
| proxy_set_header Connection "" | Ohne diese Zeile schickt nginx Connection: close, und die Verbindung wird geschlossen. |
| proxy_read_timeout 1h | Die Vorgabe schliesst nach 60 s ohne Daten. Der Ping alle 15 s reicht eigentlich schon; die Stunde ist Reserve, falls ein Ping ausbleibt. |

/api/messages behält die Vorgaben, dort schadet der Puffer nicht.

### 2.4 Neustart des chat-service
```nginx
resolver 127.0.0.11 valid=2s;
set $chat_service http://chat-service:8080;
proxy_pass $chat_service;
```

127.0.0.11 ist der DNS-Server von Docker. Weil das Ziel in einer Variable steht, löst nginx den Namen bei jeder Anfrage auf und merkt sich das Ergebnis höchstens 2 s. Hat der chat-service nach dem Neustart eine neue IP, kennt nginx sie spätestens 2 s später. Ausserdem startet nginx auch dann, wenn der chat-service noch fehlt; mit festem Hostnamen würde es beim Start mit «host not found» abbrechen.

### 2.5 Änderungen am Backend
#### `GET /messages`

Der Stream bringt nur Nachrichten ab dem Verbinden. Beim Betreten eines Raums, beim Raumwechsel, nach F5 und nach einem Unterbruch fehlt der Rest, und dafür gab es keinen Endpunkt.

MessageController ruft HistoryService.latestMessages auf:

- MessageHistoryRepository.findLatest(roomId, 50) liest SELECT … WHERE room_id = ? ORDER BY sent_at DESC, id DESC LIMIT ? über den Index idx_message_room_sent und dreht das Ergebnis in einer for-Schleife um.
- RoomStream.copyOfBuffer liefert die Nachrichten aus dem Speicher; den Body liest ein ObjectMapper.
- Beides kommt in eine LinkedHashMap nach id, wird nach sentAt und dann id sortiert, die letzten 50 gehen zurück.

Die Datenbank allein genügt nicht, weil der batch-writer gesammelt und damit verzögert schreibt; die neuesten Nachrichten liegen oft nur im Puffer. Der Puffer allein genügt auch nicht, er ist nach einem Neustart leer.

Ist Postgres weg, wirft der Zugriff eine DataAccessException. Der chat-service loggt eine Warnung und antwortet mit 200 und nur dem Puffer. Mit connection-timeout: 2000 wartet er dabei etwa 2 s.

Geschrieben wird weiterhin nur über RabbitMQ und den batch-writer. Der chat-service liest bloss, es gibt also keine zweite Schreibstelle und keine Konflikte, und die Architektur aus Bewertung 2 bleibt wie sie ist.

Konfiguration: spring.datasource nimmt POSTGRES_HOST, POSTGRES_USER, POSTGRES_PASSWORD und POSTGRES_DB, das Passwort hat eine leere Vorgabe. In docker-compose.yml bekommt der chat-service diese vier Variablen und depends_on: postgres mit condition: service_healthy. .env.example bleibt unverändert, die Werte stehen dort schon für postgres und batch-writer.

#### `:connected`

Spring schickt die Kopfzeilen einer SSE-Antwort erst mit dem ersten Ereignis. Bis dahin feuert EventSource kein open, im schlechtesten Fall bis zum ersten Ping nach 15 s. StreamController ruft deshalb gleich nach roomStream.subscribe(...) sendConnectedComment auf und schickt :connected. Die Kopfzeilen gehen sofort raus, und wenn open feuert, ist das Abo schon aktiv. Wofür die Seite das braucht, steht bei S5.

Eine Zeile mit : am Anfang ist im SSE-Format ein Kommentar. EventSource erzeugt dafür kein Ereignis und ändert die Last-Event-ID nicht, genau wie beim vorhandenen :ping. Die Ereignisse mit id: und data: kommen unverändert in derselben Reihenfolge, die Szenarien aus Bewertung 2 laufen also gleich. Der Test StreamControllerIntegrationTest.sendsConnectedCommentRightAfterSubscribe prüft die neue Zeile.

## 3. Bildschirme und Verhalten

### 3.1 Eintritt
```
+--------------------------------------------+
|                  Chat                      |
|                                            |
|  Dein Name   [______________________]      |
|                                            |
|  Raum        [ Raum A               v ]    |
|                                            |
|                     [ Raum betreten ]      |
+--------------------------------------------+
```

Der Name ist Pflicht, nur Leerzeichen gelten als leer. Den Raum wählt man im Auswahlfeld (Raum A, B oder C). «Raum betreten» öffnet den Chat.

### 3.2 Chat
```
+----------------------------------------------------------------+
| Angemeldet als Anna                       ● Verbunden          |
+-----------+----------------------------------------------------+
| > Raum A  | Ben  17:02                                         |
|   Raum B  | Hallo zusammen                                     |
|   Raum C  |                                                    |
|           |                                    Du  17:03       |
|           |                         Hoi Ben, wie gehts? :)     |  <- eigene: rechts, grün
|           |                                                    |
|           | Ben  17:04                                         |
|           | Gut!                                               |
|           +----------------------------------------------------+
|           | Nachricht nicht gesendet: Der Chat-Dienst ist …    |  <- nur bei Fehler, rot
|           +----------------------------------------------------+
|           | [ Nachricht schreiben …               ] [Senden]   |
+-----------+----------------------------------------------------+
```

Oben steht «Angemeldet als `<Name>`» und der Verbindungszustand. Es gibt drei Zustände:

| Zustand | Farbe | Wann |
|---|---|---|
| «Verbinde …» | orange | ein Stream wird geöffnet, open ist noch nicht da |
| «Verbunden» | grün | nach open |
| «Verbindung unterbrochen, verbinde neu …» | rot | nach error, bis ein neuer Stream offen ist |

Links stehen die drei Räume. Ein Klick wechselt den Raum ohne Neuladen (S4).

Jede Nachricht zeigt Absender, Uhrzeit und Text. Fremde stehen links. Eigene bekommen die Klasse own, stehen rechts, sind grün und haben den Absender «Du». Die Liste ist nach Date.parse(sentAt) sortiert, die älteste oben.

Enter sendet, Shift+Enter macht eine neue Zeile. «Senden» ist grau und gesperrt, wenn das Feld leer ist oder nur Leerzeichen enthält; Enter tut dann nichts. Gesperrt ist der Knopf auch, solange eine Nachricht unterwegs ist, damit ein Doppelklick nichts doppelt sendet.

### 3.3 Räume

Die Räume stehen fest in web-ui/js/config.js:

| Raum | roomId |
|---|---|
| Raum A | 00000000-0000-4000-a000-00000000000a |
| Raum B | 00000000-0000-4000-a000-00000000000b |
| Raum C | 00000000-0000-4000-a000-00000000000c |

Das Backend kennt keinen Endpunkt für Räume, und einen zu bauen hat der Auftrag nicht verlangt. Mit festen UUIDs meinen alle Fenster mit «Raum A» denselben Raum. Es sind gültige UUIDs, sonst würde GET /messages mit 400 antworten.

### 3.4 Eigene Nachrichten

Beim ersten Laden erzeugt die Seite mit crypto.randomUUID() eine senderId und legt sie in sessionStorage ab. Sie gilt pro Tab: F5 behält sie, ein neuer Tab bekommt eine neue. Stimmt die senderId einer Nachricht mit der eigenen überein, ist sie eigen.

Über den Namen ginge das nicht, zwei Leute können beide «Anna» heissen. Mit der senderId zählen ausserdem zwei Tabs im selben Browser als zwei Personen, was man zum Testen braucht, und nach F5 bleiben eigene Nachrichten im Verlauf als «Du» markiert.

### 3.5 Szenarien

**S1 Frischer Start.** Nach git clone, cp .env.example .env und docker compose up -d --build laufen alle Container, und http://localhost:8080 zeigt den Eintritt. Nur der gateway hat einen ports:-Eintrag. chat-service, RabbitMQ, Postgres und batch-writer sind nur im Docker-Netz erreichbar; die Seite kommt trotzdem an alles, weil sie über den gateway geht (2.2).

**S2 Raum betreten, Verlauf sehen.** Nach «Raum betreten» öffnet die Seite EventSource('/api/stream?roomId=…') und zeigt «Verbinde …». Dank :connected kommt open sofort; die Seite zeigt «Verbunden» und lädt den Verlauf. Es erscheinen die letzten bis zu 50 Nachrichten aus Datenbank und Puffer, die älteste oben, jede mit Absender und Uhrzeit.

**S3 Zwei Fenster schreiben.** Fenster 1 sendet und bekommt 202 mit {id, sentAt}; die Nachricht erscheint dort sofort als «Du». Fenster 2 erhält sie über den Stream, ohne Verzögerung durch nginx (proxy_buffering off), und zeigt sie links mit dem Namen. Fenster 1 bekommt sie über den Stream ein zweites Mal und verwirft sie wegen der bekannten id. Jede Nachricht steht so in jedem Fenster genau einmal, eigene und fremde sind an Seite, Farbe und Absender unterscheidbar (3.4).

**S4 Räume getrennt, Raumwechsel.** Senden, Stream und Verlauf tragen immer die roomId des offenen Raums, und der chat-service filtert danach. Ein Fenster in Raum B sieht nichts aus Raum A.

Klickt man links auf einen anderen Raum, passiert ohne Neuladen Folgendes:

1. Die alte Verbindung wird geschlossen. Spätere Rückrufe dieses Streams werden ignoriert.
2. Die Nachrichtenliste wird geleert, samt den gemerkten ids.
3. Für den neuen Raum öffnet die Seite einen neuen Stream (Zustand «Verbinde …») und lädt nach open dessen Verlauf.

Danach ist das Fenster im neuen Raum live, neue Nachrichten dort erscheinen ohne F5.

**S5 Neustart des chat-service.** RoomConnection arbeitet so:

1. Stream öffnen, Zustand «Verbinde …».
2. Bei open: Zustand «Verbunden», danach Verlauf laden und jede Nachricht an MessageList geben.
3. Bei error: Zustand «Verbindung unterbrochen, verbinde neu …», Stream selbst schliessen und nach 2000 ms bei Schritt 1 neu beginnen.
4. Rückrufe eines ersetzten Streams werden ignoriert, damit ein verspätetes Ereignis den Zustand nicht überschreibt.

Last-Event-ID hilft hier nicht. EventSource schickt die ID nur bei der eigenen automatischen Neuverbindung mit, die Seite öffnet aber einen neuen EventSource. Und selbst wenn die ID ankäme: Der Puffer des chat-service ist nach dem Neustart leer, er hätte nichts nachzuliefern.

EventSource verbindet nur nach einem Netzwerkabbruch von selbst neu. Liefert der Server einen anderen Status als 200 oder einen anderen Content-Type als text/event-stream, setzt der Browser readyState auf CLOSED und versucht es nicht mehr. Während der chat-service fehlt, antwortet der gateway mit 502. Deshalb verbindet die Seite selbst neu.

Den Verlauf lädt die Seite erst nach open, weil das Abo dann schon steht. Jede spätere Nachricht kommt über den Stream, jede frühere steht im Verlauf. Würde sie vorher laden, gingen Nachrichten verloren, die zwischen Verlaufsabfrage und Abo gesendet werden.

Stream und Verlauf überschneiden sich dabei. MessageList merkt sich alle ids in einem Set und verwirft Bekanntes. Eingefügt wird nach Date.parse(sentAt), damit nachgeladene ältere Nachrichten an der richtigen Stelle stehen.

**S6 Fremder Text, lange Wörter, leere Nachricht.** Die Seite erzeugt Inhalt nur mit createElement, textContent und createTextNode, innerHTML kommt nicht vor. Mit innerHTML würde aus `<img src=x onerror=alert(1)>` ein echtes Bild-Element. x lädt nicht, onerror startet fremdes JavaScript, und zwar bei allen im Raum, weil die Nachricht gespeichert und verteilt wird. Das Skript könnte zum Beispiel in deren Namen Nachrichten schicken. Mit textContent steht nur der Text da.

Für den Umbruch sorgt .content { white-space: pre-wrap; overflow-wrap: anywhere; }. pre-wrap behält die Zeilenumbrüche aus Shift+Enter, overflow-wrap: anywhere darf mitten im Wort umbrechen. Ein Wort aus 2000 Zeichen bleibt in der Blase und erzeugt keine horizontale Scrollleiste.

Ein leeres Feld oder eines mit nur Leerzeichen lässt sich nicht senden: «Senden» ist grau, Enter tut nichts. Käme trotzdem eine leere Nachricht beim Server an, antwortet er mit 400.

**S7 chat-service gestoppt.** Antwortet POST /api/messages mit 502 (chat-service weg) oder 503 (RabbitMQ weg), oder scheitert die Anfrage ganz, erscheint über dem Feld rot «Nachricht nicht gesendet: Der Chat-Dienst ist gerade nicht erreichbar. …». In der Liste erscheint nichts, angezeigt wird nur, was der Server mit 202 bestätigt hat. Der Text bleibt im Feld, «Senden» ist wieder frei, und sobald der Dienst zurück ist, reicht ein Klick.

**S8 Quelltext und README.** Über jeder Funktion in web-ui/js steht ein Kommentar, der sagt, was sie tut. Funktionen und Variablen haben sprechende Namen (RoomConnection, MessageList, latestMessages). Die README beschreibt, wie man den Stack startet und die Tests laufen lässt. .env und node_modules stehen in .gitignore und sind nicht im Repo.

## 4. Extras

Beide Extras betreffen nur die Anzeige im Browser. Am Vertrag ändert sich nichts: content geht so an den Server, wie er getippt wurde, und die Datenbank speichert weiterhin :).

### 4.1 Smileys
| Code | Anzeige |
|---|---|
| :) | 🙂 |
| :D | 😄 |
| ;) | 😉 |
| :( | 🙁 |
| (y) | 👍 |
| `<3` | ❤️ |

Die Seite zerlegt den Text an den Codes. Normaler Text kommt per createTextNode hinein, jeder Code als span.smiley mit dem Emoji als textContent. Ein HTML-String entsteht dabei nie, der Schutz aus S6 bleibt. `<3` ist für den Browser nur Text.

### 4.2 Blinkender Tab

Ob der Tab im Hintergrund ist, zeigt document.hidden; ändert sich das, feuert visibilitychange. Kommt bei verborgenem Tab eine fremde Nachricht, zählt die Seite n hoch, und der Titel wechselt jede Sekunde zwischen «(n) Neue Nachrichten» und «Chat». Wird der Tab sichtbar, setzt die Seite n auf 0, stoppt das Intervall und zeigt wieder «Chat». Eigene Nachrichten zählen nicht, wer selbst schreibt, muss nicht darauf hingewiesen werden. Verworfene Doppelte zählen auch nicht.

## 5. Abnahmekriterien

Für S2 bis S7 sind zwei Fenster offen: Fenster 1 als «Anna», Fenster 2 als «Ben», beide in Raum A.

| Szenario | Handgriff | Erwartet |
|---|---|---|
| S1 | git clone `<repo-url>` it3c-m321, cd it3c-m321, cp .env.example .env, docker compose up -d --build | Alle Container laufen (docker compose ps), http://localhost:8080 zeigt den Eintritt. |
| S1 | docker compose ps | Nur beim gateway steht 0.0.0.0:8080->8080/tcp, alle anderen Dienste haben keinen veröffentlichten Port. |
| S2 | Name «Anna», Raum A im Auswahlfeld, «Raum betreten» | Nach höchstens 2 s steht oben grün «Verbunden» und «Angemeldet als Anna». Der Verlauf erscheint, älteste Nachricht oben, jede mit Absender und Uhrzeit. |
| S3 | Anna sendet drei Nachrichten, danach Ben drei | Jede erscheint im anderen Fenster nach höchstens 2 s, in beiden Fenstern genau einmal. Eigene stehen rechts, grün, als «Du»; fremde links mit Namen. |
| S4 | Drittes Fenster als «Clara» in Raum B öffnen, Anna sendet in Raum A «Nur A» | In Raum B erscheint «Nur A» auch nach 10 s nicht. |
| S4 | Clara klickt links auf «Raum A», ohne F5 | Die Liste wird geleert, der Verlauf von Raum A erscheint mit «Nur A». Sendet Anna danach «Live», sieht Clara es nach höchstens 2 s. |
| S5 | docker compose restart chat-service | Oben steht rot «Verbindung unterbrochen, verbinde neu …», nach dem Neustart grün «Verbunden», ohne F5. |
| S5 | Danach sendet Ben zwei Nachrichten | Beide erscheinen bei Anna genau einmal. Annas Liste stimmt mit curl "http://localhost:8080/api/messages?roomId=00000000-0000-4000-a000-00000000000a" überein: nichts doppelt, nichts fehlt. |
| S6 | Anna sendet `<img src=x onerror=alert(1)>` | Bei Ben steht genau dieser Text. Kein Alert, kein Bild, in den DevTools kein `<img>` in .content. |
| S6 | Anna sendet ein Wort aus 2000 × a | Der Text bricht in der Blase um, keine horizontale Scrollleiste. |
| S6 | Anna tippt nur Leerzeichen | «Senden» ist grau, Klick und Enter senden nichts. |
| S7 | docker compose stop chat-service, Anna sendet «Geht nicht» | Rote Meldung «Nachricht nicht gesendet: …», «Geht nicht» bleibt im Feld, Liste unverändert. |
| S7 | docker compose start chat-service, warten bis «Verbunden», Anna klickt «Senden» | «Geht nicht» erscheint bei beiden genau einmal, das Feld ist leer. |
| S8 | `git ls-files \| grep -E "\.env$\|node_modules"` | Keine Ausgabe. |
| S8 | grep -rn innerHTML web-ui/js | Keine Ausgabe. |
| S8 | Jede Datei in web-ui/js durchsehen | Über jeder Funktion steht ein Kommentar, Namen sagen, was sie tun. |
| S8 | README lesen | Sie nennt die Befehle zum Starten (cp .env.example .env, docker compose up -d --build) und zum Testen (mvn test, docker compose run --rm web-ui-test). |

### Zusätzliche Prüfungen

| Was | Handgriff | Erwartet |
|---|---|---|
| connected | curl -N "http://localhost:8080/api/stream?roomId=00000000-0000-4000-a000-00000000000a" | Die erste Zeile :connected kommt sofort, nicht nach 15 s. |
| Ungültige roomId | curl -i "http://localhost:8080/api/messages?roomId=kaputt" | 400. |
| Postgres weg | docker compose stop postgres, dann F5 | Seite lädt nach etwa 2 s mit den Nachrichten aus dem Puffer; docker compose logs chat-service zeigt die Warnung. Danach docker compose start postgres. |
| Smileys | Anna sendet Hallo :) :D (y) `<3` | Anzeige «Hallo 🙂 😄 👍 ❤️»; im content von curl …/api/messages steht weiter :) :D (y) `<3`. |
| Blinkender Tab | Ben wechselt den Tab, Anna sendet zweimal | Bens Titel wechselt jede Sekunde zwischen «(2) Neue Nachrichten» und «Chat». Zurück im Tab steht sofort «Chat». Eigene Nachrichten von Ben zählen nicht. |

### Tests

| Befehl | Grün heisst |
|---|---|
| mvn test im Hauptordner | BUILD SUCCESS mit Failures: 0, Errors: 0. Neu dabei: HistoryIntegrationTest (4 Tests) und StreamControllerIntegrationTest.sendsConnectedCommentRightAfterSubscribe. |
| docker compose run --rm web-ui-test | # pass 16, # fail 0, Exit-Code 0. Darin die Pflichttests «fremder Text mit HTML erscheint als Text, nicht als Element» (S6) und «nach einer Neuverbindung erscheint keine Nachricht doppelt und keine fehlt» (S5). |