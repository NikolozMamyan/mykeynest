import { Controller } from "@hotwired/stimulus";

const PEOPLE_NAMED = 3;
const PASSWORDS_NAMED = 4;

// "New group" page: people, passwords, and one sentence that says what will happen.
export default class extends Controller {
  static targets = ["email", "error", "members", "member", "item", "people", "cells", "sentence", "submit"];
  static values = { texts: Object, included: Array };

  connect() {
    this.language = document.documentElement.lang || "fr";
    this.nextIndex = Math.max(-1, ...this.memberTargets.map((member) => Number(member.dataset.index))) + 1;
    this.memberTargets.forEach((member) => this.label(member));
    this.update();
  }

  // ----- People -----

  keydown(event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    this.add();
  }

  // A pasted list goes straight into the group, one line per person.
  paste(event) {
    const pasted = event.clipboardData.getData("text");
    if (this.addresses(pasted).length < 2) return;
    event.preventDefault();
    this.emailTarget.value = this.addresses(pasted).join(" ");
    this.add();
  }

  addresses(value) {
    return [...new Set(value.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  }

  add() {
    const emails = this.addresses(this.emailTarget.value);
    this.errorTarget.hidden = true;
    if (!emails.length) return true;

    const field = Object.assign(document.createElement("input"), { type: "email" });
    const wrong = emails.find((email) => { field.value = email; return !field.checkValidity(); });
    if (wrong) return this.refuse(this.textsValue.bad_email.replace("%email%", () => wrong));

    const present = [...this.includedValue, ...this.memberTargets.map((member) => this.emailOf(member))].map((email) => email.toLowerCase());
    const added = emails.filter((email) => !present.includes(email));
    if (!added.length) return this.refuse(this.textsValue.already);

    added.forEach((email) => {
      const template = document.createElement("template");
      template.innerHTML = this.membersTarget.dataset.prototype.replaceAll("__name__", String(this.nextIndex++));
      const member = template.content.firstElementChild;
      member.querySelector("input").value = email;
      this.label(member);
      this.membersTarget.append(member);
    });
    this.emailTarget.value = "";
    this.emailTarget.focus();
    this.update();
    return true;
  }

  refuse(message) {
    this.errorTarget.textContent = message;
    this.errorTarget.hidden = false;
    this.emailTarget.focus();
    return false;
  }

  remove(event) {
    event.currentTarget.closest("[data-team-form-target=member]").remove();
    this.emailTarget.focus();
    this.update();
  }

  emailOf(member) {
    return member.querySelector("input").value;
  }

  label(member) {
    const email = this.emailOf(member);
    member.querySelector(".mk-person").textContent = email.charAt(0).toUpperCase();
    member.querySelector("[data-email]").textContent = email;
    [member.querySelector("select"), member.querySelector("button")].forEach((control) => {
      control.setAttribute("aria-label", control.dataset.label.replace("%email%", () => email));
    });
  }

  // ----- The sentence -----

  update() {
    const people = this.memberTargets.map((member) => this.emailOf(member).replace("@", "@\u200b"));
    const items = this.itemTargets.filter((item) => item.querySelector("input").checked);
    const texts = this.textsValue;

    this.peopleTarget.replaceChildren(...this.memberTargets.slice(0, 6).map((member) => member.querySelector(".mk-person").cloneNode(true)));
    this.cellsTarget.replaceChildren(...items.slice(0, 8).map((item) => item.querySelector(".mk-cell").cloneNode(true)));

    let sentence = texts.start;
    if (people.length && items.length) {
      const reveal = this.element.querySelector("[data-reveal]:checked")?.value === "1";
      sentence = texts[`${reveal ? "reveal" : "connect"}_${people.length === 1 ? "one" : "many"}`];
    } else if (people.length) {
      sentence = texts.only_people;
    } else if (items.length) {
      sentence = texts.only_items;
    }
    this.sentenceTarget.textContent = sentence
      .replace("%people%", () => this.list(people, PEOPLE_NAMED, texts.other_people))
      .replace("%items%", () => this.list(items.map((item) => item.dataset.name), PASSWORDS_NAMED, texts.other_items));
  }

  list(names, limit, others) {
    const shown = names.length > limit + 1 ? [...names.slice(0, limit), others.replace("%count%", names.length - limit)] : names;
    return new Intl.ListFormat(this.language, { type: "conjunction" }).format(shown);
  }

  submit(event) {
    if (!this.add()) {
      event.preventDefault();
      return;
    }
    this.submitLabel = this.submitTarget.textContent;
    this.submitTarget.textContent = this.textsValue.submitting;
  }

  answered({ detail }) {
    if (!detail.success) this.submitTarget.textContent = this.submitLabel;
  }
}
