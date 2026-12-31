import { Controller } from "@hotwired/stimulus";

const DAY = 864e5;
const STOP = 88;

/* Half a year of jobs. Time moves on by itself, then by hand: accesses open, then close on their date. */
export default class extends Controller {
  static targets = ["range", "date", "count", "job", "state"];
  static values = { locale: String, texts: Object };

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.show(this.calm ? STOP : 0);
    if (this.calm) return;
    this.watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      this.watcher.disconnect();
      this.start = window.setTimeout(() => this.run(), 500);
    }, { threshold: 0.4 });
    this.watcher.observe(this.element);
  }

  disconnect() { this.hold(); }

  /* ----- By itself ----- */
  run() {
    const began = performance.now();
    const step = (now) => {
      const part = Math.min(1, (now - began) / 5200);
      this.show(STOP * (part < 0.5 ? 2 * part * part : 1 - 2 * (1 - part) ** 2));
      if (part < 1) this.frame = window.requestAnimationFrame(step);
    };
    this.frame = window.requestAnimationFrame(step);
  }

  hold() {
    this.watcher?.disconnect();
    window.clearTimeout(this.start);
    window.cancelAnimationFrame(this.frame);
  }

  /* ----- By hand ----- */
  lead() {
    this.hold();
    this.show(Number(this.rangeTarget.value));
  }

  show(day) {
    const { open, one, soon, until, over } = this.textsValue;
    const part = day / this.rangeTarget.max;
    this.element.style.setProperty("--now", part.toFixed(4));
    this.rangeTarget.value = day;
    this.rangeTarget.style.setProperty("--part", part.toFixed(4));
    this.dateTarget.textContent = this.name(day);
    let accesses = 0;
    this.jobTargets.forEach((job, index) => {
      const [from, to] = [Number(job.dataset.from), Number(job.dataset.to)];
      const state = day < from ? "soon" : day < to ? "open" : "over";
      if (state === "open") accesses += Number(job.dataset.count);
      if (job.dataset.state === state) return;
      job.dataset.state = state;
      this.stateTargets[index].textContent = { soon, open: until, over }[state].replace("%date%", this.name(state === "soon" ? from : to));
    });
    if (accesses === this.accesses) return;
    this.accesses = accesses;
    this.countTarget.textContent = (accesses > 1 ? open : one).replace("%count%", accesses);
  }

  name(day) {
    const words = new Date(Date.UTC(2027, 2, 1) + Math.floor(day) * DAY).toLocaleDateString(this.localeValue, { day: "numeric", month: "long", timeZone: "UTC" });
    return this.localeValue === "fr" ? words.replace(/^1 /, "1er ") : words;
  }
}
