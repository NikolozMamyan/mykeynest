import { Controller } from "@hotwired/stimulus";

const PACE = 2900;
const REST = 4200;

/* How to add the app: a make-believe device goes through the gestures while each sentence lights up. */
export default class extends Controller {
  static targets = ["scene", "guide", "step"];

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mine = this.element.querySelector(`input[value="${thisDevice()}"]`);
    if (mine) mine.checked = true;
    this.show(this.element.querySelector("input:checked")?.value ?? thisDevice() ?? this.sceneTarget.dataset.kind);
    if (this.calm) return;
    this.watcher = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) this.play(); else this.stop();
    }, { threshold: 0.4 });
    this.watcher.observe(this.sceneTarget);
  }

  disconnect() {
    this.watcher?.disconnect();
    this.stop();
  }

  choose({ currentTarget }) {
    this.stop();
    this.show(currentTarget.value);
    if (!this.calm) this.play();
  }

  show(kind) {
    this.guideTargets.forEach((guide) => { guide.hidden = guide.dataset.kind !== kind; });
    this.sceneTarget.dataset.kind = kind;
    // Without motion, the picture stops on the gesture one looks for the most.
    this.go(this.calm ? 2 : 1);
  }

  play() {
    this.stop();
    this.go(1);
    const next = () => {
      const now = Number(this.sceneTarget.dataset.step);
      this.go(now === 4 ? 1 : now + 1);
      this.timer = window.setTimeout(next, now === 3 ? REST : PACE);
    };
    this.timer = window.setTimeout(next, PACE);
  }

  stop() {
    window.clearTimeout(this.timer);
  }

  go(step) {
    this.sceneTarget.dataset.step = step;
    this.stepTargets.filter((line) => !line.closest("[hidden]")).forEach((line, index) => {
      line.classList.toggle("is-now", index + 1 === step);
      line.classList.toggle("is-done", index + 1 < step);
    });
  }
}

/* An iPad says it is a Mac: only its touch screen gives it away. */
function thisDevice() {
  const { userAgent, maxTouchPoints } = window.navigator;
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1)) return "ios";
  return null;
}
