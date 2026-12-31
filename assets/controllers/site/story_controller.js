import { Controller } from "@hotwired/stimulus";

/* The page tells, the scene plays: the paragraph in the middle of the screen chooses the chapter. */
export default class extends Controller {
  static targets = ["part"];

  connect() {
    this.watcher = new IntersectionObserver((entries) => {
      const entry = entries.find(({ isIntersecting }) => isIntersecting);
      if (entry) this.tell(this.partTargets.indexOf(entry.target) + 1);
    }, { rootMargin: window.innerWidth > 920 ? "-50% 0px -49% 0px" : "-72% 0px -27% 0px" });
    this.partTargets.forEach((part) => this.watcher.observe(part));
  }

  disconnect() {
    window.clearTimeout(this.retry);
    this.watcher.disconnect();
  }

  tell(chapter) {
    this.partTargets.forEach((part, index) => part.classList.toggle("is-told", index + 1 === chapter));
    this.play(chapter);
  }

  play(chapter) {
    window.clearTimeout(this.retry);
    const scene = this.application.getControllerForElementAndIdentifier(this.element, "play");
    if (!scene) this.retry = window.setTimeout(() => this.play(chapter), 120);
    else if (scene.chapterValue !== chapter || !scene.started) scene.enter(chapter);
  }
}
