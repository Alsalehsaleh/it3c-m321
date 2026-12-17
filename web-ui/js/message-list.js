/*
 * Die Liste der Nachrichten eines Raums auf der Seite.
 *
 * Zwei Regeln stecken hier drin:
 * 1. Jede Nachricht erscheint genau einmal. Die Liste merkt sich jede id; kommt
 *    dieselbe id noch einmal (aus dem Verlauf UND aus dem Stream), passiert nichts.
 * 2. Fremder Text wird nie als HTML eingefügt, nur als Text (textContent).
 *    So wird aus "<img src=x onerror=alert(1)>" kein Bild, sondern genau diese Zeichen.
 */

import { splitIntoParts } from "./smileys.js";

/**
 * Hält die Nachrichten eines Raums im Element listElement (ein <ol>).
 * ownSenderId ist die senderId dieses Fensters: daran erkennt die Liste,
 * welche Nachrichten die eigenen sind.
 */
export class MessageList {
  /** Merkt sich Liste und eigene senderId und beginnt ohne angezeigte ids. */
  constructor(listElement, ownSenderId) {
    this.listElement = listElement;
    this.ownSenderId = ownSenderId;
    this.shownIds = new Set();
  }

  /**
   * Zeigt eine Nachricht an, wenn sie noch nicht da ist, einsortiert nach
   * ihrer Zeit. Gibt true zurück, wenn sie neu war, sonst false.
   */
  add(message) {
    if (this.shownIds.has(message.id)) {
      return false;
    }
    this.shownIds.add(message.id);
    const messageElement = this.createMessageElement(message);
    this.insertInTimeOrder(messageElement);
    this.scrollToNewest();
    return true;
  }

  /** Leert die Liste, etwa beim Wechsel in einen anderen Raum. */
  clear() {
    this.shownIds.clear();
    this.listElement.replaceChildren();
  }

  /** Wie viele Nachrichten gerade angezeigt werden. Für Tests und zur Kontrolle. */
  size() {
    return this.shownIds.size;
  }

  /** Ob die Nachricht von diesem Fenster aus gesendet wurde. */
  isOwn(message) {
    return message.senderId === this.ownSenderId;
  }

  /**
   * Baut das Element einer Nachricht: Kopfzeile mit Absender und Uhrzeit,
   * darunter der Text. Alles Fremde geht über textContent, nie über innerHTML.
   */
  createMessageElement(message) {
    const documentOfList = this.listElement.ownerDocument;
    const item = documentOfList.createElement("li");
    item.className = "message";
    if (this.isOwn(message)) {
      item.classList.add("own");
    } else {
      item.classList.add("foreign");
    }
    item.dataset.id = message.id;
    item.dataset.sentAt = String(Date.parse(message.sentAt));

    const header = documentOfList.createElement("div");
    header.className = "message-header";
    const sender = documentOfList.createElement("span");
    sender.className = "sender";
    if (this.isOwn(message)) {
      sender.textContent = "Du";
    } else {
      sender.textContent = message.senderName;
    }
    const time = documentOfList.createElement("time");
    time.className = "time";
    time.dateTime = message.sentAt;
    time.textContent = formatTime(message.sentAt);
    header.append(sender, time);

    const content = documentOfList.createElement("div");
    content.className = "content";
    this.fillContent(content, message.content);

    item.append(header, content);
    return item;
  }

  /**
   * Setzt den Text einer Nachricht ins Element, Smileys als Emoji (Extra).
   * Jedes Stück geht als Textknoten oder über textContent hinein, nie als
   * HTML. So bleibt "<img …>" auch mit einem Smiley daneben reiner Text (S6).
   */
  fillContent(contentElement, text) {
    const documentOfList = this.listElement.ownerDocument;
    const parts = splitIntoParts(text);
    for (const part of parts) {
      if (part.type === "smiley") {
        const smiley = documentOfList.createElement("span");
        smiley.className = "smiley";
        smiley.title = part.code;
        smiley.textContent = part.value;
        contentElement.append(smiley);
      } else {
        const textNode = documentOfList.createTextNode(part.value);
        contentElement.append(textNode);
      }
    }
  }

  /**
   * Fügt das Element an der richtigen Stelle ein: hinter der letzten Nachricht,
   * die nicht später gesendet wurde. Meist ist das ganz am Ende, deshalb wird
   * von hinten gesucht. Bei gleicher Zeit bleibt die Reihenfolge der Ankunft.
   */
  insertInTimeOrder(newElement) {
    const newTime = Number(newElement.dataset.sentAt);
    let candidate = this.listElement.lastElementChild;
    while (candidate !== null) {
      const candidateTime = Number(candidate.dataset.sentAt);
      if (candidateTime <= newTime) {
        candidate.after(newElement);
        return;
      }
      candidate = candidate.previousElementSibling;
    }
    this.listElement.prepend(newElement);
  }

  /** Scrollt ans Ende der Liste, damit die neueste Nachricht sichtbar ist. */
  scrollToNewest() {
    this.listElement.scrollTop = this.listElement.scrollHeight;
  }
}

/**
 * Macht aus dem ISO-Zeitstempel des Servers eine Uhrzeit wie "14:05".
 * Liegt die Nachricht nicht am heutigen Tag, kommt das Datum davor.
 */
export function formatTime(isoTimestamp) {
  const sentAt = new Date(isoTimestamp);
  const today = new Date();
  const timeText = sentAt.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
  const sameDay = sentAt.toDateString() === today.toDateString();
  if (sameDay) {
    return timeText;
  }
  const dateText = sentAt.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" });
  return dateText + " " + timeText;
}
