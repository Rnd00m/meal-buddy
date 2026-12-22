import { computed } from "vue";
import { basket } from "./cookbook";
import { queueEdit } from "./basketQueue";

export const shoppingOrder = computed(() => ({
  unchecked: basket.value?.shoppingOrder ?? [],
  checked: basket.value?.checked ?? [],
}));

export function reorderShopping(keys: string[], checked: boolean) {
  return queueEdit({ kind: "reorder", keys, checked });
}

export function setChecked(key: string, checked: boolean) {
  return queueEdit({ kind: "check", key, checked });
}
