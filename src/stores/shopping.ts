import { ref, computed, watch } from "vue";
import { basket, requireConnection, error, report, state } from "./cookbook";
import { change } from "./actions";

const pendingChecks = ref(new Map<string, boolean>());
const checkId = (id: string, key: string) => id + ":" + key;

const pendingOrders = ref(new Map<string, string[]>());
const orderId = (id: string, checked: boolean) => id + ":" + checked;

export const shoppingOrder = computed(() => {
  const b = basket.value;
  if (!b) return { unchecked: [], checked: [] };
  const unchecked =
    pendingOrders.value.get(orderId(b.id, false)) ?? b.shoppingOrder ?? [];
  const checked = new Set(
    pendingOrders.value.get(orderId(b.id, true)) ?? b.checked,
  );
  for (const [id, value] of pendingChecks.value) {
    if (!id.startsWith(b.id + ":")) continue;
    const key = id.slice(b.id.length + 1);
    if (value) checked.add(key);
    else checked.delete(key);
  }
  return { unchecked, checked: [...checked] };
});

watch(
  () => state.value.email,
  () => {
    pendingChecks.value.clear();
    pendingOrders.value.clear();
  },
);

// Keep only the most recent request per item or group while a write is in flight.
async function saveLatest<T>(
  pending: Map<string, T>,
  key: string,
  value: T,
  save: (next: T) => Promise<unknown>,
) {
  if (!requireConnection()) return;
  const saving = pending.has(key);
  pending.set(key, value);
  if (saving) return;
  error.value = "";
  try {
    while (pending.has(key)) {
      const next = pending.get(key)!;
      await save(next);
      if (pending.get(key) === next) break;
    }
  } catch (e) {
    if (pending.has(key)) report(e);
  } finally {
    pending.delete(key);
  }
}

export function reorderShopping(keys: string[], checked: boolean) {
  const id = basket.value.id;
  return saveLatest(pendingOrders.value, orderId(id, checked), keys, (next) =>
    change("reorder", { basket: id, keys: next, checked }),
  );
}

export function setChecked(key: string, checked: boolean) {
  const id = basket.value.id;
  return saveLatest(pendingChecks.value, checkId(id, key), checked, (next) =>
    change("check", { basket: id, key, checked: next }),
  );
}
