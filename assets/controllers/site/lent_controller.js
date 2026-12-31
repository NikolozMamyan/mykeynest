import { Controller } from "@hotwired/stimulus";
import { copy } from "./dice.js";

/* What was lent to a guest. The cell that is chosen comes under the dial, and the dial shows the time that is left. */
export default class extends Controller {
  static targets = ["cell", "panel", "look", "pick", "said"];

  connect() { this.show(0); }

  choose({ currentTarget }) { this.show(Number(currentTarget.dataset.at ?? currentTarget.value)); }

  turn({ params }) { this.show(this.at + params.by, params.by); }

  walk(event) {
    const to = { ArrowRight: this.at + 1, ArrowDown: this.at + 1, ArrowLeft: this.at - 1, ArrowUp: this.at - 1, Home: 0, End: this.panelTargets.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    this.show(to, Math.sign(to - this.at));
    this.cellTargets[this.at].focus({ preventScroll: true });
  }

  show(to, way = Math.sign(to - this.at)) {
    const count = this.panelTargets.length;
    const known = this.at !== undefined;
    const before = this.at;
    this.at = (to + count) % count;
    this.element.style.setProperty("--lit", this.panelTargets[this.at].dataset.lit);
    this.cellTargets.forEach((cell, i) => {
      const place = this.place(i, this.at, count);
      cell.style.setProperty("--o", place);
      cell.classList.toggle("is-away", count > 2 && Math.abs(place) > Math.min(2, Math.floor((count - 1) / 2)));
      cell.classList.toggle("is-round", !known || this.place(i, before, count) - place !== this.place(this.at, before, count));
      cell.setAttribute("aria-selected", i === this.at);
      cell.tabIndex = i === this.at ? 0 : -1;
    });
    this.panelTargets.forEach((panel, i) => {
      panel.hidden = i !== this.at;
      if (known) panel.dataset.way = way;
    });
    this.lookTargets.forEach((button) => this.reveal(button, false));
    if (this.hasPickTarget) this.pickTarget.value = this.at;
  }

  // Where a cell stands from the dial, as many on each side.
  place(i, at, count) {
    const after = (i - at + count) % count;
    return after * 2 > count ? after - count : after;
  }

  look({ currentTarget }) { this.reveal(currentTarget, !currentTarget.classList.contains("is-shown")); }

  reveal(button, shown) {
    const field = button.parentElement;
    field.querySelector("[data-password-hidden]").hidden = shown;
    field.querySelector("[data-password-visible]").hidden = !shown;
    button.classList.toggle("is-shown", shown);
    button.ariaLabel = shown ? button.dataset.hide : button.dataset.show;
  }

  async copy({ currentTarget }) {
    const field = currentTarget.parentElement;
    const word = field.querySelector("[data-password-visible]") ?? field.querySelector(".lent__word");
    await copy(word.textContent, word, currentTarget);
    if (currentTarget.classList.contains("is-done")) this.saidTarget.textContent = currentTarget.querySelector("b").textContent;
    else if (word.hidden) this.reveal(field.querySelector(".door__look"), true);
  }
}
