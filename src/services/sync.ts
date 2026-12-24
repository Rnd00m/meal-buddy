import { offline, connectionLost } from "@/pwa/pwa";
import type { State, Card, Basket, RecipeTag } from "@shared/model";
import { client } from "./supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";

type Row<T> = { id: string; created: number; body: T | null };
type Change =
  | (Row<RecipeTag> & { kind: "tags" })
  | (Row<Card> & { kind: "recipes" })
  | (Row<Basket> & { kind: "baskets" });
type Snapshot = Omit<State, "recipes" | "baskets" | "tags"> & {
  space: string;
  revision: number;
  stamp: string;
  changes: Change[];
};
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
  let channel: RealtimeChannel | undefined;
  let tags: Ordered<RecipeTag>[] = [],
    recipes: Ordered<Card>[] = [],
    baskets: Ordered<Basket>[] = [];
  let queue = Promise.resolve();
  // HTTP replies and Realtime can report the same commit in either order.
  // Serialize reads and check the stamp only when the previous read has finished.
  function update(signal?: string) {
    const run = generation;
    const task = queue.then(async () => {
      if (run !== generation || !user || signal === stamp) return;
      const { data, error, status } = await client()
        .rpc("meal_sync", {
          known_space: space || null,
          since: revision,
        })
        .abortSignal(AbortSignal.timeout(12000));
      if (run !== generation) return;
      if (
        error &&
        (!status || status >= 500 || status === 408 || status === 429)
      )
        connectionLost();
      if (error || !data)
        throw new Error(
          "Synchronisation impossible. Vérifiez la connexion et les migrations Supabase.",
        );
      const {
        space: next,
        revision: version,
        changes,
        stamp: token,
        ...profile
      } = data as Snapshot;
      const reset = next !== space;
      recipes = merge(
        reset ? [] : recipes,
        changes.filter((c) => c.kind === "recipes"),
      );
      baskets = merge(
        reset ? [] : baskets,
        changes.filter((c) => c.kind === "baskets"),
      );
      const tagChanges = changes.filter((c) => c.kind === "tags");
      if (reset || tagChanges.length) {
        tags = merge(reset ? [] : tags, tagChanges);
        // Keep creation order for tags that have not been ranked yet.
        tags.sort(
          (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity),
        );
      }
      space = next;
      revision = version;
      stamp = token;
      await apply({ ...profile, recipes, baskets, tags });
    });
    queue = task.catch(() => {});
    return task;
  }
  function connect(uid: string) {
    if (uid === user) return;
    generation++;
    if (channel) void client().removeChannel(channel);
    channel = undefined;
    space = "";
    stamp = "";
    revision = 0;
    tags = [];
    recipes = [];
    baskets = [];
    user = uid;
    if (!uid) return;
    const run = generation;
    const receive = (signal?: string) => {
      if (run === generation && !offline.value)
        void update(signal).catch((e) => failed(e.message));
    };
    channel = client()
      .channel("cookbook:" + uid + ":" + run)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "meal_signals",
          filter: "user_id=eq." + uid,
        },
        (event) => receive(event.new.stamp),
      )
      .subscribe((status) => {
        // Also catch up on updates missed while offline.
        if (status === "SUBSCRIBED") receive();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
          failed("Temps réel interrompu. Reconnexion en cours…");
      });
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
