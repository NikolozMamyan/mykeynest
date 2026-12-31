import { Controller } from "@hotwired/stimulus";
import { measure, time } from "./strength.js";

/* A password is cut into the pieces an attacker would try, and the wall stands or falls. Nothing leaves the page. */
export default class extends Controller {
  static targets = ["input", "sample", "eye", "pieces", "time", "rate", "advice"];
  static values = { language: String, texts: Object };

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.words = [];
    // Words of both languages: people mix them.
    Promise.all([import("./words/fr.js"), import("./words/en.js")]).then((lists) => {
      this.words = [...new Set(lists.flatMap((list) => list.default))];
      this.read();
    });
    this.read();
    // Shown once by itself, unless someone is already typing.
    this.watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      this.watcher.disconnect();
      if (!this.inputTarget.value) this.write(this.sampleTarget);
    }, { threshold: 0.5 });
    this.watcher.observe(this.element);
  }

  disconnect() {
    this.watcher.disconnect();
    window.clearTimeout(this.typing);
  }

  /* ----- What the person does ----- */
  look() {
    const hidden = this.inputTarget.type === "password";
    this.inputTarget.type = hidden ? "text" : "password";
    this.eyeTarget.setAttribute("aria-pressed", String(hidden));
    this.eyeTarget.querySelector("span").textContent = this.textsValue[hidden ? "hide" : "show"];
    this.read();
  }

  sample({ currentTarget }) {
    this.watcher.disconnect();
    this.write(currentTarget);
  }

  // A sample is typed in the open, one letter after the other.
  write({ textContent }) {
    window.clearTimeout(this.typing);
    if (this.inputTarget.type === "password") this.look();
    const text = textContent.trim();
    this.isSample = true;
    const type = (length) => {
      this.inputTarget.value = text.slice(0, length);
      this.read();
      if (length < text.length) this.typing = window.setTimeout(() => type(length + 1), 65);
    };
    type(this.calm ? text.length : 1);
  }

  // The sample leaves the field to the person, and what they type is hidden.
  enter() {
    this.watcher.disconnect();
    if (!this.isSample) return;
    window.clearTimeout(this.typing);
    this.isSample = false;
    this.inputTarget.value = "";
    if (this.inputTarget.type === "text") this.look();
    else this.read();
  }

  type() {
    window.clearTimeout(this.typing);
    this.isSample = false;
    this.read();
  }

  /* ----- What it is worth ----- */
  read() {
    const password = this.inputTarget.value;
    const { bits, pieces, single } = measure(password, this.words);
    const level = !password ? "" : bits < 50 ? 0 : bits < 72 ? 1 : 2;
    this.element.dataset.level = level;
    this.element.style.setProperty("--left", password ? Math.min(1, Math.max(0.04, bits / 92)).toFixed(3) : 0);
    this.timeTarget.textContent = password ? this.words_(time(bits)) : "";
    this.rateTarget.hidden = !password;
    this.show(pieces, password.length);
    const { weak, fair, good, empty } = this.textsValue;
    this.adviceTarget.textContent = !password ? empty : [weak, fair.replace("%time%", this.words_(time(bits + 4 * Math.max(single, 5.5))).toLocaleLowerCase(this.languageValue)), good][level];
  }

  words_({ unit, count }) {
    const text = this.textsValue.time[unit];
    if (unit === "now" || unit === "universe") return text;
    const number = unit === "years"
      ? new Intl.NumberFormat(this.languageValue, { notation: "compact", compactDisplay: "long", maximumSignificantDigits: 2 }).format(count)
      : new Intl.NumberFormat(this.languageValue, { maximumSignificantDigits: 2 }).format(count);
    const [one, many] = text.split("|");
    return (many && Math.floor(count) > 1 ? many : one).replace("%count%", number);
  }

  // The pieces stay in place while one types: only what changed moves.
  show(pieces, length) {
    const hidden = this.inputTarget.type === "password";
    pieces.forEach(({ kind, text }, index) => {
      let piece = this.piecesTarget.children[index];
      if (!piece) {
        piece = document.createElement("li");
        piece.append(document.createElement("b"), document.createElement("small"));
        this.piecesTarget.append(piece);
      }
      if (piece.dataset.kind !== kind && !this.calm) piece.animate([{ translate: "0 -14px", rotate: "-4deg" }, { translate: "0 0", rotate: "0deg" }], { duration: 420, easing: "cubic-bezier(.34, 1.56, .64, 1)" });
      piece.dataset.kind = kind;
      piece.firstChild.textContent = hidden ? "•".repeat([...text].length) : text;
      piece.lastChild.textContent = this.textsValue.piece[kind === "free" && pieces.length === 1 && length < 12 ? "short" : kind];
    });
    while (this.piecesTarget.children.length > pieces.length) this.piecesTarget.lastChild.remove();
  }
}
