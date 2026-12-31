import { Controller } from "@hotwired/stimulus";

const COLUMNS = {
  name: ["name", "title", "label", "nom"],
  site: ["domain", "url", "uri", "website", "login_uri", "login_url", "origin", "hostname", "domaine", "site", "adresse_web"],
  username: ["username", "login_username", "user", "email", "login", "identifiant", "utilisateur", "nom_utilisateur", "nom_d_utilisateur"],
  password: ["password", "login_password", "pass", "mot_de_passe", "motdepasse"],
};
const CELLS = 14;

// The file is read here first, so that people see what it holds before sending it.
export default class extends Controller {
  static targets = ["guide", "drop", "input", "cells", "title", "details", "submit", "choose"];
  static values = { maxSize: Number, remaining: Number, texts: Object };

  connect() {
    if (!this.hasDropTarget) return;
    if (matchMedia("(hover: none)").matches) this.titleTarget.textContent = this.textsValue.touch;
    this.empty = { title: this.titleTarget.textContent, cells: this.cellsTarget.innerHTML };
    this.selectSource(this.currentBrowser());
  }

  // ----- Where the passwords are today -----

  currentBrowser() {
    const agent = navigator.userAgent;
    if (/Edg\//.test(agent)) return "edge";
    if (/Firefox\//.test(agent)) return "firefox";
    if (/Chrome\//.test(agent)) return "chrome";
    return /Macintosh.*Safari\//.test(agent) ? "apple" : "chrome";
  }

  selectSource(source) {
    const input = this.element.querySelector(`input[name="source"][value="${source}"]`);
    input.checked = true;
    this.showGuide({ currentTarget: input });
  }

  showGuide({ currentTarget }) {
    this.guideTargets.forEach((guide) => { guide.hidden = guide.dataset.source !== currentTarget.value; });
  }

  // ----- The file -----

  dragOver(event) {
    event.preventDefault();
    this.dropTarget.classList.add("is-over");
  }

  dragLeave(event) {
    if (!this.dropTarget.contains(event.relatedTarget)) this.dropTarget.classList.remove("is-over");
  }

  drop(event) {
    event.preventDefault();
    this.dropTarget.classList.remove("is-over");
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    this.inputTarget.files = transfer.files;
    this.fileChanged();
  }

  async fileChanged() {
    const file = this.inputTarget.files?.[0];
    if (!file) return this.show(this.empty.title);
    if (!file.name.toLowerCase().endsWith(".csv")) return this.refuse(this.textsValue.invalid_type);
    if (file.size > this.maxSizeValue) return this.refuse(this.textsValue.too_large);

    const { found, incomplete } = this.read(await this.contents(file));
    if (this.inputTarget.files?.[0] !== file) return;
    if (!found.length) return this.refuse(this.textsValue.no_columns);

    const shown = found.length === 5 ? 5 : 4;
    const names = found.slice(0, shown).join(", ");
    const details = [found.length > shown ? this.phrase("names_more", found.length - shown, { names }) : names];
    if (incomplete) details.push(this.phrase(incomplete === 1 ? "incomplete_one" : "incomplete_many", incomplete));
    const room = this.remainingValue;
    if (room >= 0 && found.length > room) details.push(this.textsValue.over);

    const count = room >= 0 ? Math.min(found.length, room) : found.length;
    this.show(this.phrase(found.length === 1 ? "found_one" : "found_many", found.length), details.join("\n"), found);
    this.submitTarget.textContent = this.phrase(count === 1 ? "submit_one" : "submit_many", count);
  }

  refuse(message) {
    this.inputTarget.value = "";
    this.show(message);
  }

  show(title, details = "", found = []) {
    const ready = found.length > 0;
    this.titleTarget.textContent = title;
    this.detailsTarget.textContent = details;
    this.detailsTarget.hidden = !details;
    this.dropTarget.classList.toggle("is-ready", ready);
    this.submitTarget.hidden = !ready;
    this.chooseTarget.classList.toggle("mk-btn--light", !ready);
    this.chooseTarget.classList.toggle("mk-btn--light-line", ready);
    this.chooseTarget.textContent = ready ? this.chooseTarget.dataset.again : this.chooseTarget.dataset.first;
    this.fillCells(found);
  }

  fillCells(found) {
    if (!found.length) {
      this.cellsTarget.innerHTML = this.empty.cells;
      return;
    }
    const labels = found.slice(0, CELLS).map((name) => (name.match(/[\p{L}\p{N}]/u)?.[0] || "?").toUpperCase());
    if (found.length > CELLS) labels.push(`+${found.length - CELLS}`);
    this.cellsTarget.replaceChildren(...labels.map((label, index) => {
      const cell = document.createElement("li");
      cell.className = index < CELLS ? "is-full" : "is-full is-more";
      cell.style.setProperty("--i", index);
      cell.textContent = label;
      return cell;
    }));
  }

  submit(event) {
    if (this.submitTarget.hidden || this.submitTarget.disabled) {
      event.preventDefault();
      return;
    }
    this.submitTarget.disabled = true;
    this.submitTarget.textContent = this.textsValue.submitting;
    this.chooseTarget.hidden = true;
  }

  phrase(key, count, values = {}) {
    return Object.entries({ count, ...values }).reduce((text, [name, value]) => text.replace(`%${name}%`, value), this.textsValue[key]);
  }

  // ----- Reading CSV, with the same column names as the server -----

  async contents(file) {
    const bytes = await file.arrayBuffer();
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder("windows-1252").decode(bytes);
    }
  }

  read(text) {
    let body = text.replace(/^\uFEFF/, "").trimStart();
    let separator = null;
    const hint = body.match(/^sep=(.)\r?\n/i);
    if (hint) {
      separator = hint[1];
      body = body.slice(hint[0].length).trimStart();
    }
    const firstLine = body.split(/\r?\n/, 1)[0];
    separator ??= [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];

    const [headers = [], ...rows] = this.parse(body, separator);
    const names = headers.map((header) => header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""));
    const column = Object.fromEntries(Object.entries(COLUMNS).map(([key, aliases]) => [key, names.indexOf(aliases.find((alias) => names.includes(alias)))]));
    if (column.site < 0 || column.username < 0 || column.password < 0) return { found: [], incomplete: 0 };

    const found = [];
    let incomplete = 0;
    rows.forEach((row) => {
      if (row.every((value) => !value.trim())) return;
      const site = (row[column.site] || "").trim();
      if (site && (row[column.username] || "").trim() && row[column.password]) {
        found.push((row[column.name] || "").trim() || site.replace(/^[a-z]+:\/\/(www\.)?/i, "").split("/")[0]);
      } else {
        incomplete += 1;
      }
    });
    return { found, incomplete };
  }

  parse(text, separator) {
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (quoted) {
        if (character !== '"') value += character;
        else if (text[index + 1] === '"') { value += '"'; index += 1; }
        else quoted = false;
      } else if (character === '"') {
        quoted = true;
      } else if (character === separator) {
        row.push(value);
        value = "";
      } else if (character === "\n") {
        row.push(value.replace(/\r$/, ""));
        rows.push(row);
        row = [];
        value = "";
      } else {
        value += character;
      }
    }
    if (value || row.length) rows.push([...row, value]);
    return rows;
  }
}
