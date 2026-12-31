// A number below the limit, each with the same chance.
export const below = (limit) => {
  const ceiling = 2 ** 32 - (2 ** 32 % limit);
  const [number] = window.crypto.getRandomValues(new Uint32Array(1));
  return number < ceiling ? number % limit : below(limit);
};

export const pick = (list) => list[below(list.length)];

// Copies a text and says so on the button. Without the permission, the text is selected instead.
export async function copy(text, shown, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(shown);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    return;
  }
  button.classList.add("is-done");
  window.setTimeout(() => button.classList.remove("is-done"), 1700);
}

// How strong it is, on a scale of four, from its bits.
export function judge(bits, meter, verdict, words) {
  const level = bits < 50 ? 0 : bits < 72 ? 1 : bits < 100 ? 2 : 3;
  meter.dataset.level = level;
  meter.style.setProperty("--part", Math.min(1, bits / 128).toFixed(3));
  verdict.textContent = words[level];
}
