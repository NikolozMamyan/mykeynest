import { Controller } from "@hotwired/stimulus";
import { decipher } from "../../lib/motion.js";
import { copyText, fetchPassword, say, text, VaultError } from "../../lib/vault.js";

const VISIBLE_FOR = 30000;

export default class extends Controller {
  static targets = ["username", "password", "toggle", "toggleLabel"];
  static values = { url: String };

  connect() {
    this.hideWhenAway = () => { if (document.visibilityState === "hidden") this.hide(); };
    document.addEventListener("visibilitychange", this.hideWhenAway);
  }

  disconnect() {
    document.removeEventListener("visibilitychange", this.hideWhenAway);
    this.hide();
  }

  copyUsername(event) {
    return this.copy(event.currentTarget, this.usernameTarget.textContent.trim(), "copied_username");
  }

  copyPassword(event) {
    return this.copy(event.currentTarget, fetchPassword(this.urlValue), "copied_password");
  }

  async copy(button, value, message) {
    if (this.copying) return;
    this.copying = true;
    try {
      await copyText(value);
      say(text(message));
      this.markDone(button);
    } catch (error) {
      say(error instanceof VaultError ? error.message : text("copy_failed"), "error");
    } finally {
      this.copying = false;
    }
  }

  markDone(button) {
    const icon = button.querySelector(".fa-copy, .fa-check");
    window.clearTimeout(button.doneTimer);
    button.classList.add("is-done");
    icon?.classList.replace("fa-copy", "fa-check");
    icon?.classList.replace("far", "fas"); // the check mark only exists in the solid style
    button.doneTimer = window.setTimeout(() => {
      button.classList.remove("is-done");
      icon?.classList.replace("fa-check", "fa-copy");
      icon?.classList.replace("fas", "far");
    }, 1800);
  }

  async toggle() {
    if (this.revealed) {
      this.hide();
      return;
    }
    if (this.loading) return;
    this.loading = true;
    try {
      const password = await fetchPassword(this.urlValue);
      if (!this.element.isConnected) return;
      this.mask = this.passwordTarget.textContent;
      this.stopDeciphering = decipher(this.passwordTarget, password);
      this.revealed = true;
      this.updateToggle();
      this.hideTimer = window.setTimeout(() => this.hide(), VISIBLE_FOR);
    } catch (error) {
      say(error instanceof VaultError ? error.message : text("reveal_failed"), "error");
    } finally {
      this.loading = false;
    }
  }

  hide() {
    window.clearTimeout(this.hideTimer);
    if (!this.revealed) return;
    this.stopDeciphering();
    this.passwordTarget.textContent = this.mask;
    this.revealed = false;
    this.updateToggle();
  }

  updateToggle() {
    this.passwordTarget.classList.toggle("is-revealed", this.revealed);
    if (!this.hasToggleTarget) return;
    const label = this.revealed ? this.toggleTarget.dataset.hideLabel : this.toggleTarget.dataset.showLabel;
    this.toggleTarget.setAttribute("aria-pressed", String(this.revealed));
    this.toggleTarget.querySelector("i")?.classList.toggle("fa-eye-slash", this.revealed);
    this.toggleTarget.querySelector("i")?.classList.toggle("fa-eye", !this.revealed);
    if (this.hasToggleLabelTarget) this.toggleLabelTarget.textContent = label;
    else this.toggleTarget.setAttribute("aria-label", label);
  }
}
