import { get } from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import { pageLimit } from "./extract.ts";
type Resource = "page" | "photo" | "photo-head";
export class PublisherRateLimit extends Error {}
export async function download(
  url: URL,
  kind: Resource,
  remaining = 3,
  signal = AbortSignal.timeout(10000),
): Promise<{ bytes: Buffer; url: URL; truncated?: boolean }> {
  const limit = kind === "page" ? pageLimit : 15 * 1024 * 1024;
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
        method: kind === "photo-head" ? "HEAD" : "GET",
        agent: false,
        family,
        lookup: (_host, _options, done) => done(null, address, family),
        signal,
        headers: {
          "User-Agent": "MealBuddy/1.0",
          Accept:
            kind === "page"
              ? "text/html"
              : "image/webp,image/jpeg,image/png,image/avif,image/gif",
        },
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
              download(
                new URL(res.headers.location, url),
                kind,
                remaining - 1,
                signal,
              ),
            );
          } catch (e) {
            reject(e);
          }
          return;
        }
        if (
          res.statusCode !== 200 ||
          (kind !== "page" && Number(res.headers["content-length"]) > limit)
        ) {
          res.destroy();
          reject(res.statusCode === 429 ? new PublisherRateLimit() : Error());
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          if (size + chunk.length > limit) {
            if (kind === "page") {
              // A long comment thread can follow a complete JSON-LD recipe.
              chunks.push(chunk.subarray(0, limit - size));
              resolve({ bytes: Buffer.concat(chunks), url, truncated: true });
            } else reject(Error());
            res.destroy();
            return;
          }
          size += chunk.length;
          chunks.push(chunk);
        });
        res.on("end", () => resolve({ bytes: Buffer.concat(chunks), url }));
      },
    );
    request.on("error", reject);
  });
}
