import { Controller } from "@hotwired/stimulus";
import { askExtension } from "../../lib/extension.js";
import { reorder } from "../../lib/motion.js";
import { siteCell } from "../../lib/site_icons.js";

const DISPLAY_MODES = ["inline", "default", "off"];
const SORT_MODES = ["recent", "domain", "custom"];

/* The settings live in the extension of this browser: the page asks for them and sends the
   changes. What is chosen shows at once, and goes back if the extension refuses. */
export default class extends Controller {
  static targets = [
    "status", "install", "installButton", "browserNote", "settings", "pair", "outdated",
    "mode", "keep", "keepSwitch", "never", "neverList", "sort", "sample", "domain", "domainSubmit", "silent", "nobody",
  ];
  static values = { texts: Object };

  connect() {
    this.saved = {};
    this.turns = {};
    if (!window.chrome) {
      this.browserNoteTarget.textContent = this.browserNoteTarget.dataset.otherBrowser;
      this.installButtonTarget.hidden = true;
    }
    this.detect();
  }

  disconnect() {
    window.clearTimeout(this.retry);
    window.clearTimeout(this.drag);
  }

  detectAgain() {
    if (this.settingsTarget.hidden) this.detect();
  }

  /* An extension that was just installed or updated can take a few seconds to answer:
     the page says that it is missing after two tries, and goes on listening for a while. */
  async detect(attempt = 0) {
    window.clearTimeout(this.retry);
    if (attempt === 0) this.showStatus("checking");
    const answer = await askExtension({ type: "MYKEYNEST_EXTENSION_PING" }, 900).catch(() => null);
    if (!this.element.isConnected) return;

    if (!answer?.ok) {
      if (attempt > 0) this.showStatus("not_found");
      if (attempt < 7) this.retry = window.setTimeout(() => this.detect(attempt + 1), 450);
      return;
    }
    this.saved = {
      displayMode: DISPLAY_MODES.includes(answer.displayMode) ? answer.displayMode : "inline",
      sortMode: SORT_MODES.includes(answer.sortMode) ? answer.sortMode : "recent",
      excludedDomains: Array.isArray(answer.excludedDomains) ? answer.excludedDomains : [],
      savePrompt: answer.savePrompt ?? null, // null: the person has not answered yet, nothing is read.
      neverSaveDomains: Array.isArray(answer.neverSaveDomains) ? answer.neverSaveDomains : [],
    };
    this.show(this.saved);
    this.allow(answer.capabilities ?? {});
    this.pairTarget.hidden = answer.paired !== false;
    this.installTarget.hidden = true;
    this.settingsTarget.hidden = false;
    this.showStatus("installed");
  }

  selectMode({ currentTarget }) {
    const mode = currentTarget.value;
    this.save({ type: "MYKEYNEST_EXTENSION_SET_DISPLAY_MODE", mode }, { displayMode: mode });
  }

  toggleKeep({ currentTarget }) {
    const enabled = currentTarget.checked;
    this.save({ type: "MYKEYNEST_EXTENSION_SET_SAVE_PROMPT", enabled }, { savePrompt: enabled });
  }

  offerAgain(domain) {
    const neverSaveDomains = this.saved.neverSaveDomains.filter((other) => other !== domain);
    this.save({ type: "MYKEYNEST_EXTENSION_REMOVE_NEVER_SAVE_DOMAIN", domain }, { neverSaveDomains });
  }

  selectSort({ currentTarget }) {
    const mode = currentTarget.value;
    this.save({ type: "MYKEYNEST_EXTENSION_SET_SORT_MODE", mode }, { sortMode: mode });
  }

  async addDomain(event) {
    event.preventDefault();
    const domain = this.hostname(this.domainTarget.value);
    if (!domain) {
      this.toast("invalid", "error");
      this.domainTarget.focus();
      return;
    }
    const excludedDomains = [...new Set([...this.saved.excludedDomains, domain])];
    if (await this.save({ type: "MYKEYNEST_EXTENSION_ADD_EXCLUDED_DOMAIN", domain }, { excludedDomains })) this.domainTarget.value = "";
  }

  removeDomain(domain) {
    const excludedDomains = this.saved.excludedDomains.filter((other) => other !== domain);
    this.save({ type: "MYKEYNEST_EXTENSION_REMOVE_EXCLUDED_DOMAIN", domain }, { excludedDomains });
  }

  async save(request, choice) {
    const [key] = Object.keys(choice);
    const turn = this.turns[key] = (this.turns[key] ?? 0) + 1;
    this.show(choice);
    const answer = await askExtension(request, 2200).catch(() => null);
    const isSaved = Boolean(answer?.ok && answer[key] !== undefined);
    if (isSaved) this.saved[key] = answer[key];
    // When something else was chosen in the meantime, its own answer will tell.
    if (turn === this.turns[key]) {
      this.show({ [key]: this.saved[key] });
      this.toast(isSaved ? "saved" : "save_error", isSaved ? "success" : "error");
    }
    return isSaved;
  }

  /* ----- What is on screen ----- */
  show(choice) {
    if (choice.displayMode) {
      this.modeTargets.forEach((input) => { input.checked = input.value === choice.displayMode; });
      const stage = this.settingsTarget.querySelector(".stage");
      if (stage.dataset.extensionStageModeValue !== choice.displayMode) stage.dataset.extensionStageModeValue = choice.displayMode;
    }
    if (choice.savePrompt !== undefined) {
      this.keepSwitchTarget.checked = choice.savePrompt === true;
      this.keepTarget.classList.toggle("is-on", choice.savePrompt !== false);
    }
    if (choice.neverSaveDomains) {
      this.neverTarget.hidden = choice.neverSaveDomains.length === 0;
      this.showDomains(this.neverListTarget, choice.neverSaveDomains, this.textsValue.again, (domain) => this.offerAgain(domain));
    }
    if (choice.sortMode) this.showSort(choice.sortMode);
    if (choice.excludedDomains) {
      this.nobodyTarget.hidden = choice.excludedDomains.length > 0;
      this.showDomains(this.silentTarget, choice.excludedDomains, this.textsValue.remove, (domain) => this.removeDomain(domain));
    }
  }

  showSort(mode) {
    this.sortTargets.forEach((input) => { input.checked = input.value === mode; });
    if (this.sampleTarget.dataset.sort === mode) return;
    this.sampleTarget.dataset.sort = mode;
    this.sampleTarget.querySelector(".is-taken")?.classList.remove("is-taken");
    window.clearTimeout(this.drag);

    const list = this.sampleTarget.querySelector("ul");
    const sorted = (key) => [...list.children].sort((a, b) => a.dataset[key] - b.dataset[key]);
    if (mode !== "custom") {
      reorder(list, sorted(mode));
      return;
    }
    // One's own order: a row is picked up and carried to the top.
    const taken = sorted("custom")[0];
    taken.classList.add("is-taken");
    this.drag = window.setTimeout(() => {
      reorder(list, sorted("custom"));
      this.drag = window.setTimeout(() => taken.classList.remove("is-taken"), 620);
    }, 420);
  }

  showDomains(list, domains, label, remove) {
    const shown = new Map([...list.children].map((item) => [item.dataset.domain, item]));
    shown.forEach((item, domain) => { if (!domains.includes(domain)) item.remove(); });
    domains.filter((domain) => !shown.has(domain)).forEach((domain) => list.append(this.domainItem(domain, label, remove)));
  }

  domainItem(domain, action, onRemove) {
    const item = document.createElement("li");
    item.dataset.domain = domain;
    const label = document.createElement("span");
    label.textContent = domain;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", `${action} ${domain}`);
    remove.title = action;
    remove.innerHTML = '<i class="fas fa-xmark" aria-hidden="true"></i>';
    remove.addEventListener("click", () => onRemove(domain));
    item.append(siteCell(domain), label, remove);
    return item;
  }

  showStatus(state) {
    this.statusTarget.dataset.state = state;
    this.statusTarget.lastElementChild.textContent = this.textsValue[state];
  }

  /** Older versions of the extension do not know every setting. */
  allow({ displayModes, sortModes, excludedDomains, savePrompt }) {
    this.modeTargets.forEach((input) => { input.disabled = !displayModes; });
    this.sortTargets.forEach((input) => { input.disabled = !sortModes; });
    [this.domainTarget, this.domainSubmitTarget].forEach((control) => { control.disabled = !excludedDomains; });
    this.outdatedTarget.hidden = Boolean(displayModes && sortModes && excludedDomains);
    this.keepTarget.hidden = !savePrompt;
  }

  toast(text, type) {
    window.dispatchEvent(new CustomEvent("mykeynest:toast", { detail: { message: this.textsValue[text], type } }));
  }

  hostname(value) {
    const raw = value.trim().toLowerCase();
    if (!raw) return "";
    try {
      return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.replace(/^www\./, "").replace(/\.$/, "");
    } catch {
      return "";
    }
  }
}
