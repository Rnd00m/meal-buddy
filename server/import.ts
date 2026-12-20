import { get } from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import { extract } from "./extract.ts";
export { extract };
export { ingredient } from "./ingredient.ts";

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
export async function importRecipe(url: string) {
  return extract(await download(new URL(url)));
}
