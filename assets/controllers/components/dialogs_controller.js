import { Controller } from "@hotwired/stimulus";

// Opens and closes the <dialog> elements of a page. The auto value names the
// one to reopen when the server sends a form back with an error.
export default class extends Controller {
  static values = { auto: String };

  connect() {
    if (this.autoValue) document.getElementById(this.autoValue)?.showModal();
  }

  open({ params }) {
    document.getElementById(params.id).showModal();
  }

  close(event) {
    event.currentTarget.closest("dialog").close();
  }

  backdrop(event) {
    if (event.target === event.currentTarget) event.currentTarget.close();
  }
}
