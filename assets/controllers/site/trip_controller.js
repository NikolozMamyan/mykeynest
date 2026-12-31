import { Controller } from "@hotwired/stimulus";

/* A password travels: browser, server, database. What it becomes is worked out by the cipher controller,
   told when it gets there. */
export default class extends Controller {
  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      this.watcher.disconnect();
      this.go();
    }, { threshold: 0.4 });
    this.watcher.observe(this.element);
  }

  disconnect() {
    this.watcher.disconnect();
    window.clearTimeout(this.timer);
  }

  go() {
    window.clearTimeout(this.timer);
    this.element.classList.remove("is-going");
    void this.element.offsetWidth;
    this.element.classList.add("is-going");
    this.timer = window.setTimeout(() => this.dispatch("arrived"), this.calm ? 0 : 1750);
  }
}
