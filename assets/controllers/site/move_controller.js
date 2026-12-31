import { Controller } from "@hotwired/stimulus";

const SPRING = "cubic-bezier(.34, 1.56, .64, 1)";
const STRIPS = 9;

/* Passwords move house: the file leaves the old tool, its lines reach the nest, then the file is shredded.
   An address such as /changer-de-gestionnaire#lastpass opens on that tool. */
export default class extends Controller {
  static targets = ["guide", "step", "scene", "from", "file", "line"];

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.cells = [...this.sceneTarget.querySelectorAll(".move__nest .hex")];
    this.follow = () => this.arrive();
    window.addEventListener("hashchange", this.follow);
    this.arrive();
    if (this.calm) return;
    this.watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      this.watcher.disconnect();
      this.play();
    }, { threshold: 0.45 });
    this.watcher.observe(this.sceneTarget);
    this.sceneTarget.classList.add("is-empty");
  }

  disconnect() {
    window.removeEventListener("hashchange", this.follow);
    this.watcher?.disconnect();
    this.stop();
  }

  arrive() {
    const source = this.element.querySelector(`input[value="${CSS.escape(window.location.hash.slice(1))}"]`);
    if (!source) return;
    source.checked = true;
    this.show(source);
    this.element.scrollIntoView({ block: "start" });
  }

  choose({ currentTarget }) {
    this.show(currentTarget);
    window.history.replaceState(window.history.state, "", `#${currentTarget.value}`);
    this.watcher?.disconnect();
    if (!this.calm) this.play();
  }

  show(source) {
    const brand = source.parentElement.querySelector(".hex").dataset.brand;
    this.guideTargets.forEach((guide) => { guide.hidden = guide.id !== source.value; });
    const logo = this.fromTarget.querySelector(".hex");
    logo.dataset.brand = brand;
    logo.querySelector("use").setAttribute("href", `#b-${brand}`);
  }

  /* ----- The move ----- */
  async play() {
    this.stop();
    const turn = {};
    this.turn = turn;
    const wait = (delay) => new Promise((done, fail) => { this.timer = window.setTimeout(() => (this.turn === turn ? done() : fail(turn)), delay); });
    const { width } = this.sceneTarget.getBoundingClientRect();
    try {
      this.sceneTarget.classList.add("is-empty");
      this.say(0);
      this.fromTarget.animate([{ scale: 0.5, rotate: "-24deg" }, { scale: 1, rotate: "0deg" }], { duration: 600, easing: SPRING });
      await wait(1100);
      this.say(1);
      this.sceneTarget.classList.add("has-file");
      this.fileTarget.animate([
        { translate: `${-width * 0.13}px ${-width * 0.2}px`, scale: 0.16, rotate: "-26deg", opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { translate: "0 0", scale: 1, rotate: "0deg", opacity: 1 },
      ], { duration: 760, easing: "cubic-bezier(.2, .9, .3, 1.08)" });
      await wait(1300);
      this.say(2);
      for (const [index, line] of this.lineTargets.entries()) {
        line.classList.add("is-read");
        this.fly(line.querySelector(".hex"), this.cells[index], width);
        await wait(270);
      }
      await wait(900);
      this.say(3);
      this.shred(width);
      await wait(1500);
      this.say(-1);
    } catch (reason) {
      if (reason !== turn) throw reason;
    }
  }

  stop() {
    this.turn = null;
    window.clearTimeout(this.timer);
    this.sceneTarget.querySelectorAll(".move__strip").forEach((strip) => strip.remove());
    this.sceneTarget.getAnimations({ subtree: true }).forEach((animation) => { if (!(animation instanceof CSSTransition)) animation.cancel(); });
    this.sceneTarget.classList.remove("has-file");
    [...this.cells, ...this.lineTargets].forEach((element) => element.classList.remove("is-in", "is-read"));
    this.say(-1);
  }

  // The steps that can be seen, in their order.
  say(now) {
    this.stepTargets.filter((step) => !step.closest("[hidden]")).forEach((step, index) => step.classList.toggle("is-now", index === now));
  }

  // The logo leaves its line and lands in its cell.
  fly(from, cell, width) {
    const [start, end] = [from.getBoundingClientRect(), cell.getBoundingClientRect()];
    const x = start.left + start.width / 2 - end.left - end.width / 2;
    const y = start.top + start.height / 2 - end.top - end.height / 2;
    cell.classList.add("is-in");
    cell.animate([
      { translate: `${x}px ${y}px`, scale: start.width / end.width },
      { translate: `${x * 0.42}px ${y * 0.5 - width * 0.07}px`, scale: 0.72, offset: 0.5 },
      { translate: "0 0", scale: 1 },
    ], { duration: 640, easing: "cubic-bezier(.4, .1, .3, 1)" }).finished
      .then(() => cell.animate([{ scale: 1.22 }, { scale: 1 }], { duration: 420, easing: SPRING }), () => {});
  }

  shred(width) {
    for (let i = 0; i < STRIPS; i += 1) {
      const strip = this.fileTarget.cloneNode(true);
      strip.removeAttribute("data-move-target");
      strip.querySelectorAll("[data-move-target]").forEach((line) => line.removeAttribute("data-move-target"));
      strip.classList.add("move__strip");
      strip.style.clipPath = `inset(0 ${100 - ((i + 1) * 100) / STRIPS}% 0 ${(i * 100) / STRIPS}%)`;
      this.sceneTarget.append(strip);
      const side = i - (STRIPS - 1) / 2;
      strip.animate([
        { translate: "0 0", rotate: "0deg", opacity: 1 },
        { translate: `${side * width * 0.006}px 0`, rotate: "0deg", opacity: 1, offset: 0.28 },
        { translate: `${side * width * 0.02}px ${width * (0.3 + 0.05 * ((i * 5) % 4))}px`, rotate: `${side * 4}deg`, opacity: 0 },
      ], { duration: 1150 + 60 * ((i * 7) % 5), easing: "cubic-bezier(.5, 0, .9, .6)", fill: "forwards" }).finished.then(() => strip.remove(), () => {});
    }
    this.sceneTarget.classList.remove("has-file");
  }
}
