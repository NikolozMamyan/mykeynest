import { Controller } from "@hotwired/stimulus";
import { below, copy, judge, pick } from "./dice.js";

const KINDS = {
  lower: ["abcdefghijklmnopqrstuvwxyz", /[lo]/g],
  upper: ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", /[IO]/g],
  digits: ["0123456789", /[01]/g],
  symbols: ["!#$%&*+-=?@_.:;", /[.:;]/g],
};

/* Makes passwords in the page. The same rules as the generator of the app; nothing is sent. */
export default class extends Controller {
  static targets = ["output", "length", "count", "kind", "clear", "copy", "meter", "verdict"];
  static values = { count: String, verdicts: Array };

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.make();
  }

  disconnect() { window.cancelAnimationFrame(this.frame); }

  get kinds() {
    const names = this.hasKindTarget ? this.kindTargets.filter((box) => box.checked).map((box) => box.value) : Object.keys(KINDS);
    const clear = this.hasClearTarget && this.clearTarget.checked;
    return names.map((name) => (clear ? KINDS[name][0].replace(KINDS[name][1], "") : KINDS[name][0]));
  }

  // One kind of character has to stay.
  choose({ currentTarget }) {
    if (!this.kindTargets.some((box) => box.checked)) currentTarget.checked = true;
    this.make();
  }

  make() {
    const kinds = this.kinds;
    const all = kinds.join("");
    const length = Number(this.lengthTarget.value);
    const letters = kinds.map(pick);
    while (letters.length < length) letters.push(pick(all));
    for (let i = letters.length - 1; i > 0; i -= 1) {
      const j = below(i + 1);
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    this.password = letters.join("");
    judge(length * Math.log2(all.length), this.meterTarget, this.verdictTarget, this.verdictsValue);
    this.countTarget.textContent = this.countValue.replace("%count%", length);
    this.lengthTarget.style.setProperty("--part", (length - this.lengthTarget.min) / (this.lengthTarget.max - this.lengthTarget.min));
    this.roll(all);
  }

  /* Letters turn, then stop one after the other. */
  roll(all) {
    window.cancelAnimationFrame(this.frame);
    const began = performance.now();
    const length = this.calm ? 0 : 420;
    const turn = () => {
      const still = length ? Math.floor(((performance.now() - began) / length) * this.password.length) : this.password.length;
      this.outputTarget.replaceChildren(...[...this.password].map((letter, index) => {
        const part = document.createElement("span");
        part.textContent = index < still ? letter : all[Math.floor(Math.random() * all.length)];
        if (/\d/.test(part.textContent)) part.className = "is-digit";
        else if (/[^a-z]/i.test(part.textContent)) part.className = "is-symbol";
        return part;
      }));
      if (still < this.password.length) this.frame = window.requestAnimationFrame(turn);
    };
    turn();
  }

  copy() { copy(this.password, this.outputTarget, this.copyTarget); }
}
