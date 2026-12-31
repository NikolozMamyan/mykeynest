import { Controller } from "@hotwired/stimulus";

/* How many people, which plan, what price: worked out from the real plans. */
export default class extends Controller {
  static targets = ["cell", "people", "range", "plan", "total", "each", "note", "choose"];
  static values = { pro: Number, team: Number, minimum: Number, locale: String, texts: Object, links: Object };

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.shown = 0;
    this.show();
  }

  disconnect() { window.cancelAnimationFrame(this.frame); }

  step({ params: { by } }) {
    this.rangeTarget.value = Number(this.rangeTarget.value) + by;
    this.show();
  }

  show() {
    const people = Number(this.rangeTarget.value);
    const [separate, together] = [people * this.proValue, Math.max(people, this.minimumValue) * this.teamValue];
    const plan = together < separate ? "team" : "pro";
    const total = Math.min(separate, together);
    const texts = this.textsValue;

    this.rangeTarget.style.setProperty("--part", (people - 1) / (this.rangeTarget.max - 1));
    this.peopleTarget.textContent = people === 1 ? texts.one : texts.many.replace("%count%", people);
    const before = this.cellTargets.filter((cell) => cell.classList.contains("is-here")).length;
    this.cellTargets.forEach((cell, index) => {
      cell.style.setProperty("--late", Math.max(0, index - before));
      cell.classList.toggle("is-here", index < people);
    });

    this.element.dataset.plan = plan;
    this.planTarget.textContent = texts.names[plan];
    this.eachTarget.textContent = texts.each.replace("%amount%", this.money(total / people));
    this.eachTarget.hidden = people === 1;
    this.noteTarget.textContent = texts[people === 1 ? "alone" : plan === "pro" ? "few" : people < this.minimumValue ? "spare" : "team"];
    this.chooseTarget.textContent = texts.choose.replace("%plan%", texts.names[plan]);
    this.chooseTarget.href = this.linksValue[plan];
    this.countUp(total);
  }

  money(amount) {
    return amount.toLocaleString(this.localeValue, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  countUp(total) {
    window.cancelAnimationFrame(this.frame);
    const [from, began] = [this.shown || total, performance.now()];
    const run = (now) => {
      const part = this.calm ? 1 : Math.min(1, Math.max(0, now - began) / 380);
      this.shown = from + (total - from) * (1 - (1 - part) ** 3);
      this.totalTarget.textContent = this.money(this.shown);
      if (part < 1) this.frame = window.requestAnimationFrame(run);
    };
    run(began + (this.calm ? 380 : 0));
  }
}
