# M321 — Chat-App (Klasse IT3c)

Lernprojekt zum Modul **M321 Verteilte Systeme / Microservices**. Wir bauen gemeinsam eine
Chat-Anwendung aus mehreren Services, die über eine Message Queue miteinander reden und mit
docker-compose gestartet werden.

## Für Lernende: so startest du

1. Dieses Repository **forken** (Button «Fork» oben rechts).
2. Deinen Fork klonen:
   ```bash
   git clone https://github.com/<dein-benutzername>/it3c-m321.git
   cd it3c-m321
   ```
3. Voraussetzungen installieren: **Java 21**, **Maven**, **Docker Desktop**, **Git**.
4. Lokale Umgebungsdatei anlegen und die Werte anpassen:
   ```bash
   cp .env.example .env
   ```
5. Die Planung lesen (siehe unten) — erst verstehen, dann programmieren.

Alle Aufgaben werden in **deinem Fork** gelöst. Das Original-Repository bleibt die Referenz.

## Starten und chatten

Zum Starten braucht es auf dem Rechner nur **Docker**. Java, Maven und Node laufen in den Images.

```bash
cp .env.example .env             # einmal, danach die Passwörter in .env anpassen
docker compose up -d --build     # RabbitMQ, Postgres, chat-service, batch-writer, gateway
```

Dann im Browser **http://localhost:8080** öffnen, einen Namen eingeben und einen Raum wählen.
Ein zweites Fenster (zum Beispiel ein Inkognito-Fenster) mit einem anderen Namen im selben Raum
öffnen: Was in einem Fenster gesendet wird, erscheint sofort im anderen.

Nur der **gateway** veröffentlicht einen Port, nämlich `8080`. Er liefert die Seite aus und reicht
`/api/...` im Netz `chat-net` an den `chat-service` weiter. Alle anderen Dienste sind von aussen
nicht erreichbar. Wie man trotzdem von innen Nachrichten schickt und in der Datenbank nachzählt,
steht in [`docs/spec-batch-writer.md`](docs/spec-batch-writer.md), Kapitel 5.

Das Schema der Datenbank entsteht beim ersten Start aus
[`postgres/init/01-schema.sql`](postgres/init/01-schema.sql). Wer es ändert, startet mit
`docker compose down -v` neu — erst dann läuft das Skript wieder.

## Testen

```bash
mvn test                              # Backend: RabbitMQ und PostgreSQL kommen per Testcontainers
docker compose run --rm web-ui-test   # Oberfläche: node --test mit jsdom, im Container
```

Der zweite Befehl baut beim ersten Mal ein kleines Node-Image mit den Tests aus `web-ui/test/` und
führt sie in einem Lauf aus. npm muss dafür nicht installiert sein.

## Was gebaut wird

| Baustein | Technologie | Aufgabe | Stand |
|---|---|---|---|
| chat-service | Spring Boot 3, Java 21 | Nimmt Nachrichten per `POST /messages` an, legt sie auf Queue und Fanout-Exchange. Stellt sie per `GET /stream?roomId=…` (Server-Sent Events) sofort an alle Clients eines Raums zu, auch über mehrere Instanzen. Liefert den Verlauf per `GET /messages?roomId=…` (Datenbank und Puffer, nur lesend) | vorhanden |
| rabbitmq | RabbitMQ 3.13 | Message Queue zwischen den Services | vorhanden |
| batch-writer | Spring Boot 3, Java 21 | Einziger Schreiber in die Datenbank: holt Nachrichten aus `chat.persist` und schreibt sie stapelweise | vorhanden |
| postgres | PostgreSQL 17 | Speichert den Chat-Verlauf in der Tabelle `message` | vorhanden |
| gateway | nginx | Einziger nach aussen offener Port (`8080`). Liefert die Web-UI aus und reicht `/api/...` an den chat-service weiter, den Stream ungepuffert | vorhanden |
| web-ui | HTML, CSS, JavaScript | Browser-Client: Name, Raum, Verlauf, Senden, Live-Anzeige, Neuverbinden. Extras: Smileys, blinkender Tab | vorhanden |
| keycloak | Keycloak | Login (OIDC) | folgt |

Alles unterhalb des Gateways läuft in einem internen Docker-Netzwerk und ist von aussen nicht
erreichbar.

## Dokumente

- [`PLANUNG.md`](PLANUNG.md) — Auftrag, Stack, Architektur, Nachrichtenfluss, Queues, Datenmodell,
  Umsetzungsreihenfolge. Das ist die Grundlage für alles Weitere.
- [`docs/design/2026-08-28-chat-app-planung.html`](docs/design/2026-08-28-chat-app-planung.html)
  — grafische Fassung der Planung, lokal im Browser öffnen.
- [`docs/plan-chat-service.md`](docs/plan-chat-service.md) — Schritt-für-Schritt-Plan, nach dem
  der `chat-service` gebaut wurde. Jeder Schritt mit Test.
- [`docs/spec-batch-writer.md`](docs/spec-batch-writer.md) — Spezifikation des `batch-writer`:
  Vertrag auf der Queue, Verhalten in jedem Fehlerfall, Datenmodell, Abnahmekriterien.
- [`docs/plan-batch-writer.md`](docs/plan-batch-writer.md) — Umsetzungsplan des `batch-writer`,
  zwölf Aufgaben mit je einem Test und einem Commit.
- [`docs/spec-live-zustellung.md`](docs/spec-live-zustellung.md) und
  [`docs/plan-live-zustellung.md`](docs/plan-live-zustellung.md) — Spezifikation und Plan der
  Live-Zustellung per Server-Sent Events (Bewertung 2).
- [`docs/spec-chat-oberflaeche.md`](docs/spec-chat-oberflaeche.md) und
  [`docs/plan-chat-oberflaeche.md`](docs/plan-chat-oberflaeche.md) — Spezifikation und Plan der
  Chat-Oberfläche im Browser (Bewertung 3).
- [`CLAUDE.md`](CLAUDE.md) — Codestil-Regeln für dieses Projekt. Gelten auch für dich.
- [`docs/flipchart-chat-app.png`](docs/flipchart-chat-app.png) — das Flipchart aus der Lektion,
  von dem die Planung ausgeht.

## Codestil, kurz

Der Massstab ist: **kann eine lernende Person jede Zeile vorlesen und sagen, was sie tut?**

- Eine Anweisung pro Zeile, Zwischenresultate in benannte Variablen.
- `for`-Schleife statt Stream, `if` statt verschachteltem Ternary.
- Sprechende Namen in ganzen Wörtern.
- Über jeder Methode ein bis zwei Sätze: was sie tut und warum es sie gibt.
- Kommentare auf Deutsch, als Erklärung an eine Mitlernende.

In JavaScript gilt dasselbe sinngemäss: über jeder Klasse und Funktion ein Kommentar, sprechende
Namen, Zwischenresultate in benannte Konstanten, fremder Text nur über `textContent`.

Die vollständigen Regeln stehen in [`CLAUDE.md`](CLAUDE.md).
