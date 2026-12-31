import { Controller } from "@hotwired/stimulus";

// Asks before any form that carries data-confirm="Question?".
// Optional: data-confirm-text, data-confirm-action.
export default class extends Controller {
  static targets = ["title", "text", "action"];

  connect() {
    this.onSubmit = (event) => this.intercept(event);
    document.addEventListener("submit", this.onSubmit, true);
  }

  disconnect() {
    document.removeEventListener("submit", this.onSubmit, true);
    if (this.element.open) this.element.close();
  }

  intercept(event) {
    const form = event.target;
    if (!form.dataset?.confirm || form === this.confirmed) return;

    event.preventDefault();
    event.stopPropagation();
    this.form = form;
    this.submitter = event.submitter;
    this.titleTarget.textContent = form.dataset.confirm;
    this.textTarget.textContent = form.dataset.confirmText || "";
    this.textTarget.hidden = !form.dataset.confirmText;
    this.actionTarget.textContent = form.dataset.confirmAction || this.actionTarget.dataset.label;
    this.element.showModal();
  }

  accept() {
    this.confirmed = this.form;
    this.element.close();
    this.form.requestSubmit(this.submitter?.isConnected ? this.submitter : undefined);
    this.confirmed = null;
  }

  cancel() {
    this.element.close();
  }

  backdrop(event) {
    if (event.target === this.element) this.cancel();
  }
}
