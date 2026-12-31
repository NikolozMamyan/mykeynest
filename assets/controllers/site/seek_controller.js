import { Controller } from "@hotwired/stimulus";

const MOST = 6;
const SMALL = new Set(("a au aux avec ce ces comment dans de des du elle en est et faire fait faut il j je l la le les ma mais me mes moi mon n ne on ou par pas peut peux plus pour puis que quel quelle qui quoi sa se si son sur un une vos votre vous y "
  + "an and are can do does for how i in is it my of or that the to what when with you your").split(" "));

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const words = (text) => plain(text).match(/[a-z0-9]+/g) ?? [];

/* Finds a guide from a few words, typing mistakes included.
   The answers drop under the field while the cells of the nest that match them light up. */
export default class extends Controller {
  static targets = ["input", "key", "clear", "found", "none", "nothing", "status", "cell", "guide"];
  static values = { one: String, many: String };

  connect() {
    this.answers = [];
    this.guides = this.guideTargets.map((link) => ({
      link,
      title: words(link.textContent),
      keys: words(link.dataset.words),
      text: words(link.dataset.text),
      cell: this.cellTargets.find((cell) => cell.dataset.guide === link.dataset.guide),
    }));
    const asked = new URLSearchParams(window.location.search).get("q");
    if (!asked) return;
    this.inputTarget.value = asked;
    this.look();
  }

  /* ----- What one types ----- */
  look() {
    const typed = this.inputTarget.value.trim();
    this.clearTarget.hidden = !typed;
    this.keyTarget.hidden = Boolean(typed);
    const asked = words(typed).filter((word) => word.length > 1);
    const useful = asked.filter((word) => !SMALL.has(word));
    this.show(useful.length ? useful : asked, typed);
  }

  show(asked, typed) {
    const found = asked.length ? this.search(asked) : [];
    this.lightUp(asked.length ? found : null);
    this.answers = found.slice(0, MOST).map((guide, index) => this.answer(guide, asked, index));
    this.foundTarget.replaceChildren(...this.answers.map(({ row }) => row));
    this.foundTarget.hidden = !found.length;
    this.noneTarget.hidden = !asked.length || found.length > 0;
    this.nothingTarget.textContent = this.nothingTarget.dataset.text.replace("%query%", typed);
    this.inputTarget.setAttribute("aria-expanded", String(found.length > 0));
    this.aim(-1);
    this.say(asked.length ? (found.length ? this.count(found.length) : this.nothingTarget.textContent) : "");
  }

  // Every word has to be somewhere; when that gives nothing, one of them is enough.
  search(asked) {
    const rated = this.guides.map((guide) => ({ guide, marks: asked.map((word) => this.rate(word, guide)) }));
    const all = rated.filter(({ marks }) => marks.every(Boolean));
    const total = (marks) => marks.reduce((sum, mark) => sum + mark, 0);
    return (all.length ? all : rated.filter(({ marks }) => marks.some(Boolean)))
      .sort((a, b) => total(b.marks) - total(a.marks))
      .map(({ guide }) => guide);
  }

  rate(word, { title, keys, text }) {
    if (title.some((other) => other.startsWith(word))) return 8;
    if (keys.some((other) => other.startsWith(word))) return 6;
    if (text.some((other) => other.startsWith(word))) return 3;
    return word.length > 3 && [...title, ...keys].some((other) => close(word, other)) ? 2 : 0;
  }

  /* ----- The answers ----- */
  answer(guide, asked, index) {
    const row = document.createElement("a");
    row.href = guide.link.href;
    row.id = `help-found-${index}`;
    row.tabIndex = -1;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");
    const sign = document.createElement("i");
    sign.append(guide.cell.querySelector("svg").cloneNode(true));
    const title = document.createElement("b");
    title.append(...marked(guide.link.textContent, asked));
    const text = document.createElement("small");
    text.textContent = guide.link.dataset.text;
    row.append(sign, title, text);
    row.addEventListener("pointermove", () => this.aim(index));
    return { row, guide };
  }

  lightUp(found) {
    this.element.classList.toggle("is-seeking", Boolean(found));
    this.guides.forEach((guide) => guide.cell.classList.toggle("is-lit", found?.includes(guide) ?? false));
  }

  aim(index) {
    if (this.answers[this.aimed]) {
      this.answers[this.aimed].row.setAttribute("aria-selected", "false");
      this.answers[this.aimed].guide.cell.classList.remove("is-aimed");
    }
    this.aimed = index;
    const answer = this.answers[index];
    if (!answer) {
      this.inputTarget.removeAttribute("aria-activedescendant");
      return;
    }
    answer.row.setAttribute("aria-selected", "true");
    answer.guide.cell.classList.add("is-aimed");
    this.inputTarget.setAttribute("aria-activedescendant", answer.row.id);
  }

  /* ----- Keyboard ----- */
  move(event) {
    const { key } = event;
    if (key === "Escape") {
      if (!this.inputTarget.value) return;
      event.preventDefault();
      this.clear();
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(key) || !this.answers.length) return;
    event.preventDefault();
    const last = this.answers.length - 1;
    if (key === "ArrowDown") this.aim(this.aimed >= last ? 0 : this.aimed + 1);
    else this.aim(this.aimed <= 0 ? last : this.aimed - 1);
    this.answers[this.aimed].row.scrollIntoView({ block: "nearest" });
  }

  // Enter opens the answer one has chosen, or the first one.
  open(event) {
    event.preventDefault();
    this.answers[Math.max(0, this.aimed)]?.row.click();
  }

  shortcut(event) {
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    event.preventDefault();
    this.inputTarget.focus();
    this.inputTarget.scrollIntoView({ block: "center" });
  }

  clear() {
    this.inputTarget.value = "";
    this.inputTarget.focus();
    this.look();
  }

  // Pressing an answer must not take the focus away from the field: the list would close first.
  hold(event) {
    event.preventDefault();
  }

  leave({ relatedTarget }) {
    if (relatedTarget && this.element.querySelector(".seek__form").contains(relatedTarget)) return;
    this.foundTarget.hidden = true;
    this.noneTarget.hidden = true;
    this.inputTarget.setAttribute("aria-expanded", "false");
    this.aim(-1);
  }

  count(number) {
    return number === 1 ? this.oneValue : this.manyValue.replace("2", number);
  }

  say(text) {
    window.clearTimeout(this.later);
    this.later = window.setTimeout(() => { this.statusTarget.textContent = text; }, 500);
  }

  disconnect() {
    window.clearTimeout(this.later);
  }
}

/* One letter wrong, missing, added or swapped: still the same word. */
function close(word, other) {
  const end = other.slice(0, word.length + 1);
  return [end, end.slice(0, word.length), end.slice(0, word.length - 1)].some((start) => start.length > 2 && start[0] === word[0] && distance(word, start) <= 1);
}

function distance(a, b) {
  let [before, last] = [[], [...Array(b.length + 1).keys()]];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(row[j - 1] + 1, last[j] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}

/* The title, with what one typed in bold */
function marked(title, asked) {
  return title.split(/([\p{L}\p{N}]+)/u).filter(Boolean).map((piece) => {
    const word = plain(piece);
    const length = Math.max(0, ...asked.filter((start) => word.startsWith(start)).map((start) => start.length));
    if (!length) return document.createTextNode(piece);
    const both = document.createDocumentFragment();
    const mark = document.createElement("mark");
    mark.textContent = piece.slice(0, length);
    both.append(mark, piece.slice(length));
    return both;
  });
}
