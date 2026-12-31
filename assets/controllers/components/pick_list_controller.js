import { Controller } from "@hotwired/stimulus";

// A list with a search field above it. Each item carries its words in data-words.
export default class extends Controller {
  static targets = ["search", "item", "empty"];

  search() {
    const words = this.searchTarget.value.trim().toLocaleLowerCase(document.documentElement.lang || "fr").split(/\s+/);
    let shown = 0;
    this.itemTargets.forEach((item) => {
      item.hidden = !words.every((word) => item.dataset.words.includes(word));
      if (!item.hidden) shown += 1;
    });
    this.emptyTarget.hidden = shown > 0;
  }

  // Enter in the search field must not send the form around it.
  ignore(event) {
    event.preventDefault();
  }
}
