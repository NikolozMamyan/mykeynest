import { Controller } from "@hotwired/stimulus";

// How long a share lasts. The server reads a Paris date and time in "expires_at".
function parisTime(timestamp) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })
    .format(new Date(timestamp))
    .replace(" ", "T");
}

export default class extends Controller {
  static targets = ["choice", "value", "custom", "date", "unlimited"];

  connect() {
    this.form = this.element.closest("form");
    this.onForm = () => this.update();
    this.form?.addEventListener("submit", this.onForm, true);
    this.form?.addEventListener("change", this.onForm);
    this.dateTarget.min = parisTime(Date.now());
    this.update();
  }

  disconnect() {
    this.form?.removeEventListener("submit", this.onForm, true);
    this.form?.removeEventListener("change", this.onForm);
  }

  update() {
    const choice = this.choiceTargets.find((input) => input.checked)?.value ?? "";
    const custom = choice === "custom";
    this.customTarget.hidden = !custom;
    this.dateTarget.required = custom;
    if (this.hasUnlimitedTarget) this.unlimitedTarget.hidden = choice !== "";
    this.valueTarget.value = custom
      ? this.dateTarget.value
      : choice === "" ? "" : parisTime(Date.now() + Number(choice) * 3600000);
    this.dispatch("change");
  }
}
