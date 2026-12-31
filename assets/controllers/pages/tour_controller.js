import { Controller } from "@hotwired/stimulus";

/* The guided tour: the scene tells which chapter is playing, the real menu lights up
   at the matching place, and the account remembers how far the person went. */
export default class extends Controller {
  static targets = ["next", "leave"];
  static values = { endpoint: String, csrf: String, menu: Array };

  connect() {
    this.queue = Promise.resolve();
    this.known = false;
  }

  disconnect() {
    this.light(null);
  }

  follow({ detail: { chapter } }) {
    this.nextTarget.classList.remove("is-awaited");
    const last = chapter > this.menuValue.length;
    this.light(last ? null : this.menuValue[chapter - 1]);
    this.leaveTarget.hidden = last;

    const url = new URL(window.location.href);
    if (last || chapter === 1) url.searchParams.delete("etape");
    else url.searchParams.set("etape", chapter);
    window.history.replaceState(window.history.state, "", url);

    if (!this.known) this.record("restart");
    this.known = true;
    if (last) this.record("complete");
    else if (chapter > 1) this.record("progress", chapter);
  }

  // The gesture is done: the way on is lit.
  praise() {
    this.nextTarget.classList.add("is-awaited");
  }

  leave() {
    this.record("skip");
  }

  light(place) {
    document.querySelectorAll("[data-guide-nav]").forEach((item) => {
      item.classList.toggle("is-guided", place !== null && item.dataset.guideNav.split(" ").includes(place));
    });
  }

  // The tour goes on even when this could not be saved.
  record(action, step) {
    this.queue = this.queue.then(() => fetch(this.endpointValue, {
      method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": this.csrfValue },
      body: JSON.stringify(step ? { action, step } : { action }),
    })).catch(() => {});
  }
}
