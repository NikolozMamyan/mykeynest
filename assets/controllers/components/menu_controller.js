import { Controller } from "@hotwired/stimulus";

// "More" menu. The panel is placed in the window, so a list never cuts it off.
export default class extends Controller {
  static targets = ["button", "panel"];

  connect() {
    this.onPointer = (event) => { if (!this.element.contains(event.target)) this.close(); };
    this.onKey = (event) => this.handleKey(event);
    this.onMove = (event) => { if (event.type === "resize" || !this.panelTarget.contains(event.target)) this.close(); };
  }

  disconnect() {
    this.close();
  }

  toggle() {
    if (this.panelTarget.hidden) this.open();
    else this.close(true);
  }

  open() {
    this.panelTarget.hidden = false;
    this.buttonTarget.setAttribute("aria-expanded", "true");
    this.place();
    document.addEventListener("pointerdown", this.onPointer);
    document.addEventListener("keydown", this.onKey);
    window.addEventListener("scroll", this.onMove, true);
    window.addEventListener("resize", this.onMove);
    this.items()[0]?.focus({ preventScroll: true });
  }

  close(returnFocus = false) {
    if (this.panelTarget.hidden) return;
    this.panelTarget.hidden = true;
    this.buttonTarget.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", this.onPointer);
    document.removeEventListener("keydown", this.onKey);
    window.removeEventListener("scroll", this.onMove, true);
    window.removeEventListener("resize", this.onMove);
    if (returnFocus) this.buttonTarget.focus({ preventScroll: true });
  }

  choose() {
    this.close(true);
  }

  place() {
    const button = this.buttonTarget.getBoundingClientRect();
    // Its size once open: the opening animation starts smaller.
    const { offsetWidth: width, offsetHeight: height } = this.panelTarget;
    const bottomBar = document.getElementById("mobile-bottom-navigation")?.offsetHeight || 0;
    const fitsBelow = button.bottom + height + 12 < window.innerHeight - bottomBar;
    const top = fitsBelow ? button.bottom + 4 : button.top - height - 4;
    const left = Math.min(button.right - width, window.innerWidth - width - 8);
    this.panelTarget.style.top = `${Math.max(8, top)}px`;
    this.panelTarget.style.left = `${Math.max(8, left)}px`;
    this.panelTarget.style.transformOrigin = `calc(100% - 20px) ${fitsBelow ? "0" : "100%"}`;
  }

  items() {
    return [...this.panelTarget.querySelectorAll("a[href], button:not([disabled])")].filter((item) => item.offsetParent !== null);
  }

  handleKey(event) {
    if (event.key === "Escape") {
      event.stopPropagation();
      this.close(true);
      return;
    }
    if (event.key === "Tab") {
      this.close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = this.items();
    const current = items.indexOf(document.activeElement);
    const next = { ArrowDown: (current + 1) % items.length, ArrowUp: (current - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
    items[next]?.focus();
  }
}
