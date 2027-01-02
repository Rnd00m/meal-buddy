import { offline, connectionLost } from "@/pwa/pwa";
import type { State, Card, Basket, RecipeTag } from "@shared/model";

import { syncRequest } from "@/api/cookbook.api";
import { queries } from "@/api/client";
import type { Snapshot } from "@shared/api";
type Row<T> = { id: string; created: number; body: T | null };
type Ordered<T> = T & { created: number };

function merge<T extends { id: string }>(items: Ordered<T>[], rows: Row<T>[]) {
  if (!rows.length) return items;
  const map = new Map(items.map((item) => [item.id, item]));
  for (const row of rows) {
    if (row.body === null) map.delete(row.id);
    else map.set(row.id, { ...row.body, id: row.id, created: row.created });
  }
  return [...map.values()].sort((a, b) => b.created - a.created);
}

export function cookbookSync(
  apply: (state: State) => Promise<void>,
  failed: (message: string) => void,
) {
  let user = "",
    space = "",
    revision = 0,
    stamp = "",
    generation = 0;
  let unsubscribe: (() => void) | undefined;
  type CachedBook = State & {
    tags: Ordered<RecipeTag>[];
    recipes: Ordered<Card>[];
    baskets: Ordered<Basket>[];
  };
  const queryKey = () => ["cookbook", user, space] as const;
  queries.setQueryDefaults(["cookbook"], {
    gcTime: Infinity,
    staleTime: Infinity,
  });
  let queue = Promise.resolve();
  // A refresh and a write can report the same commit in either order.
  // Serialize reads and check the stamp only when the previous read has finished.
  function update(signal?: string) {
    const run = generation;
    const task = queue.then(async () => {
      if (run !== generation || !user || signal === stamp) return;
      const { data, error, status } = await syncRequest(
        user,
        space,
        revision,
        queries.getQueryData<CachedBook>(queryKey())?.generation,
      );
      if (run !== generation) return;
      if (
        error &&
        (!status || status >= 500 || status === 408 || status === 429)
      )
        connectionLost();
      if (error && (status === 401 || status === 403 || status === 404))
        throw error;
      if (error || !data)
        throw new Error("Synchronisation impossible. Vérifiez la connexion.");
      const {
        space: next,
        revision: version,
        changes,
        stamp: token,
        ...profile
      } = data as Snapshot;
      const previous = queries.getQueryData<CachedBook>(queryKey());
      const reset =
        next !== space || previous?.generation !== profile.generation;
      const recipes = merge<Card>(
        reset ? [] : (previous?.recipes ?? []),
        changes.filter((c) => c.kind === "recipes"),
      );
      const baskets = merge<Basket>(
        reset ? [] : (previous?.baskets ?? []),
        changes.filter((c) => c.kind === "baskets"),
      );
      const tagChanges = changes.filter((c) => c.kind === "tags");
      let tags: Ordered<RecipeTag>[] = previous?.tags ?? [];
      if (reset || tagChanges.length) {
        tags = merge(reset ? [] : tags, tagChanges);
        // Keep creation order for tags that have not been ranked yet.
        tags.sort(
          (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity),
        );
      }
      if (reset) queries.removeQueries({ queryKey: queryKey(), exact: true });
      space = next;
      revision = version;
      stamp = token;
      const book = queries.setQueryData<CachedBook>(queryKey(), {
        ...profile,
        revision: version,
        recipes,
        baskets,
        tags,
      });
      if (book) await apply(book);
    });
    queue = task.catch(() => {});
    return task;
  }
  function connect(uid: string) {
    if (uid === user) return;
    generation++;
    unsubscribe?.();
    unsubscribe = undefined;
    queries.clear();
    space = "";
    stamp = "";
    revision = 0;
    user = uid;
    if (!uid) return;
    const run = generation;
    const receive = (signal?: string) => {
      if (run === generation && !offline.value)
        void update(signal).catch((e) => failed(e.message));
    };
    const timer = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) receive();
    }, 30000);
    unsubscribe = () => window.clearInterval(timer);
  }
  return {
    connect,
    update,
    get space() {
      return space;
    },
    get user() {
      return user;
    },
  };
}
