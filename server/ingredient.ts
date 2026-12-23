import { normalizeIngredient } from "../shared/ingredients.ts";
export function ingredient(raw: string) {
  const line = raw
    .trim()
    .replace("½", " 1/2")
    .replace("¼", " 1/4")
    .replace("¾", " 3/4")
    .trim();
  const match = line.match(
    /^(?:(\d+)\s+(?=\d+\/))?(\d+(?:[.,]\d+)?)(?:\/(\d+))?\s*/,
  );
  const name = match ? line.slice(match[0].length) : line;
  if (!match || !name || Number(match[3]) === 0)
    return normalizeIngredient({ qty: null, unit: "", name: line });
  const [, whole, num, den] = match;
  const qty =
    Number(whole || 0) + Number(num.replace(",", ".")) / Number(den || 1);
  return normalizeIngredient({ qty, unit: "", name });
}
