import { Controller } from "@hotwired/stimulus";

/* The extension reads an address letter by letter, then offers the account, or nothing. */
export default class extends Controller {
  static targets = ["link", "line", "offer", "text"];

  disconnect() { window.clearTimeout(this.later); }

  open({ currentTarget: { dataset } }) {
    window.clearTimeout(this.later);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let order = 0;
    this.lineTarget.replaceChildren(...JSON.parse(dataset.parts).flatMap(([text, state]) => [...text].map((letter) => {
      const cell = document.createElement("span");
      cell.className = `is-${state}`;
      cell.style.setProperty("--i", order++);
      cell.textContent = letter;
      return cell;
    })));
    this.element.classList.add("is-reading");
    this.element.classList.remove("is-fake");
    this.later = window.setTimeout(() => {
      this.element.classList.toggle("is-fake", dataset.safe !== "1");
      this.element.classList.remove("is-reading");
      this.textTarget.textContent = dataset.text;
    }, calm ? 0 : order * 26 + 320);
  }
}
