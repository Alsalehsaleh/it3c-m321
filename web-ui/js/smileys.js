/*
 * Extra "Smileys": Zeichenfolgen wie :) werden beim Anzeigen zu Emojis.
 *
 * Gespeichert und verschickt wird der Text unverändert, ersetzt wird nur auf
 * der Seite. Der Schutz aus S6 bleibt: Diese Datei baut kein HTML. Sie zerlegt
 * den Text nur in Stücke; die MessageList setzt jedes Stück wieder mit
 * textContent ein.
 */

/** Welche Zeichenfolge zu welchem Emoji wird. Längere zuerst wäre nur bei Überschneidungen wichtig. */
export const SMILEYS = {
  ":)": "🙂",
  ":D": "😄",
  ";)": "😉",
  ":(": "🙁",
  "(y)": "👍",
  "<3": "❤️",
};

/**
 * Zerlegt einen Text in Stücke: { type: "text", value } für normalen Text und
 * { type: "smiley", value, code } für ein erkanntes Smiley. Hintereinander
 * gelesen ergeben die Stücke wieder den ganzen Text, nur mit Emoji statt Code.
 */
export function splitIntoParts(text) {
  const parts = [];
  let currentText = "";
  let position = 0;
  while (position < text.length) {
    const code = smileyCodeAt(text, position);
    if (code === null) {
      currentText = currentText + text[position];
      position = position + 1;
      continue;
    }
    if (currentText !== "") {
      parts.push({ type: "text", value: currentText });
      currentText = "";
    }
    parts.push({ type: "smiley", value: SMILEYS[code], code: code });
    position = position + code.length;
  }
  if (currentText !== "") {
    parts.push({ type: "text", value: currentText });
  }
  return parts;
}

/** Gibt den Smiley-Code zurück, der an dieser Stelle im Text beginnt, sonst null. */
function smileyCodeAt(text, position) {
  const codes = Object.keys(SMILEYS);
  for (const code of codes) {
    if (text.startsWith(code, position)) {
      return code;
    }
  }
  return null;
}
