import { Controller } from "@hotwired/stimulus";

/* The bar of the public site: sheets that open under their word, one full page on phones,
   and colours that follow what lies behind it. */
export default class extends Controller {
  static targets = ["menu", "burger", "opener"];

  connect() {
    this.mouse = window.matchMedia("(min-width: 1081px) and (hover: hover)");
    this.outside = (event) => { if (!this.element.contains(event.target)) this.closeSheets(); };
    this.key = (event) => { if (event.key === "Escape") this.escape(); };
    this.watch = () => this.watchBackground();
    document.addEventListener("click", this.outside);
    document.addEventListener("keydown", this.key);
    window.addEventListener("resize", this.watch);
    this.watch();
  }

  disconnect() {
    this.eye?.disconnect();
    document.removeEventListener("click", this.outside);
    document.removeEventListener("keydown", this.key);
    window.removeEventListener("resize", this.watch);
  }

  // A thin line at the height of the bar: which dark panels cross it?
  watchBackground() {
    this.eye?.disconnect();
    const line = Math.round(this.element.getBoundingClientRect().top + this.element.offsetHeight / 2);
    const dark = new Set();
    this.eye = new IntersectionObserver((entries) => {
      entries.forEach((entry) => dark[entry.isIntersecting ? "add" : "delete"](entry.target));
      this.element.classList.toggle("is-on-dark", dark.size > 0);
      this.element.classList.toggle("is-on-light", dark.size === 0);
    }, { rootMargin: `-${line}px 0px -${Math.max(0, window.innerHeight - line - 1)}px 0px` });
    document.querySelectorAll(".night").forEach((panel) => this.eye.observe(panel));
    if (!document.querySelector(".night")) this.element.classList.add("is-on-light");
    if (window.innerWidth > 1080 && this.menuOpen) this.toggleMenu();
  }

  /* ----- Sheets ----- */
  enter({ currentTarget, pointerType }) {
    if (!this.mouse.matches || pointerType !== "mouse") return;
    window.clearTimeout(this.leaving);
    this.open(currentTarget.querySelector("button"));
  }

  leave() {
    if (this.mouse.matches) this.leaving = window.setTimeout(() => this.closeSheets(), 180);
  }

  blur({ currentTarget, relatedTarget }) {
    if (relatedTarget && !currentTarget.contains(relatedTarget)) this.closeSheets();
  }

  toggleSheet({ currentTarget, detail }) {
    // The mouse has already opened it: its click must not close it.
    if (currentTarget.getAttribute("aria-expanded") === "true" && !(detail && this.mouse.matches)) this.closeSheets();
    else this.open(currentTarget);
  }

  open(button) {
    this.openerTargets.forEach((other) => other.setAttribute("aria-expanded", String(other === button)));
  }

  closeSheets() {
    window.clearTimeout(this.leaving);
    this.openerTargets.forEach((button) => button.setAttribute("aria-expanded", "false"));
  }

  escape() {
    const open = this.openerTargets.find((button) => button.getAttribute("aria-expanded") === "true");
    this.closeSheets();
    if (this.menuOpen) this.toggleMenu();
    else if (open?.parentElement.contains(document.activeElement)) open.focus();
  }

  /* ----- Phones ----- */
  get menuOpen() { return this.burgerTarget.getAttribute("aria-expanded") === "true"; }

  toggleMenu() {
    const open = !this.menuOpen;
    this.burgerTarget.setAttribute("aria-expanded", String(open));
    this.burgerTarget.setAttribute("aria-label", this.burgerTarget.dataset[open ? "close" : "open"]);
    document.documentElement.classList.toggle("has-menu", open);
    if (open) this.menuTarget.scrollTop = 0;
    else this.burgerTarget.focus();
  }
}
