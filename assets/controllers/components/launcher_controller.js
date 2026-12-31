import { Controller } from "@hotwired/stimulus";
import { askExtension, extensionState } from "../../lib/extension.js";
import { say } from "../../lib/vault.js";

// "Open" links. They lead to the website; when the extension is ready it opens
// the page itself and fills in the account.
export default class extends Controller {
  static targets = ["hint", "hintTitle", "hintText", "hintLink", "plain"];
  static values = { userId: Number, messages: Object };

  connect() {
    this.state = "checking";
    if (!window.matchMedia("(min-width: 769px)").matches) return;
    this.onFocus = () => this.detect();
    window.addEventListener("focus", this.onFocus);
    this.detect();
  }

  disconnect() {
    window.clearTimeout(this.retry);
    if (this.onFocus) window.removeEventListener("focus", this.onFocus);
  }

  async detect(attempt = 0) {
    if (this.detecting || this.busy) return;
    window.clearTimeout(this.retry);
    this.detecting = true;
    try {
      this.setState(await extensionState());
    } catch {
      if (!this.element.isConnected) return;
      if (attempt < 2) this.retry = window.setTimeout(() => this.detect(attempt + 1), 600);
      else this.setState("missing");
    } finally {
      this.detecting = false;
    }
  }

  setState(state) {
    this.state = state;
    this.plainTargets.forEach((link) => { link.hidden = state !== "ready"; });
    if (!this.hasHintTarget) return;
    const messages = this.messagesValue;
    const show = Boolean(messages[`${state}_title`]) && !this.wasDismissed(state);
    this.hintTarget.hidden = !show;
    if (!show) return;
    this.hintTitleTarget.textContent = messages[`${state}_title`];
    this.hintTextTarget.textContent = messages[`${state}_text`];
    this.hintLinkTarget.textContent = messages[`${state}_action`];
    this.hintLinkTarget.href = state === "unpaired" ? this.hintLinkTarget.dataset.reconnectUrl : this.hintLinkTarget.dataset.url;
  }

  async open(event) {
    if (this.state !== "ready" || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (this.busy) return;
    this.busy = true;
    const link = event.currentTarget;
    const messages = this.messagesValue;
    say(messages.opening, "info");
    try {
      const response = await askExtension({
        type: "MYKEYNEST_EXTENSION_LAUNCH_CREDENTIAL",
        credentialId: Number(link.dataset.credentialId),
        userId: this.userIdValue,
        url: link.href,
      }, 20000);
      if (response?.ok) {
        say(messages.opened);
        return;
      }
      if (response?.code === "extension_account_mismatch") this.setState("unpaired");
      say(messages[response?.code] || messages.launch_error, "error");
    } catch {
      say(messages.launch_error, "error");
    } finally {
      this.busy = false;
    }
  }

  dismiss() {
    this.hintTarget.hidden = true;
    try { window.localStorage.setItem(this.key(this.state), "1"); } catch { /* Shown again next time. */ }
  }

  wasDismissed(state) {
    try { return window.localStorage.getItem(this.key(state)) === "1"; } catch { return false; }
  }

  key(state) {
    return `mykeynest.extension-hint.${state}.${this.userIdValue}`;
  }
}
