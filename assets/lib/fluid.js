import { session, setProgressBarDelay, visit } from "@hotwired/turbo";
import { say, text } from "./vault.js";

/* Moves around the app without reloading it. Links to /app/... and the forms marked
   data-turbo="true" go through Turbo; everything else keeps loading a whole page.
   Without view transitions, or when the person asked for less motion, the new page
   is simply shown. */

const APP_PATH = /^\/app(\/|$)/;
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const root = document.documentElement;

let clicked = null;   // id of the saved password that was clicked
let sent = null;      // what the page looked like when a form was sent from it
let direction = "forward";
let current = null;   // the animation in progress
let changing = false; // true while an animation is changing the page
const named = new Set();

const inApp = (url) => url.origin === window.location.origin && APP_PATH.test(url.pathname);
// Pages with their own script and no menu: they need a real load.
const standsAlone = (body) => body.classList.contains("app-chrome-hidden") || !body.matches('[data-controller~="layout"]');

export function startFluidNavigation() {
  session.drive = false;
  setProgressBarDelay(2147483647);

  document.addEventListener("click", markLink, true);
  document.addEventListener("turbo:submit-start", ({ target }) => {
    clicked = target.closest("[data-cell-of]")?.dataset.cellOf ?? null;
    if (target.method === "post") remember();
    target.setAttribute("aria-busy", "true");
  });
  document.addEventListener("turbo:submit-end", ({ target, detail }) => {
    if (sent) sent.failed = !detail.success;
    target.removeAttribute("aria-busy");
  });
  document.addEventListener("turbo:visit", (event) => { direction = event.detail.action === "restore" ? "back" : "forward"; });
  document.addEventListener("turbo:before-fetch-response", receive);
  document.addEventListener("turbo:fetch-request-error", ({ target }) => { if (target instanceof HTMLFormElement) refuse("reveal_failed"); });
  document.addEventListener("turbo:before-render", render);
}

function markLink(event) {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!link) return;
  clicked = link.closest("[data-cell-of]")?.dataset.cellOf ?? null;
  if (link.closest("[data-turbo]") || standsAlone(document.body) || link.hasAttribute("download")) return;
  if (link.target && link.target !== "_self") return;

  const url = new URL(link.href);
  const samePage = url.pathname === window.location.pathname && url.search === window.location.search;
  if (inApp(url) && !(samePage && url.hash)) link.dataset.turbo = "true";
}

/** Goes to another page of the app. */
export const go = (url) => visit(String(url));

/** Shows the page again as it is now on the server, without losing one's place in it. */
export function refresh() {
  remember();
  visit(window.location.href, { action: "replace" });
}

function remember() {
  sent = {
    path: window.location.pathname,
    scroll: window.scrollY,
    kept: keptFields().map((field) => [field.dataset.keep, isTab(field) ? isPressed(field) : field.value]),
    focused: document.activeElement?.id,
    failed: false,
  };
}

function receive(event) {
  const { fetchResponse } = event.detail;
  // 422: the page comes back with its errors. Any other failure leaves the person where they are.
  if (event.target instanceof HTMLFormElement && fetchResponse.failed && fetchResponse.statusCode !== 422) {
    event.preventDefault();
    refuse(fetchResponse.statusCode === 403 ? "session_expired" : "reveal_failed");
    return;
  }
  // A session that ended, a payment page...: outside of the app, load the page for real.
  if (inApp(fetchResponse.location)) return;
  event.preventDefault();
  window.location.assign(fetchResponse.location.href);
}

function refuse(reason) {
  sent = null;
  say(text(reason), "error");
}

function render(event) {
  const { newBody, resume } = event.detail;
  event.preventDefault();
  const otherLanguage = newBody.ownerDocument.documentElement.lang !== root.lang;
  if (standsAlone(newBody) || otherLanguage) {
    window.location.reload();
    return;
  }

  const form = sent;
  const samePage = form !== null && form.path === window.location.pathname;
  const hero = samePage ? null : clicked ?? pageCell(document) ?? pageCell(newBody);
  sent = null;
  clicked = null;

  const swap = async () => {
    const rendered = Promise.race([
      new Promise((done) => { document.addEventListener("turbo:render", done, { once: true }); }),
      new Promise((done) => { window.setTimeout(done, 3000); }),
    ]);
    keepUpToDate(newBody);
    resume();
    await rendered;
    // Turbo goes back to the top of the page right after this event.
    await new Promise((done) => { window.setTimeout(done); });
    if (samePage) restore(form);
    if (form?.failed) showFirstError();
  };

  // A form that comes back with its errors stays where it is.
  if (form?.failed) {
    root.dataset.still = "";
    swap().finally(() => window.setTimeout(() => { delete root.dataset.still; }, 60));
    return;
  }
  if (!canAnimate()) {
    swap();
    return;
  }

  // The dialog whose form was accepted closes first, then the page changes behind it.
  const dialogs = document.querySelectorAll("dialog[open]");
  dialogs.forEach((dialog) => dialog.close());
  const travels = Boolean(hero && cellOf(newBody, hero));
  window.setTimeout(() => {
    forgetNames();
    if (samePage) nameRows();
    else if (travels) nameHero(hero);
    animate(samePage ? "refresh" : direction, async () => {
      await swap();
      if (samePage) nameRows();
      else if (named.size) nameHero(hero);
    });
  }, dialogs.length ? 190 : 0);
}

/** Changes the page in place: the rows that stay ([data-key]) slide to their new position. */
export function smooth(update) {
  if (!canAnimate() || changing) return Promise.resolve(update());
  forgetNames();
  nameRows();
  return animate("refresh", async () => {
    await update();
    nameRows();
  });
}

const canAnimate = () => Boolean(document.startViewTransition) && !calm.matches && !document.hidden;

function animate(kind, change) {
  root.dataset.nav = kind;
  changing = true;
  const transition = document.startViewTransition(() => change().finally(() => { changing = false; }));
  current = transition;
  transition.ready.catch(() => {});
  return transition.finished.catch(() => {}).finally(() => {
    if (current !== transition) return; // another one started: the names are now its own
    forgetNames();
    delete root.dataset.nav;
  });
}

function name(element, value, group = "") {
  element.style.viewTransitionName = value;
  element.style.viewTransitionClass = group;
  named.add(element);
}

function forgetNames() {
  named.forEach((element) => { element.style.viewTransitionName = ""; element.style.viewTransitionClass = ""; });
  named.clear();
}

const pageCell = (scope) => scope.querySelector(".mk-page[data-cell-of]")?.dataset.cellOf ?? null;
const cellsOf = (scope, id) => [...scope.querySelectorAll(`[data-cell-of="${CSS.escape(id)}"]`)]
  .map((holder) => (holder.matches(".mk-cell, .nest__cell") ? holder : holder.querySelector(".mk-cell"))).filter(Boolean);
const cellOf = (scope, id) => cellsOf(scope, id)[0];

function nameHero(id) {
  const cell = cellsOf(document, id).find(onScreen);
  if (cell) name(cell, "hero");
}

function nameRows() {
  [...document.querySelectorAll("#main-content [data-key]")].filter(onScreen).slice(0, 40)
    .forEach((row) => name(row, `row-${row.dataset.key.replace(/[^\w-]/g, "")}`, "row"));
}

function onScreen(element) {
  const box = element.getBoundingClientRect();
  return box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;
}

/* The search and the filters in use ([data-keep]) stay so when the list below them is renewed. */
const keptFields = () => [...document.querySelectorAll("#main-content [data-keep]")];
const isTab = (field) => field instanceof HTMLButtonElement;
const isPressed = (tab) => tab.getAttribute("aria-pressed") === "true";

function restore(form) {
  window.scrollTo({ top: form.scroll, behavior: "instant" });
  const before = new Map(form.kept);
  keptFields().forEach((field) => {
    const value = before.get(field.dataset.keep);
    if (value === undefined) return;
    if (isTab(field)) {
      if (value && !isPressed(field)) field.click();
      return;
    }
    if (field.value === value) return;
    field.value = value;
    if (field.value !== value) field.selectedIndex = 0; // this choice is gone
    ["input", "change"].forEach((type) => field.dispatchEvent(new Event(type, { bubbles: true })));
  });
  if (form.focused && !document.querySelector("dialog[open]")) document.getElementById(form.focused)?.focus({ preventScroll: true });
}

function showFirstError() {
  const field = document.querySelector("#main-content .has-error :is(input, select, textarea):not([type='hidden']), dialog[open] .has-error input");
  field?.focus();
}

/* The header stays in place from page to page: copy the parts that may have changed. */
function keepUpToDate(newBody) {
  [".avatar-img", ".company-name", ".user-dropdown-name", ".user-dropdown-company"].forEach((selector) => {
    const current = document.querySelector(`#app-header ${selector}`);
    const next = newBody.querySelector(`#app-header ${selector}`);
    if (current && next && current.outerHTML !== next.outerHTML) current.replaceWith(next.cloneNode(true));
  });
}
