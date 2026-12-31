import { Controller } from "@hotwired/stimulus";
import { below, copy, judge, pick } from "./dice.js";

/* Draws words in the page. Touching one changes that one only; nothing is sent. */
export default class extends Controller {
  static targets = ["output", "length", "count", "separator", "capital", "number", "copy", "meter", "verdict"];
  static values = { language: String, count: String, change: String, verdicts: Array };

  async connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const list = this.languageValue === "en" ? await import("./words/en.js") : await import("./words/fr.js");
    this.list = list.default;
    this.words = [];
    this.resize();
  }

  /* ----- What the person asks for ----- */
  again() {
    this.words = [];
    this.resize();
  }

  // A longer phrase keeps the words already there.
  resize() {
    if (!this.list) return;
    const length = Number(this.lengthTarget.value);
    const known = this.words.length;
    this.words.length = Math.min(known, length);
    while (this.words.length < length) this.words.push(this.draw());
    if (!known) this.end = 10 + below(90);
    this.countTarget.textContent = this.countValue.replace("%count%", length);
    this.lengthTarget.style.setProperty("--part", (length - this.lengthTarget.min) / (this.lengthTarget.max - this.lengthTarget.min));
    this.write(known);
  }

  change({ currentTarget }) {
    const index = Number(currentTarget.dataset.index);
    if (Number.isNaN(index)) this.end = 10 + below(90);
    else this.words[index] = this.draw();
    this.write(null, index);
    this.outputTarget.querySelector(`[data-index="${currentTarget.dataset.index}"]`).focus({ preventScroll: true });
  }

  dress() { this.write(null); }

  draw() {
    const word = pick(this.list);
    return this.words.includes(word) ? this.draw() : word;
  }

  /* ----- The words, one tile each ----- */
  get between() { return this.separatorTargets.find((choice) => choice.checked).value; }

  // from: the tiles from this one on turn over. only: that one alone does.
  write(from, only) {
    const between = this.between;
    const parts = this.words.map((word) => (this.capitalTarget.checked ? word[0].toUpperCase() + word.slice(1) : word));
    if (this.numberTarget.checked) parts.push(String(this.end));
    this.phrase = parts.join(between);
    this.outputTarget.replaceChildren(...parts.map((part, index) => {
      const group = document.createElement("span");
      const tile = document.createElement("button");
      const isNumber = index === this.words.length;
      Object.assign(tile, { type: "button", textContent: part, className: isNumber ? "phrase__word is-number" : "phrase__word" });
      tile.dataset.index = isNumber ? "end" : index;
      tile.dataset.action = "phrase#change";
      tile.setAttribute("aria-label", this.changeValue.replace("%word%", part));
      const turns = only === undefined ? from !== null && index >= from : tile.dataset.index === String(Number.isNaN(only) ? "end" : only);
      if (turns && !this.calm) tile.animate([{ rotate: "x -92deg", opacity: 0 }, { rotate: "x 14deg", opacity: 1, offset: 0.7 }, { rotate: "x 0deg" }], { duration: 480, delay: only === undefined ? (index - from) * 55 : 0, easing: "ease-out", fill: "backwards" });
      group.append(tile);
      if (index === parts.length - 1 || !between.trim()) return group;
      const mark = document.createElement("i");
      mark.textContent = between;
      mark.setAttribute("aria-hidden", "true");
      group.append(mark);
      return group;
    }));
    judge(this.words.length * Math.log2(this.list.length) + (this.numberTarget.checked ? Math.log2(90) : 0), this.meterTarget, this.verdictTarget, this.verdictsValue);
  }

  copy() { copy(this.phrase, this.outputTarget, this.copyTarget); }
}
