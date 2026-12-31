import { Controller } from "@hotwired/stimulus";

/* A company: groups above, people below, a thread for each access. Someone leaves: every thread goes at once. */
export default class extends Controller {
  static targets = ["threads", "group", "place", "face", "faces", "status"];
  static values = { texts: Object, people: Array };

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.waiting = this.peopleValue.filter(({ who }) => !this.placeTargets.some((place) => place.dataset.who === who));
    this.placeTargets.forEach((place) => { if (place.dataset.who) this.link(place); });
    this.sizes = new ResizeObserver(() => this.draw());
    this.sizes.observe(this.element);
    this.watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      this.watcher.disconnect();
      this.element.classList.add("is-seen");
    }, { threshold: 0.3 });
    this.watcher.observe(this.element);
  }

  disconnect() {
    this.sizes.disconnect();
    this.watcher.disconnect();
    this.timers?.forEach((timer) => window.clearTimeout(timer));
  }

  person(who) { return this.peopleValue.find((person) => person.who === who); }

  accesses({ groups }) {
    return this.groupTargets.reduce((sum, { dataset }) => sum + (groups.includes(dataset.id) ? Number(dataset.count) : 0), 0);
  }

  press({ currentTarget }) {
    const place = currentTarget.closest(".crew__place");
    if (place.classList.contains("is-moving")) return;
    if (place.dataset.who) this.remove(place);
    else this.invite(place);
  }

  remove(place) {
    const person = this.person(place.dataset.who);
    this.waiting.push(person);
    this.paths(place).forEach((path) => path.classList.add("is-cut"));
    place.classList.add("is-moving", "is-leaving");
    this.say("gone", person);
    this.later(() => {
      this.paths(place).forEach((path) => path.remove());
      place.dataset.who = "";
      place.classList.remove("is-here", "is-leaving", "is-moving");
      place.querySelector(".crew__face").replaceChildren();
      this.write(place, this.textsValue.free, "\u00a0", "invite", this.waiting[0]);
    }, 720);
  }

  invite(place) {
    const person = this.waiting.shift();
    const face = this.facesTarget.content.querySelector(`[data-who="${person.who}"]`).cloneNode(true);
    place.dataset.who = person.who;
    place.querySelector(".crew__face").replaceChildren(face);
    place.classList.add("is-here", "is-moving");
    this.write(place, person.name, this.textsValue.count.replace("%count%", this.accesses(person)), "remove", person);
    this.link(place, true);
    this.say("here", person);
    this.later(() => place.classList.remove("is-moving"), 700);
    // The other free places offer the next person.
    this.placeTargets.filter((other) => !other.dataset.who && this.waiting[0]).forEach((other) => this.write(other, this.textsValue.free, "\u00a0", "invite", this.waiting[0]));
  }

  write(place, title, line, action, { name }) {
    place.querySelector("strong").textContent = title;
    place.querySelector("small").textContent = line;
    const button = place.querySelector("button");
    button.textContent = this.textsValue[action];
    button.setAttribute("aria-label", this.textsValue[`${action}_who`].replace("%name%", name));
  }

  say(what, person) {
    this.statusTarget.textContent = this.textsValue[what].replace("%name%", person.name).replace("%count%", this.accesses(person));
  }

  /* ----- Threads ----- */
  paths(place) { return [...this.threadsTarget.querySelectorAll(`[data-place="${this.placeTargets.indexOf(place)}"]`)]; }

  link(place, isNew = false) {
    this.person(place.dataset.who).groups.forEach((id, index) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      Object.assign(path.dataset, { place: this.placeTargets.indexOf(place), group: id });
      path.setAttribute("pathLength", 1);
      path.style.setProperty("--i", isNew ? index : this.threadsTarget.children.length);
      if (isNew) path.classList.add("is-new");
      this.threadsTarget.append(path);
    });
    this.draw();
  }

  draw() {
    const scene = this.element.getBoundingClientRect();
    this.threadsTarget.setAttribute("viewBox", `0 0 ${scene.width} ${scene.height}`);
    [...this.threadsTarget.children].forEach((path) => {
      const group = this.groupTargets.find(({ dataset }) => dataset.id === path.dataset.group).getBoundingClientRect();
      const face = this.placeTargets[path.dataset.place].querySelector(".crew__face").getBoundingClientRect();
      const [x, y, a, b] = [group.left + group.width / 2 - scene.left, group.bottom - scene.top + 4, face.left + face.width / 2 - scene.left, face.top - scene.top - 2];
      path.setAttribute("d", `M${x} ${y}C${x} ${y + (b - y) * 0.62} ${a} ${b - (b - y) * 0.62} ${a} ${b}`);
    });
  }

  later(action, delay) {
    this.timers ||= new Set();
    this.timers.add(window.setTimeout(action, this.calm ? 0 : delay));
  }
}
