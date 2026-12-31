import { Controller } from "@hotwired/stimulus";
import { say, text } from "../../lib/vault.js";

/** Saves a form of switches as soon as one of them is moved. Without JavaScript, its button does it. */
export default class extends Controller {
  async save({ target }) {
    // Another language changes every word of the page: load it again.
    if (target.type === "radio") {
      this.element.submit();
      return;
    }

    try {
      const response = await fetch(this.element.action, {
        method: "POST",
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: new FormData(this.element),
      });
      const { message } = await response.json();
      if (!response.ok) throw new Error("Not saved");
      say(message);
    } catch {
      target.checked = !target.checked;
      say(text("reveal_failed"), "error");
    }
  }
}
