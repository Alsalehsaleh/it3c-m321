/*
 * Der Einstieg der Seite: verbindet das HTML aus index.html mit MessageList,
 * RoomConnection und den Aufrufen an den Server.
 *
 * Hier steht nur, was der Benutzer sieht und anklickt. Die Regeln "jede
 * Nachricht genau einmal" und "fremder Text nur als Text" stecken in
 * MessageList, das Verbinden und Neuverbinden in RoomConnection.
 */

import { ROOMS, RECONNECT_DELAY_MILLIS, MAX_NAME_LENGTH } from "./config.js";
import { loadHistory, sendMessage } from "./api.js";
import { MessageList } from "./message-list.js";
import { RoomConnection, ConnectionStatus } from "./room-connection.js";
import { TabNotifier } from "./tab-notifier.js";

/** Texte zu den Verbindungszuständen, so wie sie oben rechts stehen. */
const STATUS_TEXTS = {
  [ConnectionStatus.CONNECTING]: "Verbinde …",
  [ConnectionStatus.CONNECTED]: "Verbunden",
  [ConnectionStatus.DISCONNECTED]: "Verbindung unterbrochen, verbinde neu …",
};

/** Der Zustand dieses Fensters. Es gibt genau einen, deshalb ein einfaches Objekt. */
const state = {
  senderId: loadOrCreateSenderId(),
  senderName: "",
  currentRoom: null,
  connection: null,
  messageList: null,
  sending: false,
};

/** Extra "Blinkender Tab": zählt neue Nachrichten, solange das Fenster im Hintergrund ist. */
const tabNotifier = new TabNotifier(
  document,
  (callback, delay) => setInterval(callback, delay),
  (timer) => clearInterval(timer),
);

/** Alle Elemente der Seite, die der Code braucht, einmal gesucht. */
const elements = {
  entryScreen: document.getElementById("entry-screen"),
  entryForm: document.getElementById("entry-form"),
  nameInput: document.getElementById("name-input"),
  roomSelect: document.getElementById("room-select"),
  enterButton: document.getElementById("enter-button"),
  chatScreen: document.getElementById("chat-screen"),
  roomTitle: document.getElementById("room-title"),
  userName: document.getElementById("user-name"),
  connectionStatus: document.getElementById("connection-status"),
  connectionText: document.getElementById("connection-text"),
  roomList: document.getElementById("room-list"),
  messageList: document.getElementById("message-list"),
  sendError: document.getElementById("send-error"),
  sendForm: document.getElementById("send-form"),
  messageInput: document.getElementById("message-input"),
  sendButton: document.getElementById("send-button"),
};

/**
 * Jedes Fenster hat eine eigene senderId. Daran erkennt die Seite die eigenen
 * Nachrichten, auch wenn zwei Fenster denselben Namen wählen. sessionStorage
 * gilt pro Tab: Nach einem Neuladen bleibt die id, ein zweites Fenster bekommt
 * eine neue. Ist sessionStorage gesperrt, gilt die id nur bis zum Neuladen.
 */
function loadOrCreateSenderId() {
  try {
    const storedId = sessionStorage.getItem("senderId");
    if (storedId !== null) {
      return storedId;
    }
    const newId = crypto.randomUUID();
    sessionStorage.setItem("senderId", newId);
    return newId;
  } catch (error) {
    return crypto.randomUUID();
  }
}

/** Füllt die Raumauswahl auf dem Eintrittsbildschirm und die Raumliste im Chat. */
function renderRooms() {
  for (const room of ROOMS) {
    const option = document.createElement("option");
    option.value = room.id;
    option.textContent = room.name;
    elements.roomSelect.append(option);

    const listItem = document.createElement("li");
    const roomButton = document.createElement("button");
    roomButton.type = "button";
    roomButton.className = "room-button";
    roomButton.dataset.roomId = room.id;
    roomButton.textContent = room.name;
    roomButton.addEventListener("click", () => switchRoom(room));
    listItem.append(roomButton);
    elements.roomList.append(listItem);
  }
}

/** Der Knopf "Raum betreten" geht erst, wenn ein Name dasteht. */
function updateEnterButton() {
  const name = elements.nameInput.value.trim();
  elements.enterButton.disabled = name === "";
}

/** Eintritt: Name übernehmen, auf den Chat-Bildschirm wechseln, gewählten Raum öffnen. */
function handleEntry(event) {
  event.preventDefault();
  const name = elements.nameInput.value.trim();
  if (name === "") {
    return;
  }
  state.senderName = name;
  state.messageList = new MessageList(elements.messageList, state.senderId);
  elements.userName.textContent = name;
  elements.entryScreen.hidden = true;
  elements.chatScreen.hidden = false;

  const selectedRoomId = elements.roomSelect.value;
  const selectedRoom = findRoom(selectedRoomId);
  switchRoom(selectedRoom);
  elements.messageInput.focus();
}

/** Sucht einen Raum aus der festen Liste nach seiner id. */
function findRoom(roomId) {
  for (const room of ROOMS) {
    if (room.id === roomId) {
      return room;
    }
  }
  return ROOMS[0];
}

/**
 * Wechselt in einen Raum, ohne die Seite neu zu laden: alte Verbindung
 * schliessen, Liste leeren, neue Verbindung öffnen. Die alte Verbindung wird
 * zuerst geschlossen, damit nichts aus dem alten Raum in der neuen Liste landet.
 */
function switchRoom(room) {
  if (state.currentRoom !== null && state.currentRoom.id === room.id) {
    return;
  }
  if (state.connection !== null) {
    state.connection.stop();
  }
  state.currentRoom = room;
  state.messageList.clear();
  elements.roomTitle.textContent = room.name;
  hideSendError();
  markActiveRoom(room.id);

  state.connection = new RoomConnection({
    roomId: room.id,
    messageList: state.messageList,
    openEventSource: (url) => new EventSource(url),
    loadHistory: loadHistory,
    onStatusChange: showConnectionStatus,
    onNewMessage: handleNewMessage,
    reconnectDelayMillis: RECONNECT_DELAY_MILLIS,
    scheduleTimer: (callback, delay) => setTimeout(callback, delay),
    cancelTimer: (timer) => clearTimeout(timer),
  });
  state.connection.start();
}

/** Hebt in der Raumliste den aktuellen Raum hervor. */
function markActiveRoom(roomId) {
  const roomButtons = elements.roomList.querySelectorAll(".room-button");
  for (const roomButton of roomButtons) {
    const isActive = roomButton.dataset.roomId === roomId;
    roomButton.classList.toggle("active", isActive);
  }
}

/** Zeigt oben rechts, ob die Live-Verbindung steht. Die Farbe kommt aus data-status im CSS. */
function showConnectionStatus(status) {
  elements.connectionStatus.dataset.status = status;
  elements.connectionText.textContent = STATUS_TEXTS[status];
}

/**
 * Wird für jede neue Live-Nachricht aufgerufen. Angezeigt hat die MessageList
 * sie schon; hier hängen die Extras an. Eigene Nachrichten zählen nicht.
 */
function handleNewMessage(message) {
  if (message.senderId === state.senderId) {
    return;
  }
  tabNotifier.countNewMessage();
}

/** "Senden" geht nur, wenn etwas anderes als Leerzeichen dasteht (S6). */
function updateSendButton() {
  const content = elements.messageInput.value.trim();
  elements.sendButton.disabled = content === "";
}

/** Enter sendet, Shift+Enter macht eine neue Zeile. */
function handleInputKey(event) {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    elements.sendForm.requestSubmit();
  }
}

/**
 * Schickt den Text ab. Klappt es, wird das Feld geleert und die eigene
 * Nachricht sofort gezeigt; die Kopie aus dem Stream erkennt die MessageList
 * an der id und zeigt sie nicht noch einmal. Scheitert es, bleibt der Text im
 * Feld und eine Fehlermeldung erscheint (S7). Solange eine Nachricht
 * unterwegs ist, geht keine zweite los, auch nicht mit Enter.
 */
async function handleSend(event) {
  event.preventDefault();
  const content = elements.messageInput.value;
  if (content.trim() === "" || state.sending) {
    return;
  }
  const room = state.currentRoom;
  state.sending = true;
  elements.sendButton.disabled = true;
  try {
    const accepted = await sendMessage(room.id, state.senderId, state.senderName, content);
    hideSendError();
    elements.messageInput.value = "";
    showOwnMessage(room, content, accepted);
  } catch (error) {
    showSendError(error.message);
  }
  state.sending = false;
  updateSendButton();
  elements.messageInput.focus();
}

/**
 * Zeigt die eben gesendete Nachricht mit der id und der Zeit vom Server.
 * Ist der Benutzer inzwischen in einem anderen Raum, gehört sie nicht in diese Liste.
 */
function showOwnMessage(room, content, accepted) {
  if (state.currentRoom.id !== room.id) {
    return;
  }
  const ownMessage = {
    id: accepted.id,
    roomId: room.id,
    senderId: state.senderId,
    senderName: state.senderName,
    content: content,
    sentAt: accepted.sentAt,
  };
  state.messageList.add(ownMessage);
}

/** Zeigt die Fehlermeldung über dem Eingabefeld. */
function showSendError(text) {
  elements.sendError.textContent = text;
  elements.sendError.hidden = false;
}

/** Blendet die Fehlermeldung aus. */
function hideSendError() {
  elements.sendError.textContent = "";
  elements.sendError.hidden = true;
}

/** Hängt alle Rückrufe an die Elemente. Läuft einmal beim Laden der Seite. */
function start() {
  elements.nameInput.maxLength = MAX_NAME_LENGTH;
  renderRooms();
  elements.nameInput.addEventListener("input", updateEnterButton);
  elements.entryForm.addEventListener("submit", handleEntry);
  elements.messageInput.addEventListener("input", updateSendButton);
  elements.messageInput.addEventListener("keydown", handleInputKey);
  elements.sendForm.addEventListener("submit", handleSend);
  elements.nameInput.focus();
}

start();
