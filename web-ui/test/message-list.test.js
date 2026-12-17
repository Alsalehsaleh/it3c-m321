/*
 * Tests der MessageList: fremder Text erscheint als Text (S6), jede Nachricht
 * genau einmal, Reihenfolge nach Zeit, eigene und fremde unterscheidbar (S3).
 *
 * jsdom baut im Test ein DOM wie im Browser, ohne Browser.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { MessageList } from "../js/message-list.js";

const OWN_SENDER_ID = "sender-own";
const ROOM_ID = "00000000-0000-4000-a000-00000000000a";

/** Baut eine leere Liste in einem frischen DOM, wie die Seite sie hat. */
function createList() {
  const dom = new JSDOM("<!doctype html><ol id='message-list'></ol>");
  const listElement = dom.window.document.getElementById("message-list");
  const messageList = new MessageList(listElement, OWN_SENDER_ID);
  return { dom, listElement, messageList };
}

/** Baut eine Nachricht im Format des Servers. */
function createMessage(id, content, sentAt, senderId) {
  return { id, roomId: ROOM_ID, senderId, senderName: "Bea", content, sentAt };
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

/**
 * S6: Ein fremder Text mit HTML wird genau so als Text gezeigt. Es entsteht
 * kein <img>-Element, also kann auch kein onerror laufen.
 */
test("fremder Text mit HTML erscheint als Text, nicht als Element", () => {
  const { listElement, messageList } = createList();
  const attack = "<img src=x onerror=alert(1)>";

  messageList.add(createMessage("m1", attack, "2026-12-17T10:00:00Z", "sender-foreign"));

  assert.equal(listElement.querySelectorAll("img").length, 0);
  assert.deepEqual(shownContents(listElement), [attack]);
});

/** S6: Auch der Absendername kommt von einem fremden Fenster und wird nur als Text gezeigt. */
test("fremder Absendername mit HTML erscheint als Text", () => {
  const { listElement, messageList } = createList();
  const message = createMessage("m1", "Hallo", "2026-12-17T10:00:00Z", "sender-foreign");
  message.senderName = "<b>Bea</b>";

  messageList.add(message);

  const sender = listElement.querySelector(".sender");
  assert.equal(listElement.querySelectorAll("b").length, 0);
  assert.equal(sender.textContent, "<b>Bea</b>");
});

/** S3/S5: Dieselbe id ein zweites Mal ändert nichts. */
test("dieselbe Nachricht zweimal erscheint nur einmal", () => {
  const { listElement, messageList } = createList();
  const message = createMessage("m1", "einmal", "2026-12-17T10:00:00Z", "sender-foreign");

  const firstTime = messageList.add(message);
  const secondTime = messageList.add(message);

  assert.equal(firstTime, true);
  assert.equal(secondTime, false);
  assert.deepEqual(shownContents(listElement), ["einmal"]);
});

/** S2: Älteste oben, auch wenn eine ältere Nachricht später ankommt (Verlauf nach Live). */
test("Nachrichten stehen nach Zeit sortiert, älteste oben", () => {
  const { listElement, messageList } = createList();

  messageList.add(createMessage("m3", "drei", "2026-12-17T10:00:03Z", "sender-foreign"));
  messageList.add(createMessage("m1", "eins", "2026-12-17T10:00:01Z", "sender-foreign"));
  messageList.add(createMessage("m2", "zwei", "2026-12-17T10:00:02.500Z", "sender-foreign"));

  assert.deepEqual(shownContents(listElement), ["eins", "zwei", "drei"]);
});

/** S3: Eigene und fremde Nachrichten haben verschiedene Klassen, die eigene heisst "Du". */
test("eigene und fremde Nachrichten sind unterscheidbar", () => {
  const { listElement, messageList } = createList();

  messageList.add(createMessage("m1", "von mir", "2026-12-17T10:00:01Z", OWN_SENDER_ID));
  messageList.add(createMessage("m2", "von Bea", "2026-12-17T10:00:02Z", "sender-foreign"));

  const items = listElement.querySelectorAll(".message");
  assert.equal(items[0].classList.contains("own"), true);
  assert.equal(items[1].classList.contains("foreign"), true);
  assert.equal(items[0].querySelector(".sender").textContent, "Du");
  assert.equal(items[1].querySelector(".sender").textContent, "Bea");
});

/** Raumwechsel: Nach clear ist die Liste leer, und dieselbe id darf wieder erscheinen. */
test("clear leert die Liste und vergisst die ids", () => {
  const { listElement, messageList } = createList();
  const message = createMessage("m1", "Hallo", "2026-12-17T10:00:00Z", "sender-foreign");
  messageList.add(message);

  messageList.clear();
  const addedAgain = messageList.add(message);

  assert.equal(addedAgain, true);
  assert.deepEqual(shownContents(listElement), ["Hallo"]);
});
