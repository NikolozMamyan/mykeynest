import { Controller } from "@hotwired/stimulus";

// "Share access" page: says in one sentence what the person will be able to do,
// before anything is sent.
export default class extends Controller {
  static targets = ["email", "item", "error", "sentence", "end", "to", "subject", "gifts"];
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

    this.draw(items);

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

  // The e-mail as the person will see it.
  draw(items) {
    const texts = this.textsValue;
    this.toTarget.textContent = texts.to.replace("%email%", () => this.emailTarget.value.trim() || this.emailTarget.placeholder);
    this.subjectTarget.textContent = (items.length > 1 ? texts.lends_many : texts.lends_one).replace("%count%", items.length).replace("@", "@\u200b");
    const rows = items.slice(0, 3).map((item) => {
      const known = [...this.giftsTarget.children].find((old) => old.item === item);
      if (known) return known;
      const row = document.createElement("li");
      row.item = item;
      row.append(item.querySelector(".mk-cell").cloneNode(true), item.dataset.name);
      return row;
    });
    if (items.length > 3) {
      const more = document.createElement("li");
      more.className = "share-mail__more";
      more.textContent = texts.more.replace("%count%", items.length - 3);
      rows.push(more);
    }
    if (!rows.length) rows.push(Object.assign(document.createElement("li"), { className: "share-mail__blank" }));
    this.giftsTarget.replaceChildren(...rows);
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
