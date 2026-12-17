/*
 * Tests des Extras "Blinkender Tab": zählen nur im Hintergrund, blinken,
 * und beim Zurückkommen aufhören.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { TabNotifier } from "../js/tab-notifier.js";

/**
 * Baut ein DOM mit Titel "Chat" und einen TabNotifier, dessen Blink-Zeitgeber
 * der Test von Hand auslöst. setHidden stellt das Fenster nach hinten oder vorne.
 */
function createSetup() {
  const dom = new JSDOM("<!doctype html><title>Chat</title>");
  const documentOfPage = dom.window.document;
  const setup = { documentOfPage, blinkCallback: null, cancelled: false };
  setup.setHidden = (hidden) => {
    Object.defineProperty(documentOfPage, "hidden", { value: hidden, configurable: true });
    const event = new dom.window.Event("visibilitychange");
    documentOfPage.dispatchEvent(event);
  };
  setup.notifier = new TabNotifier(
    documentOfPage,
    (callback) => {
      setup.blinkCallback = callback;
      return "timer";
    },
    () => {
      setup.cancelled = true;
    },
  );
  return setup;
}

/** Im Vordergrund ändert eine neue Nachricht den Titel nicht. */
test("im Vordergrund bleibt der Titel", () => {
  const setup = createSetup();
  setup.setHidden(false);

  setup.notifier.countNewMessage();

  assert.equal(setup.documentOfPage.title, "Chat");
});

/** Im Hintergrund zählt der Titel mit und blinkt. */
test("im Hintergrund zählt und blinkt der Titel", () => {
  const setup = createSetup();
  setup.setHidden(true);

  setup.notifier.countNewMessage();
  setup.notifier.countNewMessage();
  setup.notifier.countNewMessage();
  const titleWithCount = setup.documentOfPage.title;
  setup.blinkCallback();
  const titleAfterBlink = setup.documentOfPage.title;

  assert.equal(titleWithCount, "(3) Neue Nachrichten");
  assert.equal(titleAfterBlink, "Chat");
});

/** Kommt man zurück, hört das Blinken auf und der Titel ist wieder normal. */
test("beim Zurückkommen hört das Blinken auf", () => {
  const setup = createSetup();
  setup.setHidden(true);
  setup.notifier.countNewMessage();

  setup.setHidden(false);

  assert.equal(setup.documentOfPage.title, "Chat");
  assert.equal(setup.cancelled, true);
});
