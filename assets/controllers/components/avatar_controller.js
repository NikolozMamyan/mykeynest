import { Controller } from "@hotwired/stimulus";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_SIZE = 2 * 1024 * 1024;

// Profile photo: shown at once, then sent.
export default class extends Controller {
  static targets = ["input", "button", "photo", "error"];
  static values = { tooLarge: String, wrongType: String };

  pick() {
    this.inputTarget.click();
  }

  send() {
    const file = this.inputTarget.files?.[0];
    if (!file) return;

    const error = !TYPES.includes(file.type) ? this.wrongTypeValue : file.size > MAX_SIZE ? this.tooLargeValue : "";
    this.errorTarget.textContent = error;
    this.errorTarget.hidden = !error;
    if (error) {
      this.inputTarget.value = "";
      return;
    }

    const image = document.createElement("img");
    image.className = "mk-person";
    image.alt = "";
    image.src = URL.createObjectURL(file);
    this.previous = [...this.photoTarget.childNodes];
    this.photoTarget.replaceChildren(image);
    this.buttonTarget.disabled = true;
    this.element.requestSubmit();
  }

  answered({ detail }) {
    if (detail.success) return;
    this.photoTarget.replaceChildren(...this.previous);
    this.inputTarget.value = "";
    this.buttonTarget.disabled = false;
  }
}
