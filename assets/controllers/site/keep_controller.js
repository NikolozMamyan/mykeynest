import { Controller } from "@hotwired/stimulus";

/* New accounts present themselves one after the other: the ones you keep fly to the nest. */
export default class extends Controller {
  static targets = ["ask", "slot", "status"];
  static values = { said: String };

  connect() { this.turn = 0; }

  async save({ currentTarget }) {
    const card = currentTarget.closest(".keep__ask");
    const slot = this.slotTargets.find((place) => !place.firstElementChild);
    const logo = card.querySelector(".hex");
    const from = logo.getBoundingClientRect();
    const cell = logo.cloneNode(true);
    slot.append(cell);
    const to = cell.getBoundingClientRect();
    this.statusTarget.textContent = this.saidValue.replace("%site%", card.dataset.name);
    this.next("is-kept");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const [x, y, scale] = [from.x + from.width / 2 - to.x - to.width / 2, from.y + from.height / 2 - to.y - to.height / 2, from.width / to.width];
    slot.classList.add("is-flying");
    await cell.animate([
      { transform: `translate(${x}px, ${y}px) scale(${scale})` },
      { transform: `translate(${x * 0.42}px, ${y * 0.74 - 34}px) scale(${scale * 1.12}) rotate(-14deg)`, offset: 0.46 },
      { transform: "none" },
    ], { duration: 760, easing: "cubic-bezier(.5, 0, .2, 1)" }).finished;
    slot.classList.remove("is-flying");
    slot.classList.add("is-lit");
  }

  later() { this.next("is-left"); }

  again() {
    this.slotTargets.forEach((slot) => { slot.replaceChildren(); slot.classList.remove("is-lit"); });
    this.next("is-left");
  }

  next(way) {
    const focused = this.element.contains(document.activeElement);
    const card = this.askTargets[this.turn];
    card.classList.remove("is-open");
    card.classList.add(way);
    card.inert = true;
    // Sites that were left out come back until the nest is full.
    const isFull = this.slotTargets.every((slot) => slot.firstElementChild);
    const kept = new Set(this.slotTargets.map((slot) => slot.firstElementChild?.dataset.brand));
    const last = this.askTargets.length - 1;
    if (isFull) this.turn = last;
    else do { this.turn = (this.turn + 1) % last; } while (kept.has(this.askTargets[this.turn].querySelector(".hex").dataset.brand));
    const coming = this.askTargets[this.turn];
    coming.classList.remove("is-kept", "is-left");
    void coming.offsetWidth;
    coming.classList.add("is-open");
    coming.inert = false;
    if (focused) coming.querySelector("button:last-child").focus({ preventScroll: true });
  }
}
