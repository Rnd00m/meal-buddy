import { ingredient } from "../../shared/ingredient.ts";
import { recipeDurations } from "../../shared/durations.ts";
import { joinSteps } from "../../shared/steps.ts";
import { searchText } from "../../shared/text.ts";
import type { Recipe } from "../../shared/model.ts";
export type Region = "auto" | "ingredients" | "steps";

type Block = { region: Region; text: string };

function duration(text: string, label: string) {
  const match = text.match(
    new RegExp(
      "(?:temps de )?" +
        label +
        "\\s*[:=-]?\\s*(\\d+)\\s*(?:(?:h(?:eures?)?)\\s*(\\d{1,2})?|min(?:utes?)?|mn)\\b",
    ),
  );
  if (!match) return;
  return /h/.test(match[0])
    ? Number(match[1]) * 60 + Number(match[2] ?? 0)
    : Number(match[1]);
}
const quantity = /^(?:\d+(?:[.,/]\d+)?|[½¼¾])\s*(?![.)]\s)/;
const stepNumber = /^(?:étape\s*)?\d{1,2}\s*[.)°:-]\s*/i;
const instruction =
  /^(?:ajout|batt|beurr|chauff|coup|cuir|dress|épluch|étal|faire|faites|fouett|incorpor|laiss|lav|mélang|mett|mix|pel|pétr|port|préchauff|prépar|répart|serv|vers|enfourn)\p{L}*\b/iu;

export function parseScan(blocks: Block[]) {
  let title = "";
  const ingredients: Recipe["ingredients"] = [];
  const steps: string[] = [];
  const notes: string[] = [];
  let section: Region = "auto";
  const metadata = searchText(
    blocks
      .filter((b) => b.region === "auto")
      .map((b) => b.text)
      .join(" "),
  );
  const servings = metadata.match(
    /\b(\d{1,3})\s*(?:pers(?:onnes?)?|parts?|portions?|convives?)\b/,
  )?.[1];
  const prep = duration(metadata, "preparation");
  const cook = duration(metadata, "cuisson");
  const total = duration(metadata, "total");
  for (const block of blocks) {
    if (block.region !== "auto") section = block.region;
    for (const raw of block.text.split(/\r?\n/)) {
      let line = raw.trim().replace(/^[•·▪●*–—-]\s*/, "");
      if (!line) continue;
      const clean = searchText(line);
      if (/^ingredients?\b/.test(clean)) {
        section = "ingredients";
        line = line.replace(/^ingr[ée]dients?\s*[:：]?\s*/i, "");
        if (!line || /^(pour|\()/i.test(line)) continue;
      } else if (
        /^(?:la )?(?:preparation|realisation|instructions?|etapes?|methode|deroule|recette)\s*[:：-]?$/.test(
          clean,
        )
      ) {
        section = "steps";
        continue;
      } else if (
        /^(?:temps (?:de |total)|prep(?:aration)?\.?|cuisson|repos|pour|total|difficulte|[0-9]+\s*(?:pers|parts|portions))\b/.test(
          clean,
        ) &&
        /\d/.test(clean) &&
        !/^pour (?:la|le|les)\b/.test(clean)
      )
        continue;
      if (/^(?:dessert|entree|plat|boisson|petit-dejeuner)s?$/.test(clean))
        continue;
      const numbered = stepNumber.test(line);
      if (
        block.region === "auto" &&
        (numbered || (ingredients.length && instruction.test(line)))
      )
        section = "steps";
      if (section === "auto" && quantity.test(line)) section = "ingredients";
      if (section === "ingredients") {
        for (const item of line.split(/\s*[•▪●]\s*/).filter(Boolean)) {
          const parsed = ingredient(item);
          if (parsed.name) ingredients.push(parsed);
        }
      } else if (section === "steps") {
        const step = line.replace(stepNumber, "");
        if (!step) continue;
        if (!numbered && steps.length && !/[.!?…:]$/.test(steps.at(-1)!))
          steps[steps.length - 1] += " " + step;
        else steps.push(step);
      } else if (!title) title = line;
      else notes.push(line);
    }
  }
  if (!ingredients.length && !steps.length)
    throw new Error(
      "Aucune recette détectée. Recadrez les ingrédients et les étapes séparément.",
    );
  const recipe: Recipe = {
    title,
    description: notes.join("\n").slice(0, 2000),
    image: "",
    category:
      /\b(desserts?|gateau|tiramisu|biscuits?|brownies?|cookies?)\b/.test(
        metadata,
      )
        ? "Dessert"
        : /\bentrees?\b/.test(metadata)
          ? "Entrée"
          : /\bboissons?\b/.test(metadata)
            ? "Boisson"
            : /petit-dejeuner/.test(metadata)
              ? "Petit-déjeuner"
              : "Plat",
    ...recipeDurations(prep, cook, total),
    servings: Number(servings) || 1,
    ingredients,
    steps: joinSteps(steps),
  };
  return {
    recipe,
    warning: [
      !servings && "Portions non détectées, 1 part par défaut.",
      !ingredients.length && "Ingrédients à compléter.",
      !steps.length && "Étapes à compléter.",
      "Vérifiez les quantités et le texte reconnu avant d’enregistrer.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
