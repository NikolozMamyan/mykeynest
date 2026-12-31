/* The logos of the sites. The server asks each site once and keeps the picture; here we
   ask for the ones it does not have yet, then put them in place of the letters. */

const MEMORY = "mykeynest-site-icons";
const BATCH = 6;
const pending = new Map();

const settings = () => document.body.dataset;

function remembered() {
  try {
    return JSON.parse(window.sessionStorage.getItem(MEMORY)) || {};
  } catch {
    return {};
  }
}

function remember(icons) {
  try {
    window.sessionStorage.setItem(MEMORY, JSON.stringify({ ...remembered(), ...icons }));
  } catch {
    // Private browsing: the server is asked again on the next page.
  }
}

async function ask(hosts) {
  try {
    const response = await fetch(settings().siteIconsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-TOKEN": settings().siteIconsToken },
      body: JSON.stringify({ hosts }),
    });
    if (!response.ok) return null;
    const icons = await response.json();
    remember(icons);
    return icons;
  } catch {
    return null;
  }
}

/** The logo of one site, for the preview of a new password. */
export async function siteIcon(host) {
  const known = remembered();
  if (host in known) return known[host];
  if (!pending.has(host)) pending.set(host, ask([host]).finally(() => pending.delete(host)));
  return (await pending.get(host))?.[host] ?? null;
}

export function showIcon(cell, icon) {
  const image = new Image();
  image.alt = "";
  image.className = icon.plain ? "is-plain" : "";
  image.addEventListener("load", () => {
    cell.classList.add("has-logo", "is-found");
    cell.append(image);
    castLight(image);
  });
  image.src = icon.src;
}

/* The light a logo throws on its card: only its colours, because black and white would
   turn it grey. A black and white logo leaves the card with the colour of its cell. */
function castLight(image) {
  const card = image.closest("[data-lit-by-logo]");
  if (!card) return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const brush = canvas.getContext("2d");
  brush.drawImage(image, 0, 0, 32, 32);
  const picture = brush.getImageData(0, 0, 32, 32);
  let light = 0;
  for (let i = 0; i < picture.data.length; i += 4) {
    const [red, green, blue, alpha] = picture.data.subarray(i, i + 4);
    const vivid = (Math.max(red, green, blue) - Math.min(red, green, blue)) / 255;
    picture.data[i + 3] = alpha * Math.min(1, vivid * 1.8);
    light += picture.data[i + 3];
  }
  if (light < 5000) return;
  brush.putImageData(picture, 0, 0);
  card.style.setProperty("--logo", `url("${canvas.toDataURL()}")`);
}

/** The cell of a site that the server did not draw (see SiteMarkExtension for the colour). */
export function siteCell(host) {
  const cell = document.createElement("span");
  const tone = [...new TextEncoder().encode(host)].reduce((sum, byte) => sum + byte, 0) % 8;
  cell.className = `mk-cell mk-cell--s mk-cell--${tone}`;
  cell.setAttribute("aria-hidden", "true");
  cell.textContent = host.charAt(0).toUpperCase();
  if (/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) siteIcon(host).then((icon) => { if (icon) showIcon(cell, icon); });
  return cell;
}

/** Completes the cells of the current page. */
export async function findSiteIcons() {
  document.querySelectorAll("[data-lit-by-logo] .mk-cell > img").forEach((image) => {
    image.decode().then(() => castLight(image)).catch(() => {});
  });
  if (!settings().siteIconsUrl) return;
  const cells = new Map();
  document.querySelectorAll("[data-site-host]").forEach((cell) => {
    cells.set(cell.dataset.siteHost, [...(cells.get(cell.dataset.siteHost) ?? []), cell]);
  });
  const place = (icons) => Object.entries(icons).forEach(([host, icon]) => {
    (cells.get(host) ?? []).forEach((cell) => {
      delete cell.dataset.siteHost;
      if (icon) showIcon(cell, icon);
    });
  });

  const known = remembered();
  const hosts = [...cells.keys()];
  place(Object.fromEntries(hosts.filter((host) => host in known).map((host) => [host, known[host]])));
  const unknown = hosts.filter((host) => !(host in known));
  for (let i = 0; i < unknown.length; i += BATCH) {
    const batch = unknown.slice(i, i + BATCH);
    // Another page is shown by now: it asks for its own.
    if (!batch.some((host) => cells.get(host).some((cell) => cell.isConnected))) return;
    const icons = await ask(batch);
    if (!icons) return;
    place(icons);
  }
}
