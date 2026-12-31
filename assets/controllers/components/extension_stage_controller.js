import { Controller } from "@hotwired/stimulus";

const STATES = ["is-focused", "has-panel", "has-popup", "has-badge", "is-filled", "is-signed", "is-pressed"];

/* Plays what the extension does on a sign-in page, in a loop, while it is on screen.
   Each scene is the story told by the three sentences below it. */
export default class extends Controller {
  static targets = ["window", "cursor", "story", "pause"];
  static values = { mode: { type: String, default: "inline" } };

  connect() {
    this.playing = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.visible = false;
    this.watcher = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.start();
    }, { threshold: 0.35 });
    this.watcher.observe(this.windowTarget);
    this.showPause();
    if (!this.playing) this.still();
  }

  disconnect() {
    this.stop();
    this.watcher.disconnect();
  }

  modeValueChanged() {
    this.storyTargets.forEach((story) => { story.hidden = story.dataset.mode !== this.modeValue; });
    if (this.playing === false) this.still();
    else this.start();
  }

  choose({ currentTarget }) {
    this.modeValue = currentTarget.value;
  }

  toggle() {
    this.playing = !this.playing;
    this.showPause();
    this.start();
  }

  showPause() {
    this.pauseTarget.setAttribute("aria-label", this.pauseTarget.dataset[this.playing ? "pause" : "play"]);
    this.pauseTarget.classList.toggle("is-paused", !this.playing);
  }

  stop() {
    window.clearTimeout(this.timer);
  }

  async start() {
    this.stop();
    if (!this.playing || !this.visible) return;
    for (;;) {
      this.reset();
      await this.wait(350);
      await this[this.modeValue]();
      await this.wait(700);
      await this.press("submit");
      this.set("is-signed");
      await this.wait(3000);
    }
  }

  // A scene that is stopped never wakes up again: its timer is the only thing that would.
  wait(duration) {
    return new Promise((done) => { this.timer = window.setTimeout(done, duration); });
  }

  /* ----- The three ways ----- */
  async inline() {
    await this.press("field");
    this.set("is-focused", "has-panel");
    await this.wait(300);
    this.tell(2);
    await this.wait(1300);
    await this.fill("fill-inline", "has-panel");
  }

  async default() {
    await this.press("field");
    this.set("is-focused", "has-popup");
    await this.wait(300);
    this.tell(2);
    await this.wait(1500);
    await this.fill("fill-popup", "has-popup");
  }

  async off() {
    this.set("has-badge");
    await this.wait(2600);
    this.unset("has-badge");
    this.tell(2);
    await this.press("field");
    this.set("is-focused");
    await this.wait(1500);
    this.tell(3);
    await this.press("tool");
    this.set("has-popup");
    await this.wait(900);
    await this.fill("fill-popup", "has-popup");
  }

  async fill(button, layer) {
    this.tell(3);
    await this.press(button);
    this.unset(layer, "is-focused");
    this.set("is-filled");
    await this.wait(1100);
  }

  /* ----- What the scenes are made of ----- */
  async press(spot) {
    const target = this.windowTarget.querySelector(`[data-spot="${spot}"]`);
    this.moveTo(target, spot === "field" ? 0.32 : 0.5);
    await this.wait(720);
    this.set("is-pressed");
    await this.wait(170);
    this.unset("is-pressed");
  }

  moveTo(target, along) {
    let [x, y, box] = [target.offsetWidth * along, target.offsetHeight * 0.62, target];
    while (box && box !== this.windowTarget) {
      x += box.offsetLeft;
      y += box.offsetTop;
      box = box.offsetParent;
    }
    this.cursorTarget.style.transform = `translate(${x}px, ${y}px)`;
  }

  tell(step) {
    this.storyTargets.forEach((story) => [...story.children].forEach((line, index) => {
      line.classList.toggle("is-told", index < step - 1);
      line.classList.toggle("is-now", index === step - 1);
    }));
  }

  set(...states) { this.windowTarget.classList.add(...states); }

  unset(...states) { this.windowTarget.classList.remove(...states); }

  reset() {
    this.unset(...STATES);
    this.tell(1);
  }

  // Less motion: the picture that tells the most, and the three sentences.
  still() {
    this.stop();
    this.reset();
    this.set("is-focused", { inline: "has-panel", default: "has-popup", off: "has-badge" }[this.modeValue]);
    this.tell(4);
  }
}
