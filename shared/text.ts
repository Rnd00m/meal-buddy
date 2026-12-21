export function clean(value: string) {
  return value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function searchText(value: string) {
  return clean(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("œ", "oe");
}
