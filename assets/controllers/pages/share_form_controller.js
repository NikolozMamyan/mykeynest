import { Controller } from "@hotwired/stimulus";

// "Share access" page: says in one sentence what the person will be able to do,
// before anything is sent.
export default class extends Controller {
  static targets = ["email", "item", "error", "cells", "sentence", "end"];
  static values = { texts: Object };

  connect() {
    this.language = document.documentElement.lang || "fr";
    this.update();
  }

  get chosen() {
    return this.itemTargets.filter((item) => item.querySelector("input").checked);
  }

  update() {
    const items = this.chosen;
    const texts = this.textsValue;
    if (items.length) this.errorTarget.hidden = true;

    this.cellsTarget.replaceChildren(...items.slice(0, 8).map((item) => item.querySelector(".mk-cell").cloneNode(true)));

    if (!items.length) {
      this.sentenceTarget.textContent = texts.start;
      this.endTarget.textContent = "";
      return;
    }

    const names = new Intl.ListFormat(this.language, { type: "conjunction" }).format(items.map((item) => item.dataset.name));
    const reveal = this.element.querySelector("[name=can_reveal_password]:checked")?.value === "1";
    this.sentenceTarget.textContent = (reveal ? texts.reveal : texts.connect)
      .replace("%person%", () => this.emailTarget.value.trim().replace("@", "@\u200b") || texts.someone)
      .replace("%items%", () => names);
    this.endTarget.textContent = this.endText(this.element.elements.expires_at?.value);
  }

  // The field holds a Paris date and time without a zone, so it is read and shown as is.
  endText(value) {
    if (!value) return this.textsValue.no_end;
    const date = new Intl.DateTimeFormat(this.language, { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(new Date(`${value}:00Z`));
    return this.textsValue.until.replace("%date%", () => date);
  }

  check(event) {
    if (this.chosen.length) return;
    event.preventDefault();
    this.errorTarget.hidden = false;
    this.itemTargets.find((item) => !item.hidden)?.querySelector("input").focus();
  }
}
