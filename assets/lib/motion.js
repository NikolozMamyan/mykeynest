const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

/** Puts the items of a list in a new order: each one glides from its old place. */
export function reorder(list, items) {
  const before = new Map(items.map((item) => [item, item.offsetTop]));
  list.append(...items);
  if (calm.matches) return;
  items.forEach((item) => {
    const way = before.get(item) - item.offsetTop;
    if (way) item.animate([{ transform: `translateY(${way}px)` }, { transform: "none" }], { duration: 560, easing: "cubic-bezier(.3, 1.35, .5, 1)" });
  });
}

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789#%&*+?@";

/** Shows a secret by turning random signs into its letters, one after the other. Returns how to stop. */
export function decipher(element, secret) {
  const letters = [...secret];
  if (calm.matches || document.hidden) {
    element.textContent = secret;
    return () => {};
  }
  const duration = Math.min(720, 320 + letters.length * 14);
  const start = performance.now();
  let frame = 0;
  let drawn = -Infinity;
  const draw = (now) => {
    const known = Math.floor(((now - start) / duration) * letters.length);
    if (known >= letters.length) {
      element.textContent = secret;
      return;
    }
    if (now - drawn > 42) {
      drawn = now;
      element.textContent = letters.map((letter, i) => (i < known ? letter : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join("");
    }
    frame = requestAnimationFrame(draw);
  };
  draw(start);
  return () => cancelAnimationFrame(frame);
}
