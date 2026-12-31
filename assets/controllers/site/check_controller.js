import { Controller } from "@hotwired/stimulus";

const WORTH = { yes: 10, partly: 5, no: 0 };

/* Ten questions, one cell each. At the end the cells part around the score. Nothing is sent or kept. */
export default class extends Controller {
  static targets = ["cell", "question", "questions", "back", "score", "said", "verdict", "result", "first", "todo", "advice", "nothing"];
  static values = { order: Array, titles: Object, locale: String };

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.answers = [];
    this.now = 0;
  }

  disconnect() {
    window.clearTimeout(this.waiting);
    window.cancelAnimationFrame(this.frame);
  }

  answer({ currentTarget }) {
    if (this.waiting) return;
    this.answers[this.now] = currentTarget.value;
    this.mark(currentTarget.parentElement, currentTarget);
    this.cellTargets[this.now].dataset.answer = currentTarget.value;
    // The time to see the cell close, or open.
    this.waiting = window.setTimeout(() => {
      this.waiting = null;
      if (this.now === this.questionTargets.length - 1) this.finish();
      else this.go(this.now + 1, 1);
    }, this.calm ? 0 : 420);
  }

  back() {
    if (!this.waiting) this.go(this.now - 1, -1);
  }

  again() {
    window.cancelAnimationFrame(this.frame);
    this.answers = [];
    this.cellTargets.forEach((cell) => delete cell.dataset.answer);
    this.questionTargets.forEach((question) => this.mark(question));
    this.element.classList.remove("is-done");
    this.resultTarget.hidden = true;
    this.questionsTarget.hidden = false;
    this.go(0, -1);
  }

  mark(group, chosen) {
    group.querySelectorAll("[aria-pressed]").forEach((button) => button.setAttribute("aria-pressed", String(button === chosen)));
  }

  go(index, way) {
    this.now = index;
    this.cellTargets.forEach((cell, at) => cell.classList.toggle("is-now", at === index));
    this.questionTargets.forEach((question, at) => question.classList.toggle("is-now", at === index));
    this.backTarget.hidden = index === 0;
    const question = this.questionTargets[index];
    this.enter(question, way);
    question.querySelector("h2").focus({ preventScroll: true });
  }

  enter(block, way) {
    if (!this.calm) block.animate([{ opacity: 0, transform: `translateX(${way * 34}px)` }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }

  finish() {
    const score = this.answers.reduce((sum, answer) => sum + WORTH[answer], 0);
    const open = ["no", "partly"].flatMap((answer) => this.orderValue.filter((number) => this.answers[number - 1] === answer)).slice(0, 3);

    this.adviceTargets.forEach((advice) => { advice.hidden = true; });
    open.forEach((number, index) => {
      const advice = this.adviceTargets.find((one) => one.dataset.number === String(number));
      advice.hidden = false;
      advice.dataset.answer = this.answers[number - 1];
      advice.style.setProperty("--i", index);
      this.todoTarget.append(advice);
    });
    this.firstTarget.hidden = open.length === 0;
    this.nothingTarget.hidden = open.length > 0;
    this.verdictTarget.textContent = this.titlesValue[score >= 80 ? "high" : score >= 50 ? "middle" : "low"];
    this.saidTarget.textContent = score;

    this.questionsTarget.hidden = true;
    this.backTarget.hidden = true;
    this.cellTargets.forEach((cell) => cell.classList.remove("is-now"));
    this.element.classList.add("is-done");
    this.element.dataset.level = score >= 80 ? "high" : score >= 50 ? "middle" : "low";
    this.resultTarget.hidden = false;
    this.enter(this.resultTarget, 1);
    this.resultTarget.querySelector("h2").focus({ preventScroll: true });
    if (this.element.getBoundingClientRect().top < 0) this.element.scrollIntoView({ behavior: this.calm ? "auto" : "smooth", block: "start" });
    this.count(score);
  }

  count(score) {
    const began = performance.now();
    const run = (now) => {
      const part = this.calm ? 1 : Math.min(1, Math.max(0, now - began - 350) / 1100);
      this.scoreTarget.textContent = Math.round(score * (1 - (1 - part) ** 3));
      if (part < 1) this.frame = window.requestAnimationFrame(run);
    };
    run(began);
  }
}
