<script setup lang="ts">
import { ref } from "vue";
import { sync } from "@/stores/session";
import { shareRecipe } from "@/api/share.api";
import { report } from "@/stores/cookbook";
import { useNotifications } from "@/composables/useNotifications";
const props = defineProps<{ id: string }>();
const notify = useNotifications(),
  link = ref(""),
  pending = ref(false);
async function update(revoke = false) {
  pending.value = true;
  try {
    const result = await shareRecipe(props.id, sync.space, revoke);
    link.value = result.token ? location.origin + "/share/" + result.token : "";
    if (!link.value) return notify.success("Lien révoqué");
    await navigator.clipboard.writeText(link.value);
    notify.success("Lien copié");
  } catch (e) {
    report(e);
  } finally {
    pending.value = false;
  }
}
</script>
<template>
  <details>
    <summary>Partager la recette</summary>
    <p>
      Toute personne ayant le lien pourra consulter et copier cette recette.
      Créer un lien remplace le précédent.
    </p>
    <PButton :disabled="pending" @click="update()"
      >Créer et copier le lien</PButton
    >
    <PButton variant="text" :disabled="pending" @click="update(true)"
      >Révoquer le lien</PButton
    >
    <input
      v-if="link"
      aria-label="Lien de partage"
      readonly
      :value="link"
      @focus="($event.target as HTMLInputElement).select()"
    />
  </details>
</template>
<style scoped>
summary {
  cursor: pointer;
}
input {
  width: 100%;
  padding: 0.5rem;
}
</style>
