import {
  defineEventHandler,
  setHeader,
  setResponseStatus,
  type H3Event,
} from "h3";
import { z } from "zod";
import { Fault, ensure } from "../errors.ts";
import { transaction } from "../database/client.ts";
import { objects } from "../adapters/storage.ts";
import { drain } from "../domains/media/cleanup.ts";

function apiFault(error: unknown) {
  if (error instanceof Fault) return error;
  if (
    error instanceof z.ZodError ||
    error instanceof SyntaxError ||
    error instanceof URIError
  )
    return new Fault(422, "Données invalides.");
  const cause = error instanceof Error ? error.cause : null;
  if (
    cause &&
    typeof cause === "object" &&
    "code" in cause &&
    String(cause.code).startsWith("23")
  )
    return new Fault(409, "Données en conflit.");
  return new Fault(503, "Service indisponible.");
}
export function defineApi<T>(handler: (event: H3Event) => Promise<T> | T) {
  return defineEventHandler(async (event) => {
    setHeader(event, "Cache-Control", "private, no-store");
    try {
      const result = await handler(event);
      if (event.method === "DELETE" && process.env.S3_BUCKET)
        await transaction(true, (db) => drain(db, objects())).catch(() =>
          console.warn("Nettoyage des objets différé."),
        );
      return result;
    } catch (error) {
      const fault = apiFault(error);
      setResponseStatus(event, fault.status);
      return {
        message: fault.message,
        error: { code: String(fault.status), message: fault.message },
      };
    }
  });
}
export async function readBytes(event: H3Event, limit: number) {
  const parts: Buffer[] = [];
  let total = 0;
  for await (const part of event.node.req) {
    total += part.length;
    ensure(total <= limit, "Requête trop grande.", 413);
    parts.push(part);
  }
  return Buffer.concat(parts);
}
export async function readJson(event: H3Event, limit = 1048576) {
  const bytes = await readBytes(event, limit);
  return bytes.length
    ? z.record(z.string(), z.unknown()).parse(JSON.parse(bytes.toString()))
    : {};
}
export function webp(event: H3Event, bytes: Buffer) {
  setHeader(event, "Content-Type", "image/webp");
  setHeader(event, "X-Content-Type-Options", "nosniff");
  return bytes;
}
