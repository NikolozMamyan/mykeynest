/* How hard a password is to guess. It is taken apart as an attacker would: known passwords, words, years and
   keys in a row first, then single characters. The cheapest way to put it together gives the number of tries. */

// The most used ones, the first ones first.
const COMMON = `123456 123456789 azerty 12345678 password 1234567890 azertyuiop qwerty motdepasse 111111 loulou 000000 1234567 soleil
doudou 123123 bonjour marseille chouchou admin 654321 nicolas camille iloveyou jetaime 12345 abc123 qwertyuiop welcome letmein
monkey dragon football master sunshine princess superman batman starwars shadow michael jordan charlie liverpool chelsea arsenal
thomas julien alexandre pierre maxime romain antoine kevin guillaume sebastien olivier laurent vincent philippe christophe
nathalie isabelle sandrine valerie stephanie celine aurelie virginie sophie caroline marine pauline justine manon chloe emma
lea lucas hugo louis jules arthur gabriel raphael adam ethan noah sarah laura marie julie claire alice lucie jean paul michel
patrick bernard daniel alain robert catherine christine martine sylvie monique francoise anne karim mohamed yasmine ines
paris lyon toulouse bordeaux lille nantes nice strasbourg rennes montpellier france london summer winter spring autumn
printemps ete hiver automne janvier juillet decembre vacances amour bebe chocolat coucou caramel biscuit princesse papillon mamour cheval licorne minou
chaton choupette tigrou snoopy naruto pokemon zidane ronaldo messi mbappe google facebook instagram gmail iphone samsung
windows internet ordinateur secret changeme test temp guest root user login server entreprise compta bureau maison boutique
atelier societe contact info office company welcome1 hello flower lovely freedom whatever trustno1 baseball hockey soccer
killer pepper ginger cookie banana orange apple cheese computer matrix tigger buster hunter harley ranger thunder jessica
jennifer ashley amanda nicole andrew joshua matthew george daniel1 motdepasse1 password1 azerty123 qwerty123 admin123`.split(/\s+/);

// Keys that follow each other, on the keyboards and in the alphabet.
const ROWS = ["azertyuiop", "qsdfghjklm", "wxcvbn", "qwertyuiop", "asdfghjkl", "zxcvbnm", "abcdefghijklmnopqrstuvwxyz", "01234567890"];
const BACK = ROWS.map((row) => [...row].reverse().join(""));
const LEET = { "@": "a", 4: "a", 3: "e", "€": "e", 1: "i", "!": "i", 0: "o", 5: "s", $: "s", 7: "t" };

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const straight = (text) => [...text].map((letter) => LEET[letter] ?? letter).join("");
const capitals = (piece) => (!/\p{Lu}/u.test(piece) ? 0 : /^\p{Lu}[^\p{Lu}]*$|^\P{Ll}+$/u.test(piece) ? 1 : 3);

// What a piece is, and what it costs to guess, in bits.
function read(piece, ranks) {
  const low = plain(piece);
  const word = straight(low);
  const rank = ranks.get(low) ?? ranks.get(word);
  if (rank !== undefined && piece.length > 2 && /\p{L}|\d{5}/u.test(low)) {
    return { kind: rank <= COMMON.length ? "common" : "word", bits: Math.log2(rank + 1) + capitals(piece) + (low === word || ranks.has(low) ? 0 : 1) };
  }
  if (/^(19[4-9]\d|20[0-4]\d)$/.test(piece)) return { kind: "year", bits: 6 };
  if (/^(0[1-9]|[12]\d|3[01])[-/.]?(0[1-9]|1[0-2])([-/.]?(19|20)?\d\d)?$/.test(piece) && piece.length > 3) return { kind: "date", bits: 8.5 + (piece.replace(/\D/g, "").length > 4 ? 6 : 0) };
  if (piece.length > 2) {
    if (/^(.)\1+$/u.test(low)) return { kind: "same", bits: 5 + Math.log2(piece.length) };
    if ([...ROWS, ...BACK].some((row) => row.includes(low))) return { kind: "row", bits: 5 + Math.log2(piece.length) + capitals(piece) };
  }
  return null;
}

// How many characters an attacker has to try at each place.
function alphabet(text) {
  return (/[a-z]/.test(text) ? 26 : 0) + (/[A-Z]/.test(text) ? 26 : 0) + (/\d/.test(text) ? 10 : 0) + (/[^\p{L}\d]/u.test(text) ? 33 : 0) + (/[^\p{ASCII}]/u.test(text) ? 60 : 0) || 1;
}

// The cheapest way to put the password together, piece by piece.
function cut(password, ranks) {
  const letters = [...password];
  const single = Math.log2(alphabet(password));
  const best = [{ bits: 0, pieces: [] }];
  for (let end = 1; end <= letters.length; end += 1) {
    const last = best[end - 1];
    const loose = last.pieces.at(-1)?.kind === "free";
    best[end] = {
      bits: last.bits + single,
      pieces: loose ? [...last.pieces.slice(0, -1), { kind: "free", text: last.pieces.at(-1).text + letters[end - 1] }] : [...last.pieces, { kind: "free", text: letters[end - 1] }],
    };
    for (let start = Math.max(0, end - 20); start < end - 2; start += 1) {
      const text = letters.slice(start, end).join("");
      const found = read(text, ranks);
      if (!found) continue;
      // Each new piece also has to be put in its place.
      const bits = best[start].bits + found.bits + (start ? 1 : 0);
      if (bits < best[end].bits) best[end] = { bits, pieces: [...best[start].pieces, { kind: found.kind, text }] };
    }
  }
  return { ...best[letters.length], single };
}

export function measure(password, words = []) {
  // Every word of the lists is as likely as another; the most used passwords come in their order.
  const ranks = new Map([...words.map((word) => [word, COMMON.length + words.length]), ...COMMON.map((word, index) => [word, index + 1])]);
  const whole = cut(password, ranks);
  // Words with the same sign between them: the sign is only guessed once.
  const sign = password.match(/([^\p{L}\d]).+\1/u)?.[1];
  const parts = sign ? password.split(sign).filter(Boolean) : [];
  if (parts.length < 3) return whole;
  const cuts = parts.map((part) => cut(part, ranks));
  const bits = cuts.reduce((sum, part) => sum + part.bits, Math.log2(33));
  return bits < whole.bits ? { bits, pieces: cuts.flatMap((part) => part.pieces), single: whole.single } : whole;
}

const YEAR = 31557600;
const STEPS = [["second", 1, 60], ["minute", 60, 60], ["hour", 3600, 24], ["day", 86400, 31], ["month", YEAR / 12, 12], ["year", YEAR, 1e6]];

// From bits to a time, found halfway: { unit, count }.
export function time(bits, rate = 1e11) {
  const seconds = 2 ** (bits - 1) / rate;
  if (seconds < 1) return { unit: "now", count: 0 };
  for (const [unit, size, limit] of STEPS) if (seconds / size < limit) return { unit, count: seconds / size };
  return seconds / YEAR < 1.38e10 ? { unit: "years", count: seconds / YEAR } : { unit: "universe", count: 0 };
}
