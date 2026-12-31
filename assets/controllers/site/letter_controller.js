import { Controller } from "@hotwired/stimulus";

/* The message leaves without changing page: it folds, goes into the envelope and flies off. */
export default class extends Controller {
  static targets = ["place", "form", "submit", "error", "envelope", "sent"];

  async send(event) {
    event.preventDefault();
    if (this.submitTarget.getAttribute("aria-disabled") === "true") return;
    this.wait(true);
    this.errorTarget.hidden = true;
    try {
      const response = await fetch(this.formTarget.action, { method: "POST", body: new FormData(this.formTarget), headers: { Accept: "application/json" } });
      const { error } = await response.json();
      if (error) return this.refuse(error);
      await this.leave();
    } catch {
      // No answer from the server: the form goes the ordinary way.
      this.formTarget.submit();
    } finally {
      this.wait(false);
    }
  }

  wait(waiting) {
    const label = this.submitTarget.querySelector("span");
    this.label ??= label.textContent;
    label.textContent = waiting ? this.submitTarget.dataset.sending : this.label;
    this.submitTarget.setAttribute("aria-disabled", String(waiting));
  }

  refuse(text) {
    this.errorTarget.textContent = text;
    this.errorTarget.hidden = false;
  }

  async leave() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.placeTarget.style.minHeight = `${this.placeTarget.offsetHeight}px`;
    if (!calm) {
      const box = this.formTarget.getBoundingClientRect();
      this.envelopeTarget.removeAttribute("hidden");
      // In the middle of what is on screen, even at the foot of a long letter.
      const top = window.innerHeight / 2 - this.envelopeTarget.getBoundingClientRect().height / 2 - this.placeTarget.getBoundingClientRect().top;
      this.envelopeTarget.style.top = `${Math.max(110, Math.min(top, this.placeTarget.offsetHeight - 200))}px`;
      const to = this.envelopeTarget.getBoundingClientRect();
      const [x, y] = [to.left + to.width / 2 - box.left - box.width / 2, to.top + to.height * 0.3 - box.top - box.height / 2];
      this.formTarget.classList.add("is-folding");
      await this.formTarget.animate([
        { transform: "none", borderRadius: "28px" },
        { transform: `translate(${x}px, ${y - 90}px) scale(${(to.width * 0.856) / box.width}, ${(to.height * 0.84) / box.height})`, borderRadius: "28px", offset: 0.8 },
        { transform: `translate(${x}px, ${y - 90}px) scale(${(to.width * 0.856) / box.width}, ${(to.height * 0.84) / box.height})`, borderRadius: "28px", opacity: 0 },
      ], { duration: 620, easing: "cubic-bezier(.5, 0, .2, 1)" }).finished;
      this.formTarget.hidden = true;
      this.envelopeTarget.classList.add("is-leaving");
      await Promise.all(this.envelopeTarget.getAnimations({ subtree: true }).map((animation) => animation.finished));
      this.envelopeTarget.classList.remove("is-leaving");
      this.envelopeTarget.setAttribute("hidden", "");
      this.formTarget.classList.remove("is-folding");
    }
    this.formTarget.hidden = true;
    this.sentTarget.hidden = false;
    this.sentTarget.focus({ preventScroll: true });
    if (this.sentTarget.getBoundingClientRect().top < 90) this.placeTarget.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  }

  again() {
    this.formTarget.elements.message.value = "";
    this.sentTarget.hidden = true;
    this.formTarget.hidden = false;
    this.placeTarget.style.minHeight = "";
    this.formTarget.elements.message.focus();
  }

  chat() {
    document.querySelector(".support-chat__toggle")?.click();
  }
}
