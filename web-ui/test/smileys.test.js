/*
 * Tests des Extras "Smileys": Codes werden zu Emojis, ohne den Schutz aus S6
 * aufzugeben.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { splitIntoParts } from "../js/smileys.js";
import { MessageList } from "../js/message-list.js";

/** Ein Text mit zwei Smileys wird in Text- und Smiley-Stücke zerlegt. */
test("Text mit Smileys wird in Stücke zerlegt", () => {
  const parts = splitIntoParts("Hallo :) super (y)");

  assert.deepEqual(parts, [
    { type: "text", value: "Hallo " },
    { type: "smiley", value: "🙂", code: ":)" },
    { type: "text", value: " super " },
    { type: "smiley", value: "👍", code: "(y)" },
  ]);
});

/** Ein Text ohne Smiley bleibt ein einziges Textstück. */
test("Text ohne Smiley bleibt unverändert", () => {
  const parts = splitIntoParts("ganz normal");

  assert.deepEqual(parts, [{ type: "text", value: "ganz normal" }]);
});

/**
 * S6 mit Smiley: HTML neben einem Smiley bleibt Text. Es entsteht kein <img>,
 * nur das Smiley wird zum Emoji.
 */
test("HTML neben einem Smiley bleibt Text", () => {
  const dom = new JSDOM("<!doctype html><ol id='message-list'></ol>");
  const listElement = dom.window.document.getElementById("message-list");
  const messageList = new MessageList(listElement, "sender-own");
  const message = {
    id: "m1", roomId: "r", senderId: "sender-bea", senderName: "Bea",
    content: "<img src=x onerror=alert(1)> :D", sentAt: "2026-12-17T10:00:00Z",
  };

  messageList.add(message);

  const content = listElement.querySelector(".content");
  assert.equal(listElement.querySelectorAll("img").length, 0);
  assert.equal(content.textContent, "<img src=x onerror=alert(1)> 😄");
  assert.equal(content.querySelector(".smiley").title, ":D");
});
