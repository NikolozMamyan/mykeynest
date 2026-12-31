import { Controller } from "@hotwired/stimulus";
import { copyText, say, text } from "../../lib/vault.js";

/** Once copied, the new password may already be the one of the website: do not let it get lost. */
export default class extends Controller {
  static targets = ["password"];

  async copy() {
    try {
      await copyText(this.passwordTarget.value);
      this.copied = true;
      say(text("copied_password"));
    } catch {
      say(text("copy_failed"), "error");
    }
  }

  leave(event) {
    if (!this.copied) return;
    event.preventDefault();
    // Leaving for real lets the browser ask its question.
    if (event.type === "turbo:before-visit") window.location.assign(event.detail.url);
  }

  sent() {
    this.waiting = this.copied;
    this.copied = false;
  }

  answered({ detail }) {
    if (!detail.success) this.copied = this.waiting;
  }
}
