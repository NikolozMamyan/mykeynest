import { Controller } from "@hotwired/stimulus"

/* A block the user can hide for good in this browser. */
export default class extends Controller {
  static values = { key: String }

  connect() {
    try {
      if (window.localStorage.getItem(this.keyValue)) this.element.hidden = true
    } catch {
      // Storage is blocked: the block stays visible.
    }
  }

  hide() {
    this.element.hidden = true
    try {
      window.localStorage.setItem(this.keyValue, "1")
    } catch {
      // Hidden until the next visit only.
    }
  }
}
