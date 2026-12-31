import { Controller } from "@hotwired/stimulus";
import { showIcon, siteIcon } from "../../lib/site_icons.js";

const NAMES = {
  "github.com": "GitHub", "gitlab.com": "GitLab", "linkedin.com": "LinkedIn", "youtube.com": "YouTube", "paypal.com": "PayPal",
  "wordpress.com": "WordPress", "tiktok.com": "TikTok", "ebay.com": "eBay", "ebay.fr": "eBay", "icloud.com": "iCloud",
  "whatsapp.com": "WhatsApp", "hubspot.com": "HubSpot", "digitalocean.com": "DigitalOcean", "soundcloud.com": "SoundCloud",
  "leboncoin.fr": "Leboncoin", "sncf-connect.com": "SNCF Connect", "impots.gouv.fr": "Impôts", "ameli.fr": "Ameli", "ovh.com": "OVH", "x.com": "X",
};
const SECOND_LEVEL = ["co", "com", "gouv", "gov", "asso", "org", "net", "ac", "edu"];

// Draws the cell of a new password while its site is being typed, and suggests a name.
export default class extends Controller {
  static targets = ["site", "name", "cell", "label", "domain"];
  static values = { brands: Object, emptyLabel: String };

  connect() {
    this.suggested = "";
    this.drawn = null;
    this.update();
    this.wait = 450;
  }

  disconnect() {
    window.clearTimeout(this.search);
  }

  host() {
    const raw = this.siteTarget.value.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/[/?#:].*$/, "");
    return raw.replace(/^www\./, "");
  }

  suggest(host) {
    if (NAMES[host]) return NAMES[host];
    const parts = host.split(".");
    if (parts.length < 2 || parts.some((part) => part === "")) return "";
    parts.pop();
    if (parts.length > 1 && SECOND_LEVEL.includes(parts.at(-1))) parts.pop();
    const word = parts.at(-1);
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  nameSite() {
    const name = this.nameTarget.value.trim();
    if (name === "" || name === this.suggested) {
      const suggestion = this.suggest(this.host());
      if (suggestion) {
        this.nameTarget.value = suggestion;
        this.suggested = suggestion;
      }
    }
    this.update();
  }

  update() {
    const host = this.host();
    const name = this.nameTarget.value.trim();
    const key = host || name.toLowerCase();
    this.labelTarget.textContent = name || this.emptyLabelValue;
    this.domainTarget.textContent = host;
    this.cellTarget.classList.toggle("is-empty", key === "");
    if (host !== "" && host === this.drawn) return;
    this.drawn = host;
    this.findLogo(host);
    this.cellTarget.className = this.cellTarget.className.replace(/\b(mk-cell--\d|has-logo|is-found)\b/g, "").trim();
    if (key === "") {
      this.cellTarget.replaceChildren();
      return;
    }
    const tone = [...new TextEncoder().encode(key)].reduce((sum, byte) => sum + byte, 0) % 8;
    this.cellTarget.classList.add(`mk-cell--${tone}`);
    const brand = this.brand(host);
    if (brand) {
      const icon = document.createElement("i");
      icon.className = `fab fa-${brand}`;
      this.cellTarget.replaceChildren(icon);
    } else {
      this.cellTarget.textContent = [...(name || host)][0].toUpperCase();
    }
  }

  // The real logo arrives a moment after the last key.
  findLogo(host) {
    window.clearTimeout(this.search);
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return;
    this.search = window.setTimeout(async () => {
      const icon = await siteIcon(host);
      if (icon && host === this.host()) showIcon(this.cellTarget, icon);
    }, this.wait ?? 0);
  }

  brand(host) {
    for (let rest = host; rest.includes("."); rest = rest.slice(rest.indexOf(".") + 1)) {
      if (this.brandsValue[rest]) return this.brandsValue[rest];
    }
    return null;
  }
}
