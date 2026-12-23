export function ingredient(raw: string) {
  const line = raw
    .trim()
    .replace(/(c\.? à (?:soupe|café)) rase(?= de | d['’])/i, "$1")
    .replace("½", " 1/2")
    .replace("¼", " 1/4")
    .replace("¾", " 3/4")
    .trim();
  const match = line.match(
    /^(?:(\d+)\s+(?=\d+\/))?(\d+(?:[.,]\d+)?)(?:\/(\d+))?\s*(kg|kilos?|kilogrammes?|grammes?|gr?\.?|ml|cl|dl|(?:milli|centi|déci)?litres?|l|pi[eè]ces?|unit[eé]s?|c\.? à (?:soupe|café)|gousses?|tranches?|bou\.|gou\.|càs|càc|cuillères? à (?:soupe|café))?(?=\s|$)\s*(?:de |des |du |d['’])?(.+)$/i,
  );
  if (!match) return { qty: null, unit: "", name: raw };
  const [, whole, num, den, unit = "", name] = match;
  return {
    qty: Number(whole || 0) + Number(num.replace(",", ".")) / Number(den || 1),
    unit: unit.replace(/^grammes?$/i, "g").replace(/^litres?$/i, "l"),
    name,
  };
}
