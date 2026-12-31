import { Controller } from "@hotwired/stimulus";
import { smooth } from "../../lib/fluid.js";
import { say, text } from "../../lib/vault.js";

export default class extends Controller {
  static targets = ["search", "clear", "status", "none", "section", "row"];

  connect() {
    this.filter = this.element.querySelector(".filter-tab.active")?.dataset.filter ?? "all";
    this.onKey = (event) => this.shortcut(event);
    document.addEventListener("keydown", this.onKey);
    const query = new URL(window.location.href).searchParams.get("q");
    if (query && this.hasSearchTarget) this.searchTarget.value = query;
    this.apply();
  }

  disconnect() {
    document.removeEventListener("keydown", this.onKey);
    window.clearTimeout(this.timer);
  }

  search() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.apply(), 120);
  }

  clear(event) {
    event?.preventDefault();
    window.clearTimeout(this.timer);
    this.searchTarget.value = "";
    this.searchTarget.focus();
    this.apply();
  }

  shortcut(event) {
    if (event.key !== "/" || !this.hasSearchTarget || event.target.closest?.("input, textarea, select, [contenteditable], dialog")) return;
    event.preventDefault();
    this.searchTarget.focus();
  }

  setFilter({ currentTarget }) {
    this.filter = currentTarget.dataset.filter;
    this.element.querySelectorAll(".filter-tab").forEach((tab) => {
      const active = tab === currentTarget;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-pressed", String(active));
    });
    smooth(() => this.apply());
  }

  apply() {
    if (!this.hasSearchTarget) return;
    const words = this.simplify(this.searchTarget.value).split(/\s+/u).filter(Boolean);
    let shown = 0;

    this.rowTargets.forEach((row) => {
      const haystack = this.simplify(row.dataset.search);
      const visible = (this.filter === "all" || row.dataset.section === this.filter)
        && words.every((word) => haystack.includes(word));
      row.hidden = !visible;
      if (visible) shown += 1;
    });
    this.sectionTargets.forEach((section) => {
      section.hidden = !section.querySelector("[data-credential-index-target='row']:not([hidden])");
    });

    this.noneTarget.hidden = shown > 0;
    this.clearTarget.hidden = this.searchTarget.value === "";
    const { one, many } = this.statusTarget.dataset;
    this.statusTarget.textContent = words.length === 0 ? "" : (shown === 1 ? one : many.replace("__COUNT__", String(shown)));
    const url = new URL(window.location.href);
    if (words.length) url.searchParams.set("q", this.searchTarget.value.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url);
  }

  async togglePin(event) {
    const button = event.currentTarget;
    const row = button.closest("[data-credential-index-target='row']");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const response = await fetch(button.dataset.url, {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: new URLSearchParams({ _token: button.dataset.token }),
      });
      const result = await response.json();
      if (!response.ok || !result?.success) throw new Error("Pin request failed");

      smooth(() => {
        row.classList.toggle("is-pinned", result.pinned);
        row.dataset.pinPosition = result.pinPosition ?? "";
        button.querySelector("span").textContent = result.pinned ? button.dataset.unpin : button.dataset.pin;
        this.sortOwnRows();
      });
      say(result.pinned ? button.dataset.pinned : button.dataset.unpinned);
    } catch {
      say(text("reveal_failed"), "error");
    } finally {
      button.disabled = false;
    }
  }

  sortOwnRows() {
    const position = (row) => (row.dataset.pinPosition ? Number(row.dataset.pinPosition) : Infinity);
    const rows = this.rowTargets.filter((row) => row.dataset.section === "mine");
    const list = rows[0]?.parentElement;
    rows
      .sort((a, b) => (position(a) === position(b) ? 0 : position(a) - position(b))
        || Number(b.dataset.createdAt) - Number(a.dataset.createdAt)
        || Number(b.dataset.credentialId) - Number(a.dataset.credentialId))
      .forEach((row) => list.append(row));
  }

  simplify(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/gu, "").toLocaleLowerCase().trim();
  }
}
