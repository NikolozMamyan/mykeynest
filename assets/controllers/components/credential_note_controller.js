import { Controller } from "@hotwired/stimulus";
import { copyText, say, text } from "../../lib/vault.js";

export default class extends Controller {
  static targets = ["view", "text", "empty", "form", "input", "copy", "edit", "submit"];

  edit() {
    this.before = this.inputTarget.value;
    this.show(true);
    this.inputTarget.focus();
    this.inputTarget.setSelectionRange(this.inputTarget.value.length, this.inputTarget.value.length);
  }

  cancel() {
    this.inputTarget.value = this.before;
    this.show(false);
    this.editTarget.focus();
  }

  show(editing) {
    this.viewTarget.hidden = editing;
    this.editTarget.hidden = editing;
    this.formTarget.hidden = !editing;
  }

  async save(event) {
    event.preventDefault();
    if (this.submitTarget.disabled) return;
    this.submitTarget.disabled = true;
    try {
      const response = await fetch(this.formTarget.action, {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: new FormData(this.formTarget),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        say(data.message || text("reveal_failed"), "error");
        return;
      }
      const note = data.details || "";
      this.inputTarget.value = note;
      this.textTarget.textContent = note;
      this.textTarget.hidden = note === "";
      this.emptyTarget.hidden = note !== "";
      this.copyTarget.hidden = note === "";
      this.show(false);
      this.editTarget.focus();
      say(this.element.dataset.saved);
    } catch {
      say(text("reveal_failed"), "error");
    } finally {
      this.submitTarget.disabled = false;
    }
  }

  submitOnShortcut(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      this.formTarget.requestSubmit();
    }
  }

  async copy() {
    try {
      await copyText(this.textTarget.textContent);
      say(text("copied_note"));
    } catch {
      say(text("copy_failed"), "error");
    }
  }
}
