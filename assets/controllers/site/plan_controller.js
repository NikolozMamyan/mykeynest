import { Controller } from "@hotwired/stimulus";

const PLACE = "mykeynest-plan";

/* The month to tick off. What is done stays in this browser, and the page prints as a list or as the emergency sheet. */
export default class extends Controller {
  static targets = ["box", "cell", "end", "count", "left", "reset"];
  static values = { texts: Object };

  connect() {
    if (!this.hasCountTarget) return;
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let done = [];
    try { done = JSON.parse(localStorage.getItem(PLACE)) ?? []; } catch { /* Private browsing: the list still works. */ }
    this.boxTargets.forEach((box) => { box.checked = done.includes(box.value); });
    this.show();
  }

  tick({ currentTarget }) {
    if (currentTarget.checked) this.carry(currentTarget);
    this.keep();
    this.show();
  }

  reset() {
    this.boxTargets.forEach((box) => { box.checked = false; });
    this.keep();
    this.show();
    this.boxTargets[0].focus();
  }

  keep() {
    try { localStorage.setItem(PLACE, JSON.stringify(this.boxTargets.filter((box) => box.checked).map((box) => box.value))); } catch { /* Same as above. */ }
  }

  show() {
    const done = this.boxTargets.filter((box) => box.checked);
    this.cellTargets.forEach((cell) => cell.classList.toggle("is-done", done.some((box) => box.value === cell.dataset.thing)));
    this.endTarget.classList.toggle("is-done", done.length === this.boxTargets.length);
    this.countTarget.textContent = done.length;
    this.resetTarget.hidden = done.length === 0;

    const left = this.boxTargets.filter((box) => !box.checked).reduce((sum, box) => sum + Number(box.dataset.minutes), 0);
    const { hour, minutes, left: text, over } = this.textsValue;
    const time = left >= 60 ? hour.replace("%hours%", Math.floor(left / 60)).replace("%minutes%", String(left % 60).padStart(2, "0")) : minutes.replace("%count%", left);
    this.leftTarget.textContent = left ? text.replace("%time%", time) : over;
  }

  // A drop of honey goes from the box to its day.
  carry(box) {
    const cell = this.cellTargets.find((one) => one.dataset.thing === box.value);
    const [from, to] = [box.nextElementSibling.firstElementChild, cell].map((one) => one.getBoundingClientRect());
    if (this.calm || to.bottom < 0 || to.top > window.innerHeight) return;
    const drop = document.createElement("i");
    drop.className = "month__drop";
    document.body.append(drop);
    const [x, y] = [to.left + to.width / 2 - from.left - from.width / 2, to.top + to.height / 2 - from.top - from.height / 2];
    Object.assign(drop.style, { left: `${from.left + from.width / 2}px`, top: `${from.top + from.height / 2}px` });
    cell.classList.add("is-awaited");
    drop.animate([
      { transform: "translate(-50%, -50%) scale(1)" },
      { transform: `translate(calc(-50% + ${x * 0.45}px), calc(-50% + ${y * 0.45 - 70}px)) scale(1.5)`, offset: 0.45 },
      { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(1)` },
    ], { duration: 560, easing: "cubic-bezier(.45, 0, .35, 1)" }).finished.finally(() => {
      drop.remove();
      cell.classList.remove("is-awaited");
    });
  }

  print({ params: { what } }) {
    document.documentElement.dataset.print = what;
    window.addEventListener("afterprint", () => delete document.documentElement.dataset.print, { once: true });
    window.print();
  }
}
