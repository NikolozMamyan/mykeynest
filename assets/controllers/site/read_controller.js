import { Controller } from "@hotwired/stimulus";

/* While an article is read, the thread of its table of contents fills up from one cell to the next. */
export default class extends Controller {
  static targets = ["thread", "link", "text"];

  connect() {
    this.parts = this.linkTargets.map((link) => document.getElementById(link.hash.slice(1)));
    this.follow = () => { this.frame ??= requestAnimationFrame(() => this.draw()); };
    window.addEventListener("scroll", this.follow, { passive: true });
    window.addEventListener("resize", this.follow);
    this.draw();
  }

  disconnect() {
    window.removeEventListener("scroll", this.follow);
    window.removeEventListener("resize", this.follow);
    cancelAnimationFrame(this.frame);
  }

  draw() {
    this.frame = null;
    const line = window.innerHeight * 0.34;
    const tops = this.parts.map((part) => part.getBoundingClientRect().top);
    tops.push(this.textTarget.getBoundingClientRect().bottom);
    const at = tops.slice(0, -1).findLastIndex((top) => top <= line);
    this.linkTargets.forEach((link, i) => {
      link.classList.toggle("is-read", i < at);
      if (i === at) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    const spots = this.linkTargets.map((link) => link.parentElement.offsetTop - this.linkTargets[0].parentElement.offsetTop);
    const last = spots.length - 1;
    const share = at < 0 ? 0 : Math.min(1, Math.max(0, (line - tops[at]) / (tops[at + 1] - tops[at])));
    this.threadTarget.style.setProperty("--thread", `${spots[last]}px`);
    this.threadTarget.style.setProperty("--read", `${at < 0 ? 0 : spots[at] + share * ((spots[at + 1] ?? spots[at]) - spots[at])}px`);
  }
}
