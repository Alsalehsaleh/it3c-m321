/*
 * Feste Einstellungen der Oberfläche an einer Stelle.
 *
 * Räume anlegen ist nicht Teil dieser Aufgabe. Der chat-service nimmt jede
 * gültige UUID als Raum, deshalb gibt es hier eine feste Liste. Wer einen
 * Raum dazunehmen will, trägt ihn hier ein.
 */

/** Die Räume, zwischen denen man wählen kann. Die ids sind feste UUIDs. */
export const ROOMS = [
  { id: "00000000-0000-4000-a000-00000000000a", name: "Raum A" },
  { id: "00000000-0000-4000-a000-00000000000b", name: "Raum B" },
  { id: "00000000-0000-4000-a000-00000000000c", name: "Raum C" },
];

/** So lange wartet die Seite nach einem Verbindungsabbruch, bevor sie neu verbindet. */
export const RECONNECT_DELAY_MILLIS = 2000;

/** Längster Name, den man eingeben kann. Hält die Kopfzeile jeder Nachricht kurz. */
export const MAX_NAME_LENGTH = 30;
