import { Controller } from "@hotwired/stimulus";

/* The conversation with the support. Its style and its messages only load once it is opened. */
export default class extends Controller {
  static targets = ["toggle", "panel", "body", "messages", "quick", "email", "message", "submit", "error"];
  static values = { sendUrl: String, stateUrl: String, csrfUrl: String, conversation: Object, texts: Object };

  connect() {
    this.conversation = this.conversationValue.messages ? this.conversationValue : null;
    this.extra = [];
    this.element.classList.toggle("has-news", Boolean(this.conversation?.unreadForVisitor));
    if (this.conversation) this.listen();
  }

  disconnect() {
    window.clearInterval(this.poll);
  }

  async toggle() {
    if (!this.panelTarget.hidden) return this.close();
    await import("../styles/site/support-chat.css");
    await this.styled();
    this.panelTarget.hidden = false;
    this.element.classList.add("is-open");
    this.element.classList.remove("has-news");
    this.toggleTarget.setAttribute("aria-expanded", "true");
    this.toggleTarget.setAttribute("aria-label", this.textsValue.close);
    this.show();
    (this.emailTarget.value ? this.messageTarget : this.emailTarget).focus({ preventScroll: true });
  }

  // The style sheet has just been asked for: the panel waits for it.
  styled() {
    return new Promise((done) => {
      const until = performance.now() + 1500;
      const look = () => (window.getComputedStyle(this.panelTarget).getPropertyValue("--ready") || performance.now() > until ? done() : window.setTimeout(look, 20));
      look();
    });
  }

  close() {
    if (this.panelTarget.hidden) return;
    this.panelTarget.hidden = true;
    this.element.classList.remove("is-open");
    this.toggleTarget.setAttribute("aria-expanded", "false");
    this.toggleTarget.setAttribute("aria-label", this.textsValue.open);
    this.toggleTarget.focus({ preventScroll: true });
  }

  quickReply({ currentTarget }) {
    this.messageTarget.value = currentTarget.dataset.message;
    this.grow();
    this.quickTarget.hidden = true;
    this.messageTarget.focus();
  }

  grow() {
    this.messageTarget.style.height = "auto";
    this.messageTarget.style.height = `${Math.min(this.messageTarget.scrollHeight, 120)}px`;
  }

  async send(event) {
    event.preventDefault();
    const email = this.emailTarget.value.trim();
    const message = this.messageTarget.value.trim();
    this.errorTarget.textContent = email && message ? "" : this.textsValue.required;
    if (!email || !message) return;

    this.submitTarget.disabled = true;
    try {
      const { token } = await (await fetch(this.csrfUrlValue, { cache: "no-store" })).json();
      const body = new FormData();
      body.set("email", email);
      body.set("message", message);
      body.set("_token", token);
      const response = await fetch(this.sendUrlValue, { method: "POST", body, headers: { "X-Requested-With": "XMLHttpRequest" } });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) {
        this.errorTarget.textContent = answer.error || this.textsValue.send;
        return;
      }
      this.conversation = answer.conversation;
      this.messageTarget.value = "";
      this.grow();
      this.quickTarget.hidden = true;
      this.show();
      this.thank();
      this.listen();
    } catch {
      this.errorTarget.textContent = this.textsValue.network;
    } finally {
      this.submitTarget.disabled = false;
    }
  }

  // One answer right away, the first time only.
  thank() {
    const key = `support-chat-auto-reply:${this.conversation?.id || "new"}`;
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
    this.extra.push({ authorType: "admin", body: this.textsValue.reply, createdAt: new Date().toISOString() });
    window.setTimeout(() => this.show(), 900);
  }

  // Nobody asks the server for news before a first message.
  listen() {
    this.poll ??= window.setInterval(() => this.refresh(), 12000);
  }

  async refresh() {
    if (document.hidden) return;
    const answer = await fetch(this.stateUrlValue, { headers: { "X-Requested-With": "XMLHttpRequest" } }).then((response) => response.json()).catch(() => ({}));
    if (!answer.conversation) return;
    const before = this.conversation?.messages?.length || 0;
    this.conversation = answer.conversation;
    if (answer.conversation.messages.length === before) return;
    if (this.panelTarget.hidden) this.element.classList.add("has-news");
    else this.show();
  }

  show() {
    if (this.conversation?.email) this.emailTarget.value = this.conversation.email;
    const time = (message) => new Date(message.createdAt || 0).getTime();
    const messages = [...(this.conversation?.messages || []), ...this.extra].sort((a, b) => time(a) - time(b));
    this.messagesTarget.replaceChildren(...messages.map((message) => {
      const mine = message.authorType === "visitor";
      const bubble = document.createElement("div");
      bubble.className = `support-chat__bubble${mine ? " is-mine" : ""}`;
      const text = document.createElement("p");
      text.textContent = message.body || "";
      const when = document.createElement("small");
      when.textContent = `${mine ? this.textsValue.you : this.textsValue.us}, ${new Date(time(message)).toLocaleString(document.documentElement.lang, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
      bubble.append(text, when);
      return bubble;
    }));
    this.bodyTarget.scrollTop = this.bodyTarget.scrollHeight;
  }
}
