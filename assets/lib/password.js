// Same points as SecurityCheckerService::scorePassword(), so that the meter
// of a form and the security check never disagree.
const COMMON = ["password", "123456", "123456789", "qwerty", "azerty", "admin", "welcome", "iloveyou"];

export function scorePassword(password, about = []) {
  const length = [...password].length;
  let score = length >= 16 ? 40 : length >= 12 ? 30 : length >= 10 ? 20 : length >= 8 ? 10 : 0;
  score += [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter((kind) => kind.test(password)).length * 10;

  const lower = password.toLowerCase();
  if (COMMON.includes(lower)) score -= 50;
  if (about.some((word) => word && word.length >= 3 && lower.includes(word.toLowerCase()))) score -= 20;
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|qwerty|azerty)/i.test(password)) score -= 15;
  if (/(.)\1\1/.test(password)) score -= 10;

  return Math.max(0, Math.min(100, score));
}

export function passwordLevel(score) {
  return score >= 80 ? 4 : score >= 60 ? 3 : score >= 40 ? 2 : 1;
}

function randomIndex(size) {
  const limit = Math.floor(0x100000000 / size) * size;
  const draw = new Uint32Array(1);
  do crypto.getRandomValues(draw); while (draw[0] >= limit);
  return draw[0] % size;
}

const KINDS = { lower: "abcdefghijklmnopqrstuvwxyz", upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", digits: "0123456789", symbols: "!@#$%&*-_=+?" };

/** By default look-alike characters (l, 1, O, 0…) are left out: some passwords end up typed by hand. */
export function generatePassword(length = 18, kinds = Object.keys(KINDS), clear = true) {
  const sets = kinds.map((kind) => (clear ? KINDS[kind].replace(/[Il1O0]/g, "") : KINDS[kind]));
  const all = sets.join("");
  const characters = sets.map((set) => set[randomIndex(set.length)]);
  while (characters.length < length) characters.push(all[randomIndex(all.length)]);
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const other = randomIndex(index + 1);
    [characters[index], characters[other]] = [characters[other], characters[index]];
  }

  return characters.join("");
}
