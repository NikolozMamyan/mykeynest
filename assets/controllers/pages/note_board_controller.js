import { Controller } from "@hotwired/stimulus";
import { refresh, smooth } from "../../lib/fluid.js";
import { copyText, say, text } from "../../lib/vault.js";

export default class extends Controller {
  static targets = ["search", "filter", "sort", "board", "card", "column", "count", "noResults", "create"];
  static values = { openCreate: Boolean, copied: String, failed: String };

  connect() {
    this.storageKey = `mykeynest:notes:${window.location.pathname}`;
    if (this.hasSortTarget) {
      this.sortTarget.value = this.savedSort();
      this.apply();
    }
    if (this.openCreateValue && this.hasCreateTarget) this.createTarget.showModal();
  }

  // ----- The board -----

  apply() {
    const query = this.normalize(this.searchTarget.value);
    const filter = this.filterTarget.value;
    this.cardTargets.forEach((card) => {
      card.hidden = !(this.normalize(card.dataset.search).includes(query) && (filter === "all" || card.dataset[filter] === "1"));
    });
    this.order();
    this.columnTargets.forEach((column, index) => {
      const shown = column.querySelectorAll(".note-card:not([hidden])").length;
      column.classList.toggle("is-empty", shown === 0);
      this.countTargets[index].textContent = String(shown);
    });
    const nothing = this.cardTargets.every((card) => card.hidden);
    this.boardTarget.hidden = nothing;
    this.noResultsTarget.hidden = !nothing;
  }

  filter() {
    smooth(() => this.apply());
  }

  reset() {
    this.searchTarget.value = "";
    this.filterTarget.value = "all";
    smooth(() => this.apply());
  }

  sort() {
    smooth(() => this.order());
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({ sort: this.sortTarget.value }));
    } catch {
      // The order is then only kept until the next visit.
    }
  }

  savedSort() {
    try {
      const { sort } = JSON.parse(localStorage.getItem(this.storageKey) || "{}");
      return ["recent", "due", "title"].includes(sort) ? sort : "recent";
    } catch {
      return "recent";
    }
  }

  order() {
    const compare = {
      title: (a, b) => a.dataset.title.localeCompare(b.dataset.title, document.documentElement.lang, { sensitivity: "base" }),
      due: (a, b) => (Number(a.dataset.due) || Infinity) - (Number(b.dataset.due) || Infinity) || 0,
      recent: (a, b) => Number(b.dataset.updated) - Number(a.dataset.updated),
    }[this.sortTarget.value];
    this.columnTargets.forEach((column) => {
      const list = column.querySelector("ul");
      list.append(...[...list.children].sort(compare));
    });
  }

  normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }

  // ----- The dialogs -----

  openCreate() {
    this.createTarget.showModal();
  }

  openNote({ params }) {
    const dialog = document.getElementById(`note-${params.id}`);
    this.showForm(dialog, false);
    dialog.showModal();
  }

  close(event) {
    event.currentTarget.closest("dialog").close();
  }

  backdrop(event) {
    if (event.target === event.currentTarget) event.currentTarget.close();
  }

  edit(event) {
    const dialog = event.currentTarget.closest("dialog");
    this.showForm(dialog, true);
    dialog.querySelector("[name=title]").focus();
  }

  cancelEdit(event) {
    const dialog = event.currentTarget.closest("dialog");
    dialog.querySelector("[data-note-form]").reset();
    this.showForm(dialog, false);
  }

  showForm(dialog, shown) {
    const form = dialog.querySelector("[data-note-form]");
    if (!form) return;
    form.hidden = !shown;
    form.querySelector("[data-note-error]").hidden = true;
    dialog.querySelector("[data-note-view]").hidden = shown;
  }

  async copy(event) {
    try {
      await copyText(event.currentTarget.closest("dialog").querySelector("[data-note-text]").textContent);
      say(this.copiedValue);
    } catch {
      say(text("copy_failed"), "error");
    }
  }

  async save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("[type=submit]");
    const error = form.querySelector("[data-note-error]");
    button.disabled = true;
    form.setAttribute("aria-busy", "true");
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
        body: new URLSearchParams(new FormData(form)),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success === true) {
        refresh();
        return;
      }
      error.textContent = data.error || this.failedValue;
    } catch {
      error.textContent = this.failedValue;
    }
    error.hidden = false;
    button.disabled = false;
    form.removeAttribute("aria-busy");
  }
}
