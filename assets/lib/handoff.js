// A password made in the generator, handed to the "add" form without ever being in an address.
const KEY = "mykeynest:to-add";

export function handOver(password) {
  try {
    sessionStorage.setItem(KEY, password);
  } catch {
    // Without session storage the form simply opens empty.
  }
}

export function takeOver() {
  try {
    const password = sessionStorage.getItem(KEY) || "";
    sessionStorage.removeItem(KEY);
    return password;
  } catch {
    return "";
  }
}
