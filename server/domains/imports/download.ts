import { get } from "node:https";
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import {
  MAX_PAGE_BYTES,
  MAX_SOURCE_PHOTO_BYTES,
} from "../../../shared/importLimits.ts";

export const MAX_REDIRECTS = 3;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const MAX_HEADER_BYTES = 16 * 1024;
const HEADER_SEPARATOR = "\r\n\r\n";

type Resource = "page" | "photo" | "photo-head";
export class PublisherRateLimit extends Error {}
type Download = { bytes: Buffer; url: URL; truncated?: boolean };

export function parseHeaders(buffer: Buffer) {
  const end = buffer.indexOf(HEADER_SEPARATOR);
  const headerBytes = end === -1 ? buffer.length : end;
  if (headerBytes > MAX_HEADER_BYTES)
    throw new Error("En-têtes HTTP trop volumineux");
  if (end === -1) return;

  const text = buffer.toString("latin1", 0, end);
  return {
    status: Number(text.match(/^HTTP\/[\d.]+ (\d{3})/)?.[1]),
    location: text.match(/^location:[ \t]*(.+)$/im)?.[1]?.trim(),
    retryAfter: /^retry-after:/im.test(text),
    rest: buffer.subarray(end + HEADER_SEPARATOR.length),
  };
}

// A page may contain a complete recipe before a long comment thread.
// A photo must always be downloaded in full.
function downloadBody(url: URL, kind: Resource) {
  const limit = kind === "page" ? MAX_PAGE_BYTES : MAX_SOURCE_PHOTO_BYTES;
  const chunks: Buffer[] = [];
  let size = 0;
  return {
    append(chunk: Buffer) {
      const truncated = size + chunk.length > limit;
      if (truncated && kind !== "page")
        throw new Error("Photo trop volumineuse");
      chunks.push(truncated ? chunk.subarray(0, limit - size) : chunk);
      size += chunk.length;
      return truncated;
    },
    finish(): Download {
      return { bytes: Buffer.concat(chunks), url, truncated: size > limit };
    },
  };
}

// Pin the connection to the validated IP. Redirects go back through download()
// for a fresh URL and DNS check, regardless of which client is available.
async function downloadWithCurl(
  url: URL,
  address: string,
  kind: Resource,
  remaining: number,
  signal: AbortSignal,
): Promise<Download | undefined> {
  const child = spawn(
    "curl",
    [
      "--disable",
      "--silent",
      "--include",
      "--globoff",
      "--noproxy",
      "*",
      "--proto",
      "=https",
      "--connect-to",
      "::" + (address.includes(":") ? "[" + address + "]" : address) + ":443",
      ...(kind === "photo-head" ? ["--head"] : []),
      "--url",
      url.href,
    ],
    { signal, stdio: ["ignore", "pipe", "ignore"] },
  );
  const exit = new Promise<number | null | "missing">((resolve) => {
    child.once("error", (error: NodeJS.ErrnoException) =>
      resolve(error.code === "ENOENT" ? "missing" : null),
    );
    child.once("close", resolve);
  });
  let headers: Buffer | undefined = Buffer.alloc(0);
  const body = downloadBody(url, kind);
  try {
    for await (const data of child.stdout) {
      let chunk: Buffer = data;
      while (headers) {
        headers = Buffer.concat([headers, chunk]);
        const parsed = parseHeaders(headers);
        if (!parsed) break;
        const { status, location, retryAfter, rest } = parsed;
        chunk = rest;
        if (status >= 100 && status < 200) {
          headers = Buffer.alloc(0);
          continue;
        }
        if (status >= 300 && status < 400 && location)
          return download(new URL(location, url), kind, remaining - 1, signal);
        if (status === 429) throw new PublisherRateLimit();
        // Some public sites decline curl but accept the application's own
        // identified HTTPS client. Never retry a rate limit or Retry-After.
        if (status === 403 && !retryAfter) return undefined;
        if (status !== 200) throw Error();
        headers = undefined;
      }
      if (headers) continue;
      if (body.append(chunk)) return body.finish();
    }
    const result = await exit;
    if (result === "missing") return undefined;
    if (result !== 0 || headers) throw Error();
    return body.finish();
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

export async function download(
  url: URL,
  kind: Resource,
  remaining = MAX_REDIRECTS,
  signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
): Promise<Download> {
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
  const response = await downloadWithCurl(
    url,
    address,
    kind,
    remaining,
    signal,
  );
  if (response) return response;
  // Use the same validated address and deadline for the native client.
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
          (kind !== "page" &&
            Number(res.headers["content-length"]) > MAX_SOURCE_PHOTO_BYTES)
        ) {
          res.destroy();
          reject(res.statusCode === 429 ? new PublisherRateLimit() : Error());
          return;
        }
        const body = downloadBody(url, kind);
        res.on("data", (chunk: Buffer) => {
          try {
            if (!body.append(chunk)) return;
            resolve(body.finish());
          } catch (error) {
            reject(error);
          }
          res.destroy();
        });
        res.on("end", () => resolve(body.finish()));
      },
    );
    request.on("error", reject);
  });
}
