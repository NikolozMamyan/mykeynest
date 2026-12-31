import { Controller } from "@hotwired/stimulus";
import { go } from "../../lib/fluid.js";
import { handOver } from "../../lib/handoff.js";
import { generatePassword, passwordLevel, scorePassword } from "../../lib/password.js";
import { copyText, say, text } from "../../lib/vault.js";

const RECENT = "mykeynest:generator:recent-session:v1";
const PRESETS = {
  strong: { length: 20, kinds: ["upper", "lower", "digits", "symbols"], clear: true },
  easy: { length: 16, kinds: ["upper", "lower", "digits"], clear: true },
  long: { length: 32, kinds: ["upper", "lower", "digits", "symbols"], clear: false },
};

export default class extends Controller {
  static targets = [
    "output", "strength", "preset", "length", "lengthValue", "kind", "clear",
    "recent", "recentList", "recentRow", "drafts", "draftList", "draftRow",
    "dialog", "name", "nameError",
  ];
  static values = { levels: Array, texts: Object, addUrl: String };

  connect() {
    this.recent = this.loadRecent();
    this.renderRecent();
    this.make();
  }

  // ----- The password -----

  make() {
    const kinds = this.kindTargets.filter((box) => box.checked).map((box) => box.value);
    this.password = generatePassword(Number(this.lengthTarget.value), kinds, this.clearTarget.checked);
    this.outputTarget.replaceChildren(...[...this.password].map((character) => {
      const span = document.createElement("span");
      if (/\d/.test(character)) span.className = "is-digit";
      else if (/[^a-zA-Z]/.test(character)) span.className = "is-symbol";
      span.textContent = character;
      return span;
    }));
    const level = passwordLevel(scorePassword(this.password));
    this.strengthTarget.textContent = this.levelsValue[level - 1];
  }

  another() {
    this.remember(this.password);
    this.make();
  }

  async copy() {
    this.remember(this.password);
    await this.copyValue(this.password);
  }

  async copyValue(value) {
    try {
      await copyText(value);
      say(text("copied_password"));
    } catch {
      say(text("copy_failed"), "error");
    }
  }

  add() {
    handOver(this.password);
    go(this.addUrlValue);
  }

  // ----- Settings -----

  applyPreset(event) {
    const preset = PRESETS[event.currentTarget.value];
    this.lengthTarget.value = String(preset.length);
    this.kindTargets.forEach((box) => { box.checked = preset.kinds.includes(box.value); });
    this.clearTarget.checked = preset.clear;
    this.showLength();
    this.make();
  }

  change(event) {
    if (!this.kindTargets.some((box) => box.checked)) {
      event.currentTarget.checked = true;
      say(this.textsValue.oneKind, "error");
      return;
    }
    this.presetTargets.forEach((preset) => { preset.checked = false; });
    this.showLength();
    this.make();
  }

  showLength() {
    this.lengthValueTarget.textContent = this.lengthTarget.value;
  }

  // ----- Latest suggestions: this tab only -----

  loadRecent() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(RECENT) || "[]");
      return Array.isArray(saved) ? saved.filter((item) => typeof item?.password === "string").slice(0, 8) : [];
    } catch {
      return [];
    }
  }

  saveRecent() {
    try {
      sessionStorage.setItem(RECENT, JSON.stringify(this.recent));
    } catch {
      // The list then lasts as long as the page.
    }
    this.renderRecent();
  }

  remember(password) {
    this.recent = [{ password, createdAt: Date.now() }, ...this.recent.filter((item) => item.password !== password)].slice(0, 8);
    this.saveRecent();
  }

  renderRecent() {
    this.recentTarget.hidden = this.recent.length === 0;
    this.recentListTarget.replaceChildren(...this.recent.map(({ password }) => {
      const row = this.recentRowTarget.content.firstElementChild.cloneNode(true);
      row.dataset.password = password;
      row.querySelector("[data-password-text]").textContent = password;
      return row;
    }));
  }

  copyRecent(event) {
    return this.copyValue(event.currentTarget.closest("[data-password]").dataset.password);
  }

  addRecent(event) {
    handOver(event.currentTarget.closest("[data-password]").dataset.password);
    go(this.addUrlValue);
  }

  clearRecent() {
    this.recent = [];
    this.saveRecent();
  }

  // ----- Set aside: encrypted on the server -----

  openDialog() {
    this.nameTarget.value = "";
    this.showNameError(false);
    this.dialogTarget.showModal();
  }

  closeDialog() {
    this.dialogTarget.close();
  }

  backdrop(event) {
    if (event.target === this.dialogTarget) this.closeDialog();
  }

  showNameError(shown) {
    this.nameErrorTarget.hidden = !shown;
    this.nameTarget.setAttribute("aria-invalid", String(shown));
  }

  async saveDraft(event) {
    event.preventDefault();
    const name = this.nameTarget.value.trim();
    this.showNameError(name === "");
    if (name === "") {
      this.nameTarget.focus();
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      const { id } = await this.request("/api/generator/save-draft", { name, password: this.password });
      const row = this.draftRowTarget.content.firstElementChild.cloneNode(true);
      row.dataset.draft = String(id);
      row.dataset.name = name;
      row.querySelector("[data-draft-name]").textContent = name;
      row.querySelectorAll("[data-label]").forEach((button) => button.setAttribute("aria-label", button.dataset.label.replace("%name%", () => name)));
      const form = row.querySelector("form");
      form.dataset.confirm = form.dataset.confirm.replace("%name%", () => name);
      this.draftListTarget.prepend(row);
      this.draftsTarget.hidden = false;
      this.closeDialog();
      say(this.textsValue.saved);
    } catch {
      say(this.textsValue.failed, "error");
    } finally {
      this.saving = false;
    }
  }

  async copyDraft(event) {
    try {
      await copyText(this.draftPassword(event));
      say(text("copied_password"));
    } catch {
      say(this.textsValue.failed, "error");
    }
  }

  async addDraft(event) {
    const { draft } = event.currentTarget.closest("[data-draft]").dataset;
    try {
      handOver(await this.draftPassword(event));
      go(`${this.addUrlValue}?draft=${draft}`);
    } catch {
      say(this.textsValue.failed, "error");
    }
  }

  async draftPassword(event) {
    const { draft } = event.currentTarget.closest("[data-draft]").dataset;
    const { drafts } = await this.request("/api/generator/list-drafts");
    const found = drafts.find(({ id }) => String(id) === draft);
    if (!found?.password) throw new Error("draft not found");
    return found.password;
  }

  async deleteDraft(event) {
    event.preventDefault();
    const row = event.currentTarget.closest("[data-draft]");
    try {
      await this.request("/api/generator/delete-draft", { draftId: Number(row.dataset.draft) });
      row.remove();
      this.draftsTarget.hidden = this.draftListTarget.childElementCount === 0;
      say(this.textsValue.deleted);
    } catch {
      say(this.textsValue.failed, "error");
    }
  }

  async request(url, body) {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
}
