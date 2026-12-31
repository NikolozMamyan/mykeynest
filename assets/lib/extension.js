// Dialogue with the MYKEYNEST browser extension, through window messages.
const waiting = new Map();

function receive(event) {
  const message = event.data;
  if (event.source !== window || event.origin !== window.location.origin
      || message?.source !== "MYKEYNEST_EXTENSION" || message?.type !== "MYKEYNEST_EXTENSION_RESPONSE") return;
  const request = waiting.get(message.requestId);
  if (!request) return;
  window.clearTimeout(request.timeout);
  waiting.delete(message.requestId);
  request.resolve(message.response);
}

window.addEventListener("message", receive);

export function askExtension(payload, timeoutMs = 1200) {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID();
    const timeout = window.setTimeout(() => {
      waiting.delete(requestId);
      reject(new Error("Extension unavailable"));
    }, timeoutMs);
    waiting.set(requestId, { resolve, timeout });
    window.postMessage({ source: "MYKEYNEST_WEB", type: "MYKEYNEST_EXTENSION_REQUEST", requestId, payload }, window.location.origin);
  });
}

export async function extensionState() {
  const response = await askExtension({ type: "MYKEYNEST_EXTENSION_PING" });
  if (!response?.ok) throw new Error("Extension unavailable");
  if (!response.paired) return "unpaired";
  return response.capabilities?.launchCredential === true ? "ready" : "outdated";
}
