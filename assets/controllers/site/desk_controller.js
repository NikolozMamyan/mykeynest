import { Controller } from "@hotwired/stimulus";

/* On one side what you decide, on the other what the person sees. Nothing leaves the page. */
export default class extends Controller {
  static targets = ["who", "can", "for", "face", "faces", "their", "secret", "hidden", "reveal", "end", "signin", "over"];
  static values = { locale: String };

  connect() { this.show(); }

  disconnect() { window.clearTimeout(this.later); }

  chosen(targets) { return targets.find((input) => input.checked); }

  change({ currentTarget }) {
    this.element.classList.remove("is-taken");
    this.show();
    // The line that has just changed is lit.
    const line = { who: this.theirTarget.parentElement, can: this.secretTarget.parentElement, for: this.endTarget.parentElement }[currentTarget.name];
    line.classList.remove("is-new");
    void line.offsetWidth;
    line.classList.add("is-new");
  }

  show() {
    const { value: who, dataset: { name } } = this.chosen(this.whoTargets);
    const canSee = this.chosen(this.canTargets).value === "reveal";
    const days = Number(this.chosen(this.forTargets).value);
    this.faceTarget.replaceChildren(this.facesTarget.content.querySelector(`[data-who="${who}"]`).firstElementChild.cloneNode(true));
    this.theirTarget.textContent = this.theirTarget.dataset.text.replace("%name%", name);
    this.overTarget.textContent = this.overTarget.dataset.text.replace("%name%", name);
    this.hiddenTarget.hidden = canSee;
    this.revealTarget.hidden = !canSee;
    this.uncover(false);
    this.endTarget.textContent = days ? this.endTarget.dataset.until.replace("%date%", this.date(days)) : this.endTarget.dataset.none;
    this.signinTarget.classList.remove("is-done");
  }

  date(days) {
    return new Date(Date.now() + days * 864e5).toLocaleString(this.localeValue, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  }

  reveal() { this.uncover(!this.uncovered); }

  uncover(state) {
    this.uncovered = state;
    this.secretTarget.textContent = state ? this.secretTarget.dataset.secret : "•".repeat(13);
    this.revealTarget.lastElementChild.textContent = this.revealTarget.dataset[state ? "hide" : "show"];
  }

  signin() {
    window.clearTimeout(this.later);
    this.signinTarget.classList.add("is-done");
    this.later = window.setTimeout(() => this.signinTarget.classList.remove("is-done"), 2600);
  }

  take() {
    this.uncover(false);
    this.element.classList.toggle("is-taken");
  }
}
