import { Controller } from "@hotwired/stimulus";

const TURNS = 4;

/* The opening scene. An access leaves the nest, a colleague is signed in, the thread can be cut.
   It plays by itself for a few sites, then waits: from the first click on, the person leads. */
export default class extends Controller {
  static targets = ["cell", "screen", "port", "way", "courier", "cut", "host", "name", "logo", "status"];

  connect() {
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.timers = new Set();
    this.turn = 0;
    this.auto = true;
    this.sizes = new ResizeObserver(() => this.draw());
    this.sizes.observe(this.element);
    this.watcher = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible && !this.current) this.later(() => this.next(), this.calm ? 0 : 850);
    }, { threshold: 0.2 });
    this.watcher.observe(this.element);
  }

  disconnect() {
    this.stop();
    this.sizes.disconnect();
    this.watcher.disconnect();
  }

  /* ----- By itself ----- */
  next() {
    const order = ["shopify", "gmail", "wordpress", "instagram"];
    this.lend(this.cellTargets.find((cell) => cell.dataset.brand === order[this.turn % order.length]));
    this.turn += 1;
  }

  async goOn() {
    if (!this.auto || this.calm || this.turn >= TURNS) return;
    await this.wait(3000);
    // Out of sight or under the pointer, it waits.
    if (!this.visible || this.element.matches(":hover")) return void this.goOn();
    this.cut();
    await this.wait(900);
    this.next();
  }

  /* ----- By hand ----- */
  pick({ currentTarget }) {
    this.auto = false;
    if (currentTarget === this.current && this.is("lent")) return;
    this.lend(currentTarget);
  }

  take() {
    this.auto = false;
    this.stop();
    this.cut();
    this.say("taken");
    this.current.focus({ preventScroll: true });
  }

  /* ----- What happens ----- */
  async lend(cell) {
    this.stop();
    if (this.is("lent") || this.is("lending")) {
      this.become("cut");
      await this.wait(240);
    }
    this.current = cell;
    this.cellTargets.forEach((other) => other.setAttribute("aria-pressed", String(other === cell)));
    this.dress(cell);
    this.draw();
    this.become("lending");
    this.courierTarget.getAnimations().forEach((animation) => animation.cancel());
    if (!this.calm) {
      this.courierTarget.animate([
        { offsetDistance: "0%", opacity: 0, scale: 0.9 },
        { offsetDistance: "10%", opacity: 1, scale: 1.05, offset: 0.12 },
        { offsetDistance: "92%", opacity: 1, scale: 0.8, offset: 0.92 },
        { offsetDistance: "100%", opacity: 0, scale: 0.3 },
      ], { duration: 1050, easing: "cubic-bezier(.55, 0, .3, 1)" });
    }
    await this.wait(960);
    this.become("lent");
    this.cutTarget.hidden = false;
    if (!this.auto) this.say("lent");
    this.goOn();
  }

  cut() {
    this.become("cut");
    this.cutTarget.hidden = true;
  }

  become(state) {
    this.element.dataset.state = state;
    if (state !== "lent") this.cutTarget.hidden = true;
  }

  is(state) { return this.element.dataset.state === state; }

  // Léa's screen takes the site that was picked.
  dress({ dataset: { brand, name, host } }) {
    [this.screenTarget, this.courierTarget].forEach((place) => { place.dataset.brand = brand; });
    this.logoTargets.forEach((logo) => logo.setAttribute("href", `#b-${brand}`));
    this.nameTarget.textContent = name;
    this.hostTarget.textContent = host;
  }

  say(what) {
    this.statusTarget.textContent = this.statusTarget.dataset[what].replace("%site%", this.current.dataset.name);
  }

  /* ----- The thread, from the cell to the screen ----- */
  draw() {
    if (!this.current) return;
    const scene = this.element.getBoundingClientRect();
    const middle = (element) => {
      const box = element.getBoundingClientRect();
      return [box.left + box.width / 2 - scene.left, box.top + box.height / 2 - scene.top];
    };
    const [x, y] = middle(this.current);
    const [a, b] = middle(this.portTarget);
    const side = a - x > b - y;
    const way = side
      ? `M${x} ${y}C${x + (a - x) * 0.42} ${y - 90} ${a - (a - x) * 0.4} ${b} ${a} ${b}`
      : `M${x} ${y}C${x} ${y + (b - y) * 0.6} ${a} ${b - (b - y) * 0.5} ${a} ${b}`;
    this.wayTargets.forEach((path) => path.setAttribute("d", way));
    this.courierTarget.style.offsetPath = `path("${way}")`;
    // The cut sits in the middle of what one sees of it, between the nest and the screen.
    const edge = Math.max(...this.cellTargets.map((cell) => cell.getBoundingClientRect()[side ? "right" : "bottom"]));
    const free = side ? (edge - scene.left + a) / 2 : (edge - scene.top + b) / 2;
    let [from, to] = [0, this.wayTargets[0].getTotalLength()];
    let point;
    for (let i = 0; i < 9; i += 1) {
      point = this.wayTargets[0].getPointAtLength((from + to) / 2);
      if ((side ? point.x : point.y) < free) from = (from + to) / 2;
      else to = (from + to) / 2;
    }
    Object.assign(this.cutTarget.style, { left: `${point.x}px`, top: `${point.y}px` });
  }

  // The nest leans towards the pointer; its thread follows.
  lean({ clientX, clientY, pointerType }) {
    if (this.calm || pointerType !== "mouse") return;
    const box = this.element.getBoundingClientRect();
    this.tilt((clientX - box.left) / box.width - 0.5, (clientY - box.top) / box.height - 0.5);
  }

  rest() { this.tilt(0, 0); }

  tilt(x, y) {
    this.element.style.setProperty("--lx", x.toFixed(3));
    this.element.style.setProperty("--ly", y.toFixed(3));
    if (this.following) return;
    const until = performance.now() + 700;
    const follow = () => {
      this.draw();
      this.following = performance.now() < until ? requestAnimationFrame(follow) : null;
    };
    this.following = requestAnimationFrame(follow);
  }

  /* ----- Time ----- */
  later(action, delay) {
    const timer = window.setTimeout(() => { this.timers.delete(timer); action(); }, delay);
    this.timers.add(timer);
  }

  wait(delay) { return new Promise((done) => this.later(done, this.calm ? 0 : delay)); }

  stop() {
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.timers.clear();
  }
}
