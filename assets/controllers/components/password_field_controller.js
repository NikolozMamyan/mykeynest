import { Controller } from "@hotwired/stimulus";
import { takeOver } from "../../lib/handoff.js";
import { generatePassword, passwordLevel, scorePassword } from "../../lib/password.js";

export default class extends Controller {
  static targets = ["input", "toggle", "meter", "text"];
  static values = { levels: Array, about: String, auto: Boolean, handoff: Boolean, shown: { type: Boolean, default: false } };

  connect() {
    if (this.autoValue && this.inputTarget.value === "") this.generate();
    const password = this.handoffValue ? takeOver() : "";
    if (password) {
      this.inputTarget.value = password;
      this.shownValue = true;
    }
    this.update();
  }

  toggle() {
    this.shownValue = !this.shownValue;
    this.inputTarget.focus();
  }

  generate() {
    this.inputTarget.value = generatePassword();
    this.shownValue = true;
    this.inputTarget.dispatchEvent(new Event("input", { bubbles: true }));
  }

  shownValueChanged(shown) {
    this.inputTarget.type = shown ? "text" : "password";
    if (!this.hasToggleTarget) return;
    const { showLabel, hideLabel } = this.toggleTarget.dataset;
    this.toggleTarget.setAttribute("aria-label", shown ? hideLabel : showLabel);
    this.toggleTarget.setAttribute("aria-pressed", String(shown));
    this.toggleTarget.querySelector("i").className = shown ? "far fa-eye-slash" : "far fa-eye";
  }

  update() {
    if (!this.hasMeterTarget) return;
    const password = this.inputTarget.value;
    this.meterTarget.hidden = password === "";
    if (password === "") return;
    const about = this.aboutValue
      ? [...document.querySelectorAll(this.aboutValue)].map((field) => field.value.trim().replace(/^https?:\/\//i, ""))
      : [];
    const level = passwordLevel(scorePassword(password, about));
    this.meterTarget.dataset.level = String(level);
    this.textTarget.textContent = this.levelsValue[level - 1];
  }
}
