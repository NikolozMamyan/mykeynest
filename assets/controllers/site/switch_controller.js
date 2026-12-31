import { Controller } from "@hotwired/stimulus";

/* One button, two states of a scene (.is-on). */
export default class extends Controller {
  static targets = ["button"];

  toggle() {
    const on = this.element.classList.toggle("is-on");
    this.buttonTargets.forEach((button) => button.setAttribute("aria-pressed", String(on)));
  }
}
