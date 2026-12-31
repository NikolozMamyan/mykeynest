import { Controller } from "@hotwired/stimulus";

const LAST = 4;
const GLYPHS = "0123456789ABCDEFabcdef#$%&*+=?";
const DEMO_AFTER = 6500;

/* Four gestures to try on a make-believe nest. The person clicks where the light pulses;
   when they don't, a pointer shows them how. Nothing leaves the page.
   The page around may carry sentences (chapter, with a hint for each moment), tabs and buttons. */
export default class extends Controller {
  static targets = ["stage", "world", "cell", "scrap", "window", "slots", "spot", "cursor", "chapter", "tab", "back", "next"];
  static values = { chapter: { type: Number, default: 1 }, demo: { type: Number, default: DEMO_AFTER }, end: Boolean, loop: Boolean };

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.timers = new Set();
    this.visible = false;
    this.watcher = new IntersectionObserver(([entry]) => {
      const appears = entry.isIntersecting && !this.visible;
      this.visible = entry.isIntersecting;
      if (appears && !this.started) this.enter(this.chapterValue);
      else if (appears) this.waitForSomeone();
      else if (!this.visible) window.clearTimeout(this.idle);
    }, { threshold: 0.3 });
    this.watcher.observe(this.stageTarget);
    this.sizes = new ResizeObserver(() => this.place());
    this.sizes.observe(this.stageTarget);
    this.stay = () => { this.helping = false; this.waitForSomeone(); };
    this.stageTarget.addEventListener("pointermove", this.stay);
    this.show();
  }

  disconnect() {
    this.stop();
    this.watcher.disconnect();
    this.sizes.disconnect();
    this.stageTarget.removeEventListener("pointermove", this.stay);
  }

  /* ----- From one chapter to the next ----- */
  go({ params }) { this.enter(params.chapter); }

  back() { this.enter(Math.max(1, this.chapterValue - 1)); }

  next() { this.enter(Math.min(this.endValue ? LAST + 1 : LAST, this.chapterValue + 1)); }

  again() { this.enter(1); }

  async enter(chapter) {
    this.stop();
    this.started = true;
    this.chapterValue = chapter;
    this.step = 0;
    this.stageTarget.className = "play";
    this.stageTarget.dataset.chapter = chapter;
    this.windowTarget.classList.remove("is-focused", "has-panel", "is-filled", "is-signed");
    this.slotsTarget.textContent = this.slotsTarget.dataset.from;
    this.scrapTargets.forEach((scrap) => {
      scrap.className = scrap.className.replace(/ is-\w+/g, "");
      scrap.disabled = chapter !== 1;
      scrap.querySelectorAll("[data-word]").forEach((word) => { word.textContent = word.dataset.word; });
    });
    this.cellTargets.forEach((cell) => cell.classList.toggle("is-in", chapter > 1));
    this.show();
    this.dispatch("chapter", { detail: { chapter } });
    await [null, this.keepAway, this.signIn, this.share, this.check, this.end][chapter].call(this);
  }

  show() {
    this.chapterTargets.forEach((text) => { text.hidden = Number(text.dataset.chapter) !== this.chapterValue; });
    this.tabTargets.forEach((tab, index) => {
      tab.classList.toggle("is-past", index + 1 < this.chapterValue);
      if (index + 1 === this.chapterValue) tab.setAttribute("aria-current", "step");
      else tab.removeAttribute("aria-current");
    });
    this.backTargets.forEach((button) => { button.hidden = this.chapterValue === 1 || this.chapterValue > LAST; });
    this.nextTargets.forEach((button) => { button.hidden = this.chapterValue > LAST; });
    this.tell(0);
  }

  // Which sentence goes with this moment of the scene
  tell(step) {
    this.step = step;
    this.chapterTargets.forEach((text) => text.querySelectorAll("[data-hint]").forEach((hint) => {
      hint.hidden = Number(hint.dataset.hint) !== Math.min(step, text.querySelectorAll("[data-hint]").length - 1);
    }));
  }

  finish() {
    this.set("is-done");
    this.tell(9);
    this.dispatch("done", { detail: { chapter: this.chapterValue } });
    if (this.loopValue && !this.calm) this.later(() => this.enter(this.chapterValue), 3200);
  }

  /* ----- 1. Put away ----- */
  async keepAway() {
    await this.wait(900);
    this.waitForSomeone();
  }

  async keep({ currentTarget: scrap }) {
    if (scrap.disabled) return;
    scrap.disabled = true;
    this.moved();
    scrap.classList.add("is-coding");
    this.scramble([...scrap.querySelectorAll("b, em, i")], 460);
    await this.wait(480);
    scrap.classList.add("is-kept");
    await this.wait(620);
    this.cellTargets.find((cell) => cell.dataset.site === scrap.dataset.site).classList.add("is-in");
    if (this.scrapTargets.some((other) => !other.disabled)) return this.waitForSomeone();
    await this.wait(420);
    this.cellTargets.filter((cell) => !cell.classList.contains("is-in")).forEach((cell, index) => {
      this.later(() => cell.classList.add("is-in"), index * 110);
    });
    await this.wait(620);
    this.finish();
  }

  /* ----- 2. Sign in ----- */
  async signIn() {
    await this.wait(750);
    this.set("is-feeding");
    await this.wait(950);
    this.windowTarget.classList.add("is-focused", "has-panel");
    await this.wait(480);
    this.invite("fill-inline", "fill");
  }

  async fill() {
    this.windowTarget.classList.remove("is-focused", "has-panel");
    this.windowTarget.classList.add("is-filled");
    await this.wait(1250);
    this.windowTarget.classList.add("is-signed");
    await this.wait(500);
    this.finish();
  }

  /* ----- 3. Share ----- */
  async share() {
    await this.wait(1000);
    this.invite("share");
  }

  async give() {
    this.set("is-giving");
    await this.wait(1050);
    this.set("is-given");
    this.tell(1);
    await this.wait(800);
    this.invite("revoke");
  }

  async take() {
    this.set("is-taken");
    await this.wait(700);
    this.finish();
  }

  /* ----- 4. Check ----- */
  async check() {
    await this.wait(700);
    this.set("is-scanning");
    await this.wait(1250);
    this.set("is-judged");
    await this.wait(650);
    this.invite("renew");
  }

  async renew() {
    this.set("is-rolling");
    const { from, to } = this.slotsTarget.dataset;
    const length = this.calm ? 0 : 1150;
    const began = performance.now();
    const roll = () => {
      const part = length ? Math.min(1, (performance.now() - began) / length) : 1;
      const settled = Math.floor(part * to.length);
      const size = Math.max(from.length, Math.round(from.length + (to.length - from.length) * Math.min(1, part * 1.6)));
      this.slotsTarget.textContent = [...to.slice(0, size)].map((letter, index) => (index < settled ? letter : this.glyph())).join("");
      if (part < 1) this.later(roll, 40);
    };
    roll();
    await this.wait(length + 60);
    this.set("is-renewed");
    await this.wait(900);
    this.finish();
  }

  /* ----- 5. Your turn ----- */
  async end() {
    this.dispatch("end");
  }

  /* ----- The place to click ----- */
  invite(name, gesture = name) {
    this.gesture = gesture;
    this.covered = this.worldTarget.querySelector(`[data-spot="${name}"]`);
    this.spotTarget.setAttribute("aria-label", JSON.parse(this.spotTarget.dataset.labels)[gesture]);
    this.spotTarget.hidden = false;
    this.place();
    this.waitForSomeone();
  }

  place() {
    if (!this.covered || this.spotTarget.hidden) return;
    const world = this.worldTarget.getBoundingClientRect();
    const box = this.covered.getBoundingClientRect();
    const [wide, high] = [Math.max(box.width, 40), Math.max(box.height, 36)];
    Object.assign(this.spotTarget.style, {
      left: `${box.left - world.left - (wide - box.width) / 2}px`, top: `${box.top - world.top - (high - box.height) / 2}px`,
      width: `${wide}px`, height: `${high}px`,
    });
  }

  act() {
    if (this.spotTarget.hidden) return;
    const focused = document.activeElement === this.spotTarget;
    this.moved();
    this.spotTarget.hidden = true;
    this.covered = null;
    if (focused) this.nextTargets.find((button) => !button.hidden)?.focus({ preventScroll: true });
    ({ fill: this.fill, share: this.give, revoke: this.take, renew: this.renew })[this.gesture].call(this);
  }

  /* ----- Nobody clicks: a pointer shows the gesture ----- */
  waitForSomeone() {
    window.clearTimeout(this.idle);
    if (this.calm || !this.visible || !this.demoValue || !this.open) return;
    this.idle = window.setTimeout(() => this.demonstrate(), this.helping ? 700 : this.demoValue);
  }

  get open() {
    if (!this.spotTarget.hidden) return this.spotTarget;
    return this.chapterValue === 1 && this.started ? this.scrapTargets.find((scrap) => !scrap.disabled) : null;
  }

  async demonstrate() {
    const target = this.open;
    if (!target) return;
    const world = this.worldTarget.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    this.cursorTarget.classList.add("is-here");
    this.cursorTarget.style.transform = `translate(${box.left - world.left + box.width * 0.56}px, ${box.top - world.top + box.height * 0.6}px)`;
    await this.wait(850);
    this.cursorTarget.classList.add("is-pressing");
    await this.wait(190);
    this.cursorTarget.classList.remove("is-pressing");
    if (target !== this.open) return;
    this.helping = true;
    target.click();
  }

  // Someone acted: the pointer goes away.
  moved() {
    window.clearTimeout(this.idle);
    this.cursorTarget.classList.remove("is-here", "is-pressing");
  }

  /* ----- What the scenes are made of ----- */
  scramble(words, length) {
    words.forEach((word) => { word.dataset.word ??= word.textContent; });
    if (this.calm) return;
    const until = performance.now() + length;
    const turn = () => {
      words.forEach((word) => { word.textContent = [...word.dataset.word].map((letter) => (letter === " " ? " " : this.glyph())).join(""); });
      if (performance.now() < until) this.later(turn, 45);
    };
    turn();
  }

  glyph() { return GLYPHS[Math.floor(Math.random() * GLYPHS.length)]; }

  set(...states) { this.stageTarget.classList.add(...states); }

  later(action, delay) {
    const timer = window.setTimeout(() => { this.timers.delete(timer); action(); }, delay);
    this.timers.add(timer);
  }

  // A scene that is left never wakes up again: its timers are the only thing that would.
  wait(delay) {
    return new Promise((done) => this.later(done, this.calm ? Math.min(delay, 120) : delay));
  }

  stop() {
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.timers.clear();
    this.moved();
    this.spotTarget.hidden = true;
    this.covered = null;
  }
}
