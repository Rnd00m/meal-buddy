import { get } from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import type { Recipe } from "../shared/model.ts";

async function download(url: URL, remaining = 3): Promise<string> {
  if (
    remaining < 0 ||
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password
  )
    throw Error();
  const { address, family } = await lookup(url.hostname);
  if (ip.parse(address).range() !== "unicast") throw Error();
  return new Promise((resolve, reject) => {
    const request = get(
      url,
      {
        agent: false,
        family,
        lookup: (_host, _options, done) => done(null, address, family),
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": "MealBuddy/1.0", Accept: "text/html" },
      },
      (res) => {
        res.on("error", reject);
        if (
          res.headers.location &&
          (res.statusCode ?? 0) >= 300 &&
          (res.statusCode ?? 0) < 400
        ) {
          res.destroy();
          try {
            resolve(
              download(new URL(res.headers.location, url), remaining - 1),
            );
          } catch (e) {
            reject(e);
          }
          return;
        }
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error());
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 4000000) request.destroy(Error());
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks).toString()));
      },
    );
    request.on("error", reject);
  });
}
export function ingredient(raw: string) {
  const line = raw
    .trim()
    .replace("½", " 1/2")
    .replace("¼", " 1/4")
    .replace("¾", " 3/4")
    .trim();
  const match = line.match(
    /^(?:(\d+)\s+(?=\d+\/))?(\d+(?:[.,]\d+)?)(?:\/(\d+))?\s*(kg|grammes?|g|ml|cl|litres?|l|c\.? à (?:soupe|café)|gousses?|tranches?|bou\.|gou\.|càs|càc|cuillères? à (?:soupe|café))?(?=\s|$)\s*(?:de |d['’])?(.+)$/i,
  );
  if (!match) return { qty: null, unit: "", name: raw };
  const [, whole, num, den, unit = "", name] = match;
  return {
    qty: Number(whole || 0) + Number(num.replace(",", ".")) / Number(den || 1),
    unit: unit.replace(/^grammes?$/i, "g").replace(/^litres?$/i, "l"),
    name,
  };
}
type Entry = Record<string, unknown>;
const array = (x: unknown) => (Array.isArray(x) ? x : [x]);
function instructions(x: unknown): string[] {
  return array(x).flatMap((v) =>
    typeof v === "string"
      ? [v]
      : v?.text
        ? [String(v.text)]
        : v?.itemListElement
          ? instructions(v.itemListElement)
          : [],
  );
}
function minutes(x: unknown) {
  const m = String(x).match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  return Number(m?.[1] || 0) * 60 + Number(m?.[2] || 0);
}
export function extract(html: string): Recipe {
  const queue: DefaultTreeAdapterMap["node"][] = [parse(html)];
  for (const node of queue) {
    if ("childNodes" in node) queue.push(...node.childNodes);
    if (
      !("tagName" in node) ||
      node.tagName !== "script" ||
      !node.attrs.some((a) => a.value.includes("ld+json"))
    )
      continue;
    const child = node.childNodes[0];
    if (!child || !("value" in child)) continue;
    let entries: Entry[];
    try {
      entries = array(JSON.parse(child.value));
    } catch {
      continue;
    }
    for (const r of entries) {
      if (!r) continue;
      if (r["@graph"]) entries.push(...array(r["@graph"]));
      if (r.mainEntity) entries.push(...array(r.mainEntity));
      if (!array(r["@type"]).includes("Recipe")) continue;
      const image = array(r.image)[0];
      const src = String(image?.url ?? image ?? "");
      return {
        title: String(r.name ?? ""),
        category: "Plat",
        image: src.startsWith("https://") ? src : "",
        servings: Number(String(r.recipeYield).match(/\d+/)?.[0] || 2),
        minutes:
          minutes(r.totalTime) || minutes(r.prepTime) + minutes(r.cookTime),
        ingredients: array(r.recipeIngredient)
          .filter(Boolean)
          .map((x) => ingredient(String(x))),
        steps: instructions(r.recipeInstructions).join("\n\n"),
      };
    }
  }
  throw Error();
}
export async function importRecipe(url: string) {
  return extract(await download(new URL(url)));
}
