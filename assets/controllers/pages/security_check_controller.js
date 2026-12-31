import { Controller } from "@hotwired/stimulus";
import { smooth } from "../../lib/fluid.js";

const MEMORY = "mykeynest-security-check";
const SCAN = 2600;

/* The first check of a session is shown in full; after a password is changed, the score
   goes from where it was to where it is now. */
export default class extends Controller {
  static targets = ["radar", "gauge", "number", "gain", "kind", "list"];
  static values = { score: Number };

  connect() {
    const before = this.lastScore();
    try {
      window.sessionStorage.setItem(MEMORY, String(this.scoreValue));
    } catch {
      // Private browsing: the check is shown again next time.
    }
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm || !this.hasNumberTarget) return;

    let wait = 400;
    if (before === null) {
      this.radarTarget.classList.add("is-scanning");
      this.count(0, SCAN);
      wait = SCAN;
    } else if (before !== this.scoreValue) {
      this.count(before, 1300);
      this.showGain(this.scoreValue - before);
      wait = 1300;
    }
    this.playKinds(wait);
  }

  disconnect() {
    window.cancelAnimationFrame(this.frame);
    this.timers?.forEach((timer) => window.clearTimeout(timer));
    this.watcher?.disconnect();
  }

  lastScore() {
    try {
      const score = window.sessionStorage.getItem(MEMORY);
      return score === null ? null : Number(score);
    } catch {
      return null;
    }
  }

  forget() {
    window.sessionStorage.removeItem(MEMORY);
  }

  count(from, duration) {
    const start = performance.now();
    const step = (now) => {
      const part = Math.min(1, Math.max(0, now - start) / duration);
      const score = from + (this.scoreValue - from) * (1 - (1 - part) ** 2.4);
      this.numberTarget.textContent = String(Math.round(score));
      this.gaugeTarget.style.strokeDashoffset = String(100 - score);
      if (part < 1) this.frame = window.requestAnimationFrame(step);
    };
    step(start);
  }

  showGain(points) {
    if (points <= 0) return;
    const [one, many] = this.gainTarget.dataset.text.split("|");
    this.gainTarget.textContent = (points === 1 ? one : many).replace("%count%", String(points));
    this.gainTarget.hidden = false;
  }

  // The four scenes play one after the other, once they are on screen.
  playKinds(wait) {
    this.timers = [];
    this.watcher = new IntersectionObserver((entries) => entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
      this.watcher.unobserve(target);
      const delay = wait + this.kindTargets.indexOf(target) * 650;
      this.timers.push(
        window.setTimeout(() => target.classList.add("is-playing"), delay),
        window.setTimeout(() => target.classList.remove("is-playing"), delay + 4600),
      );
    }), { threshold: 0.45 });
    this.kindTargets.forEach((kind) => this.watcher.observe(kind));
  }

  show({ currentTarget }) {
    const wanted = currentTarget.getAttribute("aria-pressed") === "true" ? null : currentTarget.dataset.kind;
    smooth(() => {
      this.kindTargets.forEach((kind) => kind.setAttribute("aria-pressed", String(kind.dataset.kind === wanted)));
      this.listTargets.forEach((list) => {
        list.hidden = wanted !== null && list.dataset.kind !== wanted;
        if (list.tagName === "DETAILS") list.open = list.dataset.kind === wanted;
      });
    });
  }
}
