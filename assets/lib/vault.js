// Copying and revealing passwords. A password is asked from the server only
// when the person clicks: it is never written in the page beforehand.

function config() {
  return document.querySelector("[data-vault-config]")?.dataset ?? {};
}

export function text(key) {
  try {
    return JSON.parse(config().messages || "{}")[key] || "";
  } catch {
    return "";
  }
}

export function say(message, type = "success") {
  if (message) window.dispatchEvent(new CustomEvent("mykeynest:toast", { detail: { message, type } }));
}

export class VaultError extends Error {}

export async function fetchPassword(url) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest", "X-CSRF-TOKEN": config().revealToken || "" },
    });
  } catch {
    throw new VaultError(text("reveal_failed"));
  }

  if (response.redirected || !(response.headers.get("Content-Type") || "").includes("json")) {
    throw new VaultError(text(response.status >= 500 ? "reveal_failed" : "session_expired"));
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.password !== "string") throw new VaultError(data.error || text("reveal_failed"));

  return data.password;
}

export async function copyText(value) {
  const pending = Promise.resolve(value);
  if (window.ClipboardItem && navigator.clipboard?.write) {
    try {
      // Safari only accepts a copy started during the click, hence the promise.
      await navigator.clipboard.write([new ClipboardItem({
        "text/plain": pending.then((content) => new Blob([content], { type: "text/plain" })),
      })]);
      return;
    } catch {
      // Other browsers refuse a promise here: write the plain text below.
    }
  }
  const content = await pending;
  await navigator.clipboard.writeText(content);
}
