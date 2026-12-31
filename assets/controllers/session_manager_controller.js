import { Controller } from "@hotwired/stimulus";
import { smooth } from "../lib/fluid.js";

const BROWSERS = [[/Edg/, "Edge"], [/OPR|Opera/, "Opera"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]];
const SYSTEMS = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Macintosh|Mac OS/, "Mac"], [/CrOS/, "Chromebook"], [/Linux/, "Linux"]];
const UNITS = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];

export default class extends Controller {
  static targets = [
    "wait", "failed", "others", "active", "onlyThis", "doubt",
    "blockedGroup", "blockedCount", "blocked", "pastGroup", "pastCount", "past",
    "deviceRow", "waitExtensions", "extensions", "noExtension", "extensionRow",
  ];

  static values = { texts: Object, deleteInstallationToken: String };

  connect() {
    this.language = document.documentElement.lang || "fr";
    this.load();
    if (this.hasExtensionsTarget) this.loadExtensions();
  }

  // ===== Devices =====
  async load() {
    this.failedTarget.hidden = true;
    try {
      const devices = await this.request("/api/sessions");
      // The first time the page fills itself; then the cards move to their new place.
      if (this.waitTarget.hidden) await smooth(() => this.showDevices(devices));
      else this.showDevices(devices);
    } catch {
      this.activeTarget.hidden = true;
      this.failedTarget.hidden = false;
    } finally {
      this.waitTarget.hidden = true;
    }
  }

  showDevices(devices) {
    const now = Date.now();
    const open = (device) => device.sessions.some((session) => !session.isRevoked && !session.isBlocked && new Date(session.expiresAt).getTime() > now);
    const blocked = devices.filter((device) => device.isBlocked);
    const active = devices
      .filter((device) => !device.isBlocked && (device.isCurrent || open(device)))
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
    const past = devices.filter((device) => !device.isBlocked && !active.includes(device));

    this.activeTarget.replaceChildren(...active.map((device) => this.deviceRow(device, "active")));
    this.activeTarget.hidden = active.length === 0;
    this.fold("blocked", blocked);
    this.fold("past", past);

    const alone = active.every((device) => device.isCurrent);
    this.othersTarget.hidden = alone;
    this.onlyThisTarget.hidden = !alone;
    this.doubtTarget.hidden = alone && past.length === 0;
  }

  fold(group, devices) {
    this[`${group}Target`].replaceChildren(...devices.map((device) => this.deviceRow(device, group)));
    this[`${group}CountTarget`].textContent = devices.length;
    this[`${group}GroupTarget`].hidden = devices.length === 0;
  }

  deviceRow(device, group) {
    const name = device.deviceName || this.nameFrom(device.userAgent);
    const row = this.row(this.deviceRowTarget, {
      name,
      drawing: /iPad|Tablet/i.test(device.userAgent || "") ? "tablet" : device.deviceType === "mobile" ? "phone" : "laptop",
      activity: device.isCurrent ? this.textsValue.now : this.activity(device.lastActivityAt),
      first: this.date(device.createdAt),
      until: group === "active" ? this.date(device.expiresAt) : "",
      address: device.ipAddress,
    });
    const actions = device.isCurrent ? [] : { active: ["signOut", "block"], blocked: ["unblock"], past: ["block"] }[group];
    actions.forEach((action) => this.offer(row, action, name, {
      device: device.deviceId,
      sessions: device.sessions.filter((session) => !session.isRevoked).map((session) => session.id).join(","),
    }));
    row.dataset.key = `device-${device.deviceId}`;
    row.classList.toggle("is-current", device.isCurrent);
    if (device.isCurrent) this.tag(row, this.textsValue.this_one, "good");

    return row;
  }

  signOut(event) {
    this.act(event, async (form) => {
      for (const id of form.dataset.sessions.split(",").filter(Boolean)) {
        await this.request(`/api/sessions/${id}`, { method: "DELETE" });
      }
      return this.textsValue.signed_out;
    });
  }

  block(event) {
    this.act(event, async (form) => {
      await this.request(`/api/sessions/devices/${encodeURIComponent(form.dataset.device)}/block`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      return this.textsValue.blocked_done;
    });
  }

  unblock(event) {
    this.act(event, async (form) => {
      await this.request(`/api/sessions/devices/${encodeURIComponent(form.dataset.device)}/unblock`, { method: "POST" });
      return this.textsValue.unblocked_done;
    });
  }

  signOutOthers(event) {
    this.act(event, async () => {
      await this.request("/api/sessions/logout-all", { method: "POST" });
      return this.textsValue.others_done;
    });
  }

  // ===== Extensions (Team plan) =====
  async loadExtensions() {
    let extensions = [];
    try {
      extensions = await this.request("/api/extension-clients");
    } catch {
      this.waitExtensionsTarget.textContent = this.textsValue.action_failed;
      return;
    }
    const show = () => {
      this.extensionsTarget.replaceChildren(...extensions.map((extension) => this.extensionRow(extension)));
      this.extensionsTarget.hidden = extensions.length === 0;
      this.noExtensionTarget.hidden = extensions.length > 0;
    };
    if (this.waitExtensionsTarget.hidden) await smooth(show);
    else show();
    this.waitExtensionsTarget.hidden = true;
  }

  extensionRow(extension) {
    const name = extension.deviceLabel || this.join(extension.browserName, extension.osName);
    const row = this.row(this.extensionRowTarget, {
      name,
      drawing: "extension",
      activity: this.activity(extension.lastSeenAt),
      first: this.date(extension.firstSeenAt || extension.createdAt),
      version: extension.extensionVersion,
      address: extension.lastIpAddress,
    });
    row.dataset.key = `extension-${extension.id}`;
    if (extension.isBlocked) this.tag(row, this.textsValue.extension_blocked, "bad");
    else if (extension.isRevoked) this.tag(row, this.textsValue.extension_revoked);
    this.offer(row, "removeExtension", name, { extension: extension.id });

    return row;
  }

  removeExtension(event) {
    this.act(event, async (form) => {
      await this.request(`/api/extension-clients/${Number(form.dataset.extension)}`, {
        method: "DELETE",
        headers: { "X-CSRF-TOKEN": this.deleteInstallationTokenValue },
      });
      return this.textsValue.extension_removed;
    }, () => this.loadExtensions());
  }

  // ===== Shared =====
  row(template, parts) {
    const row = template.content.firstElementChild.cloneNode(true);
    const { drawing, ...texts } = parts;
    row.querySelector("[data-part=drawing]").setAttribute("href", `#device-${drawing}`);
    Object.entries(texts).forEach(([part, text]) => {
      const line = row.querySelector(`[data-part=${part}-line]`);
      if (line) line.hidden = !text;
      row.querySelector(`[data-part=${part}]`).textContent = text || "";
    });
    return row;
  }

  tag(row, text, tone) {
    const tag = row.querySelector("[data-part=tag]");
    tag.textContent = text;
    tag.hidden = false;
    if (tone) tag.classList.add(`mk-tag--${tone}`);
  }

  offer(row, action, name, data) {
    const form = row.querySelector(`[data-part=${action}]`);
    const title = form.dataset.title.replace("%name%", () => name);
    Object.assign(form.dataset, data, { name, confirm: title });
    form.querySelector("button").setAttribute("aria-label", title);
    form.hidden = false;
  }

  async act(event, action, refresh = () => this.load()) {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const message = await action(form);
      await refresh();
      this.say(message.replace("%name%", () => form.dataset.name));
    } catch {
      this.say(this.textsValue.action_failed, "error");
    } finally {
      button.disabled = false;
    }
  }

  async request(url, { headers, ...options } = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: { Accept: "application/json", ...headers },
    });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.json();
  }

  say(message, type = "success") {
    window.dispatchEvent(new CustomEvent("mykeynest:toast", { detail: { message, type } }));
  }

  nameFrom(userAgent) {
    const find = (list) => list.find(([pattern]) => pattern.test(userAgent || ""))?.[1];
    return this.join(find(BROWSERS), find(SYSTEMS));
  }

  join(browser, system) {
    if (browser && system) return this.textsValue.name.replace("%browser%", browser).replace("%system%", system);
    return browser || system || this.textsValue.unknown;
  }

  date(value) {
    const date = new Date(value || NaN);
    return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(this.language, { dateStyle: "long" }).format(date);
  }

  activity(value) {
    const seconds = (new Date(value || NaN).getTime() - Date.now()) / 1000;
    if (Number.isNaN(seconds)) return "";
    const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) || [];
    if (!unit) return this.textsValue.now;
    const when = new Intl.RelativeTimeFormat(this.language, { numeric: "auto" }).format(Math.trunc(seconds / size), unit);
    return this.textsValue.active.replace("%when%", when);
  }
}
