import { ingredient } from "../../shared/ingredient.ts";
import { recipeDurations } from "../../shared/durations.ts";
import { joinSteps } from "../../shared/steps.ts";
import { searchText } from "../../shared/text.ts";
import type { Recipe } from "../../shared/model.ts";
export type Region = "auto" | "ingredients" | "steps";

export type Block = { region: Region; text: string };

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
const quantity = /^(?:\d|[½¼¾])/;
const stepNumber = /^(?:étape\s*)?\d{1,2}\s*[.)°:-](?!\d)\s*/i;
const instruction =
  /^(?:commenc|réalis|plac(?:er|ez)|roul(?:er|ez)|découp|ajout|batt|beurr(?:er|ez)|chauff|coup|cuir|dress|épluch|étal|faire|faites|fouett|incorpor|laiss|lav|mélang|mett|mix|pel|pétr|port|préchauff|prépar|répart|serv|vers|enfourn|dans un[e]? )\p{L}*/iu;
const heading =
  /^(?:la )?(?:preparation|realisation|instructions?|etapes?|methode|deroule|progression|marche a suivre|mode operatoire|recette)\s*[:：-]?$/;
const portions =
  /\b(\d{1,3})\s*(?:pers(?:onnes?)?|parts?|portions?|convives?|pieces?|couverts?)\b/;
const ready = /^prete? en\s+\d/;
const subheading = /^pour (?:(?:la|le|les)\s+|l['’])/;

// A second title followed by its own serving count or duration starts another recipe.
function recipeLines(text: string) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  let hasRecipe = false;
  for (let index = 0; index < lines.length; index++) {
    const clean = searchText(lines[index]);
    if (hasRecipe && (ready.test(clean) || /^pour \d+ pers/.test(clean))) {
      return lines.slice(0, index - 1);
    }
    if (
      index > 0 &&
      (heading.test(clean) ||
        (instruction.test(lines[index].trim()) && !/^prep.*\d/.test(clean)))
    )
      hasRecipe = true;
  }
  return lines;
}

// A technical sheet may put the product before the unit and quantity.
function productFirst(line: string) {
  const match = line.match(
    /^(\p{L}[\p{L} '’-]*?)\s*[:|]?\s+(?:(kg|mg|g|ml|cl|dl|l)\s+(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(kg|mg|g|ml|cl|dl|l))$/iu,
  );
  return (
    match && [match[3] ?? match[4], match[2] ?? match[5], match[1]].join(" ")
  );
}

// OCR sometimes interleaves parallel bulleted lists row by row.
function columns(lines: string[]) {
  const result: string[] = [];
  for (let i = 0; i < lines.length;) {
    const left: string[] = [],
      right: string[] = [];
    while (i < lines.length && /^\s*[-–—•▪●]/.test(lines[i])) {
      const row = lines[i++].trim().split(/\s+(?=[-–—•▪●]\s*[\p{L}\d])/u);
      left.push(row[0]);
      right.push(...row.slice(1));
    }
    if (!left.length) result.push(lines[i++]);
    else if (right.length >= 2) {
      if (
        result.length > 1 &&
        !quantity.test(result.at(-1)!.trim()) &&
        !portions.test(searchText(result.at(-1)!)) &&
        !searchText(result.at(-1)!).startsWith("ingredients") &&
        left.some((row) => /^[-–—•▪●]\s*\d/.test(row)) &&
        portions.test(searchText(result.at(-2)!))
      )
        result.pop();
      result.push(...left, ...right);
    } else result.push(...lines.slice(i - left.length, i));
  }
  return result;
}

function readIngredient(line: string) {
  return ingredient(
    line
      .replace(/^(\d+)\s*[€c]\.?\s*[àaâ]\s*([sc])\.?\s+/i, "$1 c. à $2. ")
      .replace(/\s+([oO]u)\s+/g, " ou "),
  );
}

// Consecutive photos of a long recipe often overlap by a few lines.
function withoutOverlap(previous: string[], current: string[]) {
  const before = previous.map(searchText);
  const after = current.map(searchText);
  for (let n = Math.min(before.length, after.length); n > 0; n--) {
    if (n === 1 && after[0].length < 10) break;
    if (
      after
        .slice(0, n)
        .every((line, i) => line === before[before.length - n + i])
    )
      return current.slice(n);
  }
  return current;
}

export function parseScan(blocks: Block[]) {
  let title = "";
  const items: string[] = [];
  const steps: string[] = [];
  const notes: string[] = [];
  let section: Region = "auto";
  let uncertain = false;
  const metadata: string[] = [];
  let previousPage: string[] = [];
  for (const block of blocks) {
    if (block.region !== "auto") section = block.region;
    const lines =
      block.region === "steps"
        ? recipeLines(block.text)
        : columns(recipeLines(block.text));
    const fresh = withoutOverlap(previousPage, lines);
    previousPage = lines;
    for (const raw of fresh) {
      const bullet = /^\s*[•·▪●*–—-]\s*/.test(raw);
      let line = raw.trim().replace(/^[•·▪●*–—-]\s*/, "");
      const clean = searchText(line);
      if (/^ingredients?\b/.test(clean)) {
        section = "ingredients";
        metadata.push(clean);
        line = line.replace(/^ingr[ée]dients?\s*[:：]?\s*/i, "");
        if (/^unit[eé].*quantit[eé]/i.test(line)) continue;
        if (!line || /^(pour|\()/i.test(line)) continue;
      } else if (heading.test(clean)) {
        section = "steps";
        continue;
      } else if (
        (ready.test(clean) ||
          portions.test(clean) ||
          /^(?:temps (?:de |total)|prep(?:aration)?\.?|cuisson|repos|total|difficulte)\b/.test(
            clean,
          )) &&
        /\d/.test(clean)
      ) {
        metadata.push(clean);
        continue;
      }
      if (/^(?:dessert|entree|plat|boisson|petit-dejeuner)s?$/.test(clean)) {
        metadata.push(clean);
        continue;
      }
      if (section === "ingredients" && subheading.test(clean)) continue;
      const reversed = section === "steps" ? null : productFirst(line);
      if (reversed) line = reversed;
      const numbered = stepNumber.test(line);
      if (
        block.region === "auto" &&
        (numbered ||
          (items.length &&
            (!bullet ||
              /^(?:mélanger|ajouter|faire|verser|étaler|cuire|préparer|préchauffer)\b/i.test(
                line,
              )) &&
            instruction.test(line)))
      )
        section = "steps";
      if (section === "auto" && (quantity.test(line) || bullet))
        section = "ingredients";
      if (section === "ingredients") {
        // OCR often reads a printed half as a percent sign or a pair of letters.
        if (/^(?:%e?|[Yy]e|[Vv]2)\s/.test(line)) {
          line = line.replace(/^\S+\s/, "½ ");
          uncertain = true;
        }
        const previous = items.at(-1);
        const wrapped =
          previous &&
          !bullet &&
          !quantity.test(line) &&
          (/^\s{2}/.test(raw) ||
            /(?:,| (?:de|et|ou|en|à))$/i.test(previous) ||
            /^(?:ou |de |d['’]|et |en |émincé|haché|rincé|égoutté|dénoyauté|pelé|coupé)/i.test(
              line,
            ));
        if (wrapped) items[items.length - 1] += " " + line;
        else items.push(...line.split(/\s*[•▪●]\s*/).filter(Boolean));
      } else if (section === "steps") {
        const step = line
          .replace(stepNumber, "")
          .replace(/\s+\.(?=\p{Lu})/gu, ". ");
        if (!step) continue;
        if (
          !numbered &&
          !bullet &&
          !instruction.test(step) &&
          !/^(?:pendant ce temps|pour (?:cela|le montage)|[àa] déguster)/i.test(
            step,
          ) &&
          steps.length &&
          !/[.!?…:]$/.test(steps.at(-1)!)
        )
          steps[steps.length - 1] += " " + step;
        else steps.push(step);
      } else if (!title) title = line;
      else notes.push(line);
    }
  }
  const ingredients = items.map(readIngredient).filter((item) => item.name);
  if (!ingredients.length && !steps.length)
    throw new Error(
      "Aucune recette détectée. Recadrez les ingrédients et les étapes séparément.",
    );
  const info = metadata.join(" ");
  const servings = info.match(portions)?.[1];
  const prep = duration(info, "prep(?:aration|\\.)?");
  const cook = duration(info, "cuisson");
  const total = duration(info, "(?:total|prete? en)");
  const category = searchText([title, info].join(" "));
  const recipe: Recipe = {
    title,
    description: notes.join("\n").slice(0, 2000),
    image: "",
    category:
      /\b(desserts?|gateau|tiramisu|biscuits?|brownies?|cookies?)\b/.test(
        category,
      )
        ? "Dessert"
        : /\bentrees?\b/.test(category)
          ? "Entrée"
          : /\bboissons?\b/.test(category)
            ? "Boisson"
            : /petit-dejeuner/.test(category)
              ? "Petit-déjeuner"
              : "Plat",
    ...recipeDurations(prep, cook, total),
    servings: Number(servings) || 1,
    ingredients,
    steps: joinSteps(steps).replace(/\bjusqu\s*€\s+ce\b/gi, "jusqu’à ce"),
  };
  return {
    recipe,
    warning: [
      uncertain && "Fraction incertaine interprétée comme ½.",
      !servings && "Portions non détectées, 1 part par défaut.",
      !ingredients.length && "Ingrédients à compléter.",
      !steps.length && "Étapes à compléter.",
      "Vérifiez les quantités et le texte reconnu avant d’enregistrer.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}
