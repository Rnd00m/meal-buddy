import { v7 } from "uuid";
import { ref } from "vue";
import { offline, connectionLost } from "@/pwa/pwa";
import { changeRequest } from "@/api/cookbook.api";
import { resolveEdit, type Edit, type BasketEdit } from "@shared/basketEdits";
import {
  appendEdit,
  editsKey,
  forgetEdit,
  readEdits,
} from "@/services/offline";
import type { cookbookSync } from "@/services/sync";
import { basket, snapshot, pendingEdits, error, report } from "./cookbook";

type Sync = ReturnType<typeof cookbookSync>;
let key = "";
let sync: Sync;
let running = false;
export const saving = ref(0);
export const syncing = ref(false);
export const storageWarning = ref(false);

export function resetQueue() {
  key = "";
  pendingEdits.value = [];
  storageWarning.value = false;
}

export async function loadQueue(
  owner: string,
  space: string,
  generation?: string,
) {
  if (!owner || !space) return;
  const next = editsKey(owner, space, generation);
  if (key !== next) resetQueue();
  key = next;
  try {
    const saved = await readEdits(next);
    if (key !== next) return;
    const tokens = new Set(saved.map((e) => e.token));
    pendingEdits.value = [
      ...saved,
      ...pendingEdits.value.filter((e) => !tokens.has(e.token)),
    ];
  } catch {
    storageWarning.value = true;
  }
}

export async function queueEdit(edit: Edit) {
  const current = key;
  if (!current || !basket.value) {
    error.value =
      "Ouvrez votre carnet une fois en ligne avant de modifier ce panier.";
    return false;
  }
  const action: BasketEdit = {
    ...edit,
    basket: basket.value.id,
    token: v7(),
  };
  saving.value++;
  pendingEdits.value = [...pendingEdits.value, action];
  try {
    await appendEdit(current, action);
  } catch {
    storageWarning.value = true;
  } finally {
    saving.value--;
  }
  if (key !== current) return false;
  if (sync) void flushQueue(sync);
  return true;
}

async function replay(current: string, connection: Sync) {
  // A second tab may have sent part of the queue since the last reload.
  const edits = pendingEdits.value;
  const persisted = storageWarning.value ? null : await readEdits(current);
  const tokens = persisted && new Set(persisted.map((edit) => edit.token));
  for (const edit of edits) {
    if (
      offline.value ||
      current !== key ||
      current !==
        editsKey(
          snapshot.value.accountId ?? connection.user,
          connection.space,
          snapshot.value.generation,
        )
    )
      return;
    if (tokens && !tokens.has(edit.token)) {
      await connection.update();
    } else {
      const data = snapshot.value;
      let request;
      try {
        request = resolveEdit(
          data.baskets.find((b) => b.id === edit.basket),
          data.recipes,
          edit,
        );
      } catch (e) {
        report(e);
      }
      if (request) {
        const {
          data: result,
          error: failure,
          status,
        } = await changeRequest({
          ...request,
          token: edit.token,
          expected: connection.space,
        });
        if (current !== key) return;
        if (failure) {
          if (
            !status ||
            status >= 500 ||
            status === 408 ||
            status === 429 ||
            status === 401
          ) {
            connectionLost();
            return;
          }
          error.value = failure.message;
        } else {
          await connection.update(result.stamp);
        }
      }
      if (current !== key) return;
      await forgetEdit(current, edit.token).catch(() => {
        storageWarning.value = true;
      });
    }
    if (current !== key) return;
    pendingEdits.value = pendingEdits.value.filter(
      (e) => e.token !== edit.token,
    );
  }
}

export async function flushQueue(connection: Sync) {
  sync = connection;
  if (
    running ||
    saving.value ||
    offline.value ||
    !key ||
    !pendingEdits.value.length ||
    key !==
      editsKey(
        snapshot.value.accountId ?? connection.user,
        connection.space,
        snapshot.value.generation,
      )
  )
    return;
  running = true;
  syncing.value = true;
  try {
    const current = key;
    const run = () => replay(current, connection);
    if (navigator.locks) await navigator.locks.request(current, run);
    else await run();
  } catch {
    connectionLost();
  } finally {
    running = false;
    syncing.value = false;
    if (!offline.value && pendingEdits.value.length)
      void flushQueue(connection);
  }
}
