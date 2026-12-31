import {
  writes,
  operationFor,
  type Operation,
  type RequestFor,
  type Snapshot,
  type ChangeResult,
} from "@shared/api";
import { RequestError, mutate, queries, request, outcome } from "./client";

export function write<K extends Operation>(
  space: string,
  operation: K,
  input: RequestFor<K>,
  token?: string,
) {
  const route = writes[operation];
  const body: Record<string, unknown> = { ...input };
  const path = route.path.replace(/:(\w+)/g, (_, param: string) => {
    const value = body[param];
    delete body[param];
    return encodeURIComponent(String(value));
  });
  return mutate([space, operation], () =>
    request<ChangeResult>(path, route.method, body, space, token),
  );
}
export function changeRequest({
  act,
  args,
  expected,
  token,
}: {
  act: string;
  args: Record<string, unknown>;
  expected: string;
  token?: string;
}) {
  const operation = operationFor(act, args);
  const parsed = writes[operation].schema.safeParse(args);
  return outcome(
    parsed.success
      ? write(expected, operation, parsed.data, token)
      : Promise.reject(
          new RequestError(422, "INVALID_INPUT", "Données invalides."),
        ),
  );
}
export function syncRequest(
  user: string,
  space: string,
  since: number,
  generation?: string,
) {
  const params = new URLSearchParams({ since: String(since) });
  if (generation) params.set("generation", generation);
  if (space) params.set("space", space);
  return outcome(
    queries.fetchQuery({
      queryKey: ["sync", user, space, since, generation],
      gcTime: 0,
      queryFn: () => request<Snapshot>("/sync?" + params),
    }),
  );
}
