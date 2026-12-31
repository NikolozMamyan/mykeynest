import { Controller } from "@hotwired/stimulus";

/* After the payment: waits for Stripe to confirm it, then shows what is unlocked. */
export default class extends Controller {
  static targets = ["waiting", "soon", "late", "ready"];
  static values = { url: String, active: Boolean };

  connect() {
    if (this.activeValue) return;
    this.tries = 0;
    this.wait();
  }

  disconnect() {
    clearTimeout(this.timer);
  }

  wait() {
    this.timer = setTimeout(() => this.check(), this.tries < 12 ? 1200 : 6000);
  }

  async check() {
    this.tries += 1;
    try {
      const response = await fetch(this.urlValue, { headers: { Accept: "application/json" }, cache: "no-store" });
      if (response.ok && (await response.json()).active === true) {
        this.waitingTarget.hidden = true;
        this.readyTarget.hidden = false;
        this.readyTarget.querySelector("h1").tabIndex = -1;
        this.readyTarget.querySelector("h1").focus();
        return;
      }
    } catch {
      /* Stripe tells the server again on its own: the next try can still succeed. */
    }
    if (this.tries === 12) {
      this.soonTarget.hidden = true;
      this.lateTarget.hidden = false;
    }
    if (this.tries < 40) this.wait();
  }
}
