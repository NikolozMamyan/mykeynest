import { Controller } from "@hotwired/stimulus";

/* The door answers the form: each sign of the password wakes one cell up and turns the dial.
   Nothing that is typed leaves the page from here. */
export default class extends Controller {
  static targets = ["cell", "password", "again", "hint"];
  static values = { language: String };

  connect() {
    this.back = ({ persisted }) => persisted && this.rest();
    window.addEventListener("pageshow", this.back);
    if (this.hasPasswordTarget) this.type();
  }

  disconnect() {
    window.removeEventListener("pageshow", this.back);
  }

  /* ----- The password ----- */
  get length() { return [...this.passwordTarget.value].length; }

  type(event) {
    const least = this.hasHintTarget ? this.passwordTarget.minLength : 12;
    const lit = Math.min(12, (this.length * 12) / least);
    this.element.style.setProperty("--lit", lit);
    this.element.style.setProperty("--turn", (this.turn = (this.turn ?? -1) + 1));
    this.cellTargets.forEach((cell, index) => cell.classList.toggle("is-on", index < Math.round(lit)));
    if (event && this.element.dataset.state === "error") this.element.dataset.state = "";
    if (event) this.drawn = false;
    this.tell();
  }

  // Words known by everyone are only looked for once a password is being chosen.
  async prepare() {
    this.measure ??= (await import("./strength.js")).measure;
    this.tell();
  }

  tell() {
    if (!this.hasHintTarget) return;
    const words = JSON.parse(this.hintTarget.dataset.words);
    const left = this.passwordTarget.minLength - this.length;
    let said = "start";
    if (this.drawn) said = "drawn";
    else if (this.length && left > 0) said = left === 1 ? "one" : "left";
    else if (this.length) said = this.measure?.(this.passwordTarget.value).bits < 45 ? "weak" : "good";
    if (this.hasAgainTarget) {
      const differ = this.againTarget.value !== "" && this.againTarget.value !== this.passwordTarget.value;
      this.againTarget.setCustomValidity(differ ? words.differ : "");
      if (left <= 0 && differ) said = "differ";
      else if (said === "good" && this.againTarget.value) said = "same";
    }
    this.hintTarget.dataset.level = said;
    this.hintTarget.textContent = words[said].replace("%n%", left);
    if (said !== "drawn") return;
    const phrase = document.createElement("strong");
    phrase.className = "door__phrase";
    phrase.textContent = this.passwordTarget.value;
    this.hintTarget.prepend(phrase);
  }

  // Five short words drawn here, and a number: easy to remember, long to guess.
  async propose() {
    const [{ below, pick }, list] = await Promise.all([
      import("./dice.js"),
      this.languageValue === "en" ? import("./words/en.js") : import("./words/fr.js"),
    ]);
    const short = list.default.filter((word) => word.length < 7);
    const words = new Set();
    while (words.size < 5) words.add(pick(short));
    this.passwordTarget.value = `${[...words].join("-")}-${10 + below(90)}`;
    if (this.hasAgainTarget) this.againTarget.value = this.passwordTarget.value;
    this.drawn = true;
    this.type();
  }

  look({ currentTarget }) {
    const field = document.getElementById(currentTarget.getAttribute("aria-controls"));
    this.show(field, field.type === "password");
  }

  show(field, shown) {
    const button = this.element.querySelector(`[aria-controls="${field.id}"]`);
    field.type = shown ? "text" : "password";
    button.setAttribute("aria-label", shown ? button.dataset.hide : button.dataset.show);
    button.classList.toggle("is-shown", shown);
  }

  /* ----- The door ----- */
  // A form that leaves for the next page: the light runs around the dial until it is there.
  leave({ target }) {
    this.element.dataset.state = "busy";
    target.setAttribute("aria-busy", "true");
    target.querySelectorAll('[type="submit"]').forEach((button) => { button.disabled = true; });
  }

  // Back from the next page: everything can be pressed again.
  rest() {
    this.element.dataset.state = "";
    this.element.querySelectorAll('form[aria-busy="true"]').forEach((form) => {
      form.removeAttribute("aria-busy");
      form.querySelectorAll('[type="submit"]').forEach((button) => { button.disabled = false; });
    });
  }
}
