import { Controller } from "@hotwired/stimulus";

export default class extends Controller {
  static targets = ["dialog", "credential", "name", "cell", "email"];

  disconnect() {
    if (this.hasDialogTarget && this.dialogTarget.open) this.dialogTarget.close();
  }

  open(event) {
    const { id, name } = event.params;
    const form = this.dialogTarget.querySelector("form");
    form.reset();
    form.dispatchEvent(new Event("change"));
    this.credentialTarget.value = id;
    this.nameTargets.forEach((element) => { element.textContent = name; });
    const cell = document.querySelector(`[data-cell-of="${id}"] .mk-cell`);
    this.cellTarget.replaceChildren(...(cell ? [cell.cloneNode(true)] : []));
    this.dialogTarget.showModal();
    this.emailTarget.focus();
  }

  close() {
    this.dialogTarget.close();
  }

  backdrop(event) {
    if (event.target === this.dialogTarget) this.close();
  }
}
