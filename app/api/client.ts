import { QueryClient, MutationObserver } from "@tanstack/vue-query";
import { API, SPACE_HEADER, IDEMPOTENCY_HEADER, TIMEOUT_MS } from "@shared/api";
import { authorization } from "@/services/supabase";
export const queries = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      networkMode: "always",
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
    mutations: { retry: false, networkMode: "always", gcTime: 0 },
  },
});
export class RequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  space?: string,
  token?: string,
): Promise<T> {
  const headers = await authorization();
  if (token) headers.set(IDEMPOTENCY_HEADER, token);
  if (space) headers.set(SPACE_HEADER, space);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const result = await fetch(API + path, {
    method,
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await result.json().catch(() => null);
  if (!result.ok) {
    const err = json?.error ?? json;
    throw new RequestError(
      result.status,
      err?.code ?? "HTTP",
      err?.message ?? "Service indisponible.",
    );
  }
  return json;
}
export async function outcome<T>(task: Promise<T>) {
  try {
    return { data: await task, error: null, status: 200 } as const;
  } catch (e) {
    const error =
      e instanceof RequestError
        ? e
        : new RequestError(0, "NETWORK", "Erreur de connexion.");
    return { error, data: null, status: error.status } as const;
  }
}
export function mutate<T>(key: string[], fn: () => Promise<T>) {
  return new MutationObserver<T, Error, void>(queries, {
    mutationKey: key,
    mutationFn: fn,
  }).mutate();
}
