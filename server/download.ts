import { get } from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
type Resource = "page" | "photo" | "photo-head";
export async function download(
  url: URL,
  kind: Resource,
  remaining = 3,
  signal = AbortSignal.timeout(10000),
): Promise<{ bytes: Buffer; url: URL }> {
  const limit = kind === "page" ? 4000000 : 15 * 1024 * 1024;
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
          Number(res.headers["content-length"]) > limit
        ) {
          res.destroy();
          reject(Error());
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > limit) {
            reject(Error());
            request.destroy();
          } else chunks.push(chunk);
        });
        res.on("end", () => resolve({ bytes: Buffer.concat(chunks), url }));
      },
    );
    request.on("error", reject);
  });
}
