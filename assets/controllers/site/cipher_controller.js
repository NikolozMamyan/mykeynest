import { Controller } from "@hotwired/stimulus";

/* Encrypts what is typed the way the server does (AES-256-GCM: vector, tag, then the text), here in the page. */
export default class extends Controller {
  static targets = ["input", "cell"];

  async connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.key = await window.crypto.subtle?.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    this.crypt();
  }

  async crypt() {
    const text = new TextEncoder().encode(this.inputTarget.value);
    const vector = window.crypto.getRandomValues(new Uint8Array(12));
    const sealed = this.key
      ? new Uint8Array(await window.crypto.subtle.encrypt({ name: "AES-GCM", iv: vector }, this.key, text))
      : window.crypto.getRandomValues(new Uint8Array(text.length + 16));
    const stored = text.length ? [...vector, ...sealed.slice(-16), ...sealed.slice(0, -16)] : [];
    this.show(btoa(String.fromCharCode(...stored)));
  }

  show(letters) {
    this.cellTargets.forEach((cell, index) => {
      const letter = letters[index] || "";
      cell.classList.toggle("is-full", letter !== "");
      cell.textContent = letter;
      if (letter && !this.calm) cell.animate([{ opacity: 0.1, scale: 0.6 }, { opacity: 1, scale: 1 }], { duration: 380, delay: index * 7, fill: "backwards", easing: "cubic-bezier(.3, 1.45, .5, 1)" });
    });
  }
}
