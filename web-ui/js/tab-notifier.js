/*
 * Extra "Blinkender Tab": Liegt das Fenster im Hintergrund, zeigt der Tab-Titel
 * abwechselnd "(3) Neue Nachrichten" und den normalen Titel, bis man
 * zurückkommt.
 *
 * Ob die Seite im Hintergrund ist, sagt der Browser über document.hidden
 * (Page Visibility API). Wird sie wieder sichtbar, meldet er das mit dem
 * Ereignis "visibilitychange"; dann hört das Blinken auf.
 *
 * Nur auf der Seite: Am Vertrag mit dem Server ändert sich nichts.
 */

/** So oft wechselt der Titel beim Blinken, in Millisekunden. */
const BLINK_INTERVAL_MILLIS = 1000;

/**
 * Zählt neue Nachrichten, solange das Fenster im Hintergrund liegt, und lässt
 * den Titel blinken. Die Zeitfunktionen werden übergeben, damit der Test
 * nicht wirklich warten muss.
 */
export class TabNotifier {
  /** Merkt sich den normalen Titel und hört auf "visibilitychange". */
  constructor(documentOfPage, scheduleInterval, cancelInterval) {
    this.documentOfPage = documentOfPage;
    this.scheduleInterval = scheduleInterval;
    this.cancelInterval = cancelInterval;
    this.normalTitle = documentOfPage.title;
    this.unreadCount = 0;
    this.blinkTimer = null;
    this.showingCount = false;
    documentOfPage.addEventListener("visibilitychange", () => this.handleVisibilityChange());
  }

  /**
   * Eine neue fremde Nachricht ist da. Ist das Fenster sichtbar, sieht man sie
   * ja; dann passiert nichts. Sonst wird gezählt und das Blinken gestartet.
   */
  countNewMessage() {
    if (!this.documentOfPage.hidden) {
      return;
    }
    this.unreadCount = this.unreadCount + 1;
    this.showCountInTitle();
    if (this.blinkTimer === null) {
      this.blinkTimer = this.scheduleInterval(() => this.toggleTitle(), BLINK_INTERVAL_MILLIS);
    }
  }

  /** Wechselt zwischen Zähler und normalem Titel. Das ist das Blinken. */
  toggleTitle() {
    if (this.showingCount) {
      this.documentOfPage.title = this.normalTitle;
      this.showingCount = false;
    } else {
      this.showCountInTitle();
    }
  }

  /** Schreibt "(3) Neue Nachrichten" in den Titel. */
  showCountInTitle() {
    this.documentOfPage.title = "(" + this.unreadCount + ") Neue Nachrichten";
    this.showingCount = true;
  }

  /** Das Fenster ist wieder vorne: Blinken stoppen, Zähler auf 0, normaler Titel. */
  handleVisibilityChange() {
    if (this.documentOfPage.hidden) {
      return;
    }
    if (this.blinkTimer !== null) {
      this.cancelInterval(this.blinkTimer);
      this.blinkTimer = null;
    }
    this.unreadCount = 0;
    this.showingCount = false;
    this.documentOfPage.title = this.normalTitle;
  }
}
