/*
 * Die beiden HTTP-Aufrufe der Seite an den Server: Verlauf lesen und
 * Nachricht senden. Beide gehen an den gateway unter /api/…, also an
 * dieselbe Adresse, von der die Seite kommt. Deshalb braucht es kein CORS.
 */

/** Fehlertext, wenn der chat-service nicht antwortet (gestoppt, Neustart, Broker weg). */
const SERVICE_UNAVAILABLE_TEXT =
  "Nachricht nicht gesendet: Der Chat-Dienst ist gerade nicht erreichbar. Dein Text bleibt stehen, versuch es gleich nochmal.";

/** Fehlertext, wenn der Server die Nachricht als ungültig ablehnt (400). */
const INVALID_MESSAGE_TEXT = "Nachricht nicht gesendet: Der Server hat sie als ungültig abgelehnt.";

/**
 * Lädt den Verlauf eines Raums: die letzten 50 Nachrichten, älteste zuerst.
 * Wirft einen Fehler, wenn der Server nicht mit 200 antwortet.
 */
export async function loadHistory(roomId) {
  const encodedRoomId = encodeURIComponent(roomId);
  const url = "/api/messages?roomId=" + encodedRoomId;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Verlauf nicht geladen, Status " + response.status);
  }
  const messages = await response.json();
  return messages;
}

/**
 * Schickt eine Nachricht an den Server und gibt seine Antwort zurück
 * ({ id, sentAt }). Scheitert das Senden, wirft die Funktion einen Fehler mit
 * einem Text, den man so dem Benutzer zeigen kann.
 */
export async function sendMessage(roomId, senderId, senderName, content) {
  const request = { roomId: roomId, senderId: senderId, senderName: senderName, content: content };
  const body = JSON.stringify(request);
  let response;
  try {
    response = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body,
    });
  } catch (networkError) {
    // fetch wirft nur, wenn gar keine Antwort kam, etwa wenn der gateway weg ist.
    throw new Error(SERVICE_UNAVAILABLE_TEXT);
  }
  if (response.status === 400) {
    throw new Error(INVALID_MESSAGE_TEXT);
  }
  if (!response.ok) {
    throw new Error(SERVICE_UNAVAILABLE_TEXT);
  }
  const accepted = await response.json();
  return accepted;
}
