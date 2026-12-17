/*
 * Tests der RoomConnection: Abbruch erkennen, selbst neu verbinden und danach
 * jede Nachricht genau einmal zeigen (S5). Dazu Raumwechsel (S4).
 *
 * Statt eines echten Servers gibt es einen FakeEventSource, den der Test von
 * Hand steuert, und einen Verlauf, der zurückgibt, was der Test vorgibt. Auch
 * die Wartezeit vor dem Neuverbinden steuert der Test selbst.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { MessageList } from "../js/message-list.js";
import { RoomConnection, ConnectionStatus } from "../js/room-connection.js";

const ROOM_ID = "00000000-0000-4000-a000-00000000000a";

/** Ein Stream, den der Test von Hand öffnet, füttert und abbrechen lässt. */
class FakeEventSource {
  /** Ein neuer Stream ist noch nicht offen und hat noch keine Rückrufe. */
  constructor(url) {
    this.url = url;
    this.closed = false;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
  }

  /** Der Server meldet: angemeldet. */
  open() {
    return this.onopen();
  }

  /** Der Server schickt eine Nachricht als data:. */
  deliver(message) {
    const data = JSON.stringify(message);
    this.onmessage({ data: data });
  }

  /** Die Verbindung bricht ab. */
  fail() {
    this.onerror();
  }

  /** Die Seite schliesst den Stream. */
  close() {
    this.closed = true;
  }
}

/**
 * Baut eine RoomConnection mit Fakes und gibt alles zurück, was der Test
 * steuern und prüfen will.
 */
function createSetup(roomId) {
  const dom = new JSDOM("<!doctype html><ol id='message-list'></ol>");
  const listElement = dom.window.document.getElementById("message-list");
  const messageList = new MessageList(listElement, "sender-own");
  const setup = {
    listElement,
    messageList,
    openedStreams: [],
    statuses: [],
    historyOnServer: [],
    pendingTimers: [],
  };
  setup.connection = new RoomConnection({
    roomId: roomId,
    messageList: messageList,
    openEventSource: (url) => {
      const stream = new FakeEventSource(url);
      setup.openedStreams.push(stream);
      return stream;
    },
    loadHistory: async () => setup.historyOnServer,
    onStatusChange: (status) => setup.statuses.push(status),
    onNewMessage: () => {},
    reconnectDelayMillis: 2000,
    scheduleTimer: (callback) => {
      setup.pendingTimers.push(callback);
      return callback;
    },
    cancelTimer: (timer) => {
      const index = setup.pendingTimers.indexOf(timer);
      setup.pendingTimers.splice(index, 1);
    },
  });
  return setup;
}

/** Lässt die Wartezeit vor dem Neuverbinden ablaufen. */
function runPendingTimers(setup) {
  const timers = setup.pendingTimers;
  setup.pendingTimers = [];
  for (const timer of timers) {
    timer();
  }
}

/** Der zuletzt geöffnete Stream. */
function latestStream(setup) {
  return setup.openedStreams[setup.openedStreams.length - 1];
}

/** Baut eine Nachricht im Format des Servers. */
function createMessage(number) {
  const sentAt = "2026-12-17T10:00:0" + number + "Z";
  return { id: "m" + number, roomId: ROOM_ID, senderId: "sender-bea", senderName: "Bea", content: "Nachricht " + number, sentAt };
}

/** Die Texte aller angezeigten Nachrichten, von oben nach unten. */
function shownContents(listElement) {
  const contentElements = listElement.querySelectorAll(".content");
  const contents = [];
  for (const contentElement of contentElements) {
    contents.push(contentElement.textContent);
  }
  return contents;
}

/** S2: Nach "open" kommt der Verlauf in die Liste. */
test("nach dem Öffnen erscheint der Verlauf", async () => {
  const setup = createSetup(ROOM_ID);
  setup.historyOnServer = [createMessage(1), createMessage(2)];

  setup.connection.start();
  await latestStream(setup).open();

  assert.equal(latestStream(setup).url, "/api/stream?roomId=" + ROOM_ID);
  assert.deepEqual(shownContents(setup.listElement), ["Nachricht 1", "Nachricht 2"]);
  assert.deepEqual(setup.statuses, [ConnectionStatus.CONNECTING, ConnectionStatus.CONNECTED]);
});

/**
 * S5, der Pflichttest: Der Stream bricht ab. Die Seite zeigt "unterbrochen",
 * verbindet nach der Wartezeit selbst neu und lädt den Verlauf noch einmal.
 * Nachricht 1 und 2 waren schon da und stehen auch im neuen Verlauf;
 * Nachricht 3 und 4 kamen während des Abbruchs; Nachricht 4 kommt zusätzlich
 * noch live. Am Ende steht jede genau einmal da, in der richtigen Reihenfolge.
 */
test("nach einer Neuverbindung erscheint keine Nachricht doppelt und keine fehlt", async () => {
  const setup = createSetup(ROOM_ID);
  setup.historyOnServer = [createMessage(1)];
  setup.connection.start();
  const firstStream = latestStream(setup);
  await firstStream.open();
  firstStream.deliver(createMessage(2));

  firstStream.fail();
  const statusAfterFailure = setup.statuses[setup.statuses.length - 1];
  setup.historyOnServer = [createMessage(1), createMessage(2), createMessage(3), createMessage(4)];
  runPendingTimers(setup);
  const secondStream = latestStream(setup);
  await secondStream.open();
  secondStream.deliver(createMessage(4));
  secondStream.deliver(createMessage(5));

  assert.equal(statusAfterFailure, ConnectionStatus.DISCONNECTED);
  assert.equal(firstStream.closed, true);
  assert.notEqual(secondStream, firstStream);
  assert.equal(setup.statuses[setup.statuses.length - 1], ConnectionStatus.CONNECTED);
  assert.deepEqual(shownContents(setup.listElement), [
    "Nachricht 1", "Nachricht 2", "Nachricht 3", "Nachricht 4", "Nachricht 5",
  ]);
});

/** S5: Auch wenn der Neuaufbau mehrmals scheitert (Dienst startet noch), wird weiter versucht. */
test("scheitert das Neuverbinden, wird es wieder versucht", async () => {
  const setup = createSetup(ROOM_ID);
  setup.connection.start();
  latestStream(setup).fail();
  runPendingTimers(setup);
  latestStream(setup).fail();
  runPendingTimers(setup);

  await latestStream(setup).open();

  assert.equal(setup.openedStreams.length, 3);
  assert.equal(setup.statuses[setup.statuses.length - 1], ConnectionStatus.CONNECTED);
});

/** S4: Nach stop kommt aus dem alten Raum nichts mehr in die Liste, und es wird nicht neu verbunden. */
test("nach stop kommt nichts mehr aus dem alten Raum", async () => {
  const setup = createSetup(ROOM_ID);
  setup.connection.start();
  const stream = latestStream(setup);
  await stream.open();

  setup.connection.stop();
  stream.deliver(createMessage(1));
  stream.fail();

  assert.equal(stream.closed, true);
  assert.equal(setup.pendingTimers.length, 0);
  assert.deepEqual(shownContents(setup.listElement), []);
});
