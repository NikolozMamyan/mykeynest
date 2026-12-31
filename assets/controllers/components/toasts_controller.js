import { Controller } from "@hotwired/stimulus";

export default class extends Controller {
  static targets = ["list", "template"];

  connect() {
    this.timeouts = new Map();
    this.element.querySelectorAll(".toast").forEach((toast) => this.scheduleClose(toast));
  }

  disconnect() {
    this.timeouts.forEach((timeoutId) => window.clearTimeout(timeoutId));
    this.timeouts.clear();
  }

  // window.dispatchEvent(new CustomEvent("mykeynest:toast", { detail: { message, type } }))
  show(event) {
    const { message, type = "success" } = event.detail || {};
    const model = this.templateTargets.find((template) => template.dataset.type === type) || this.templateTargets.at(-1);
    if (!message || !model) return;

    this.listTarget.querySelectorAll(".toast[data-from-script]").forEach((previous) => {
      window.clearTimeout(this.timeouts.get(previous));
      this.timeouts.delete(previous);
      previous.remove();
    });
    const toast = model.content.firstElementChild.cloneNode(true);
    toast.dataset.fromScript = "";
    toast.querySelector(".toast__content").textContent = message;
    this.listTarget.append(toast);
    this.scheduleClose(toast);
  }

  close(event) {
    const toast = event.currentTarget.closest(".toast");
    if (toast) this.hideToast(toast);
  }

  pause(event) {
    window.clearTimeout(this.timeouts.get(event.currentTarget));
  }

  resume(event) {
    this.scheduleClose(event.currentTarget);
  }

  scheduleClose(toast) {
    const duration = Number.parseInt(toast.dataset.duration || "5000", 10);
    window.clearTimeout(this.timeouts.get(toast));
    this.timeouts.set(toast, window.setTimeout(() => this.hideToast(toast), duration));
  }

  hideToast(toast) {
    window.clearTimeout(this.timeouts.get(toast));
    this.timeouts.delete(toast);
    toast.classList.add("is-leaving");
    window.setTimeout(() => toast.remove(), 180);
  }
}
