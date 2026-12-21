<script setup lang="ts">
import { computed, ref, watch } from "vue";
import InputText from "primevue/inputtext";
import { useConfirm } from "primevue/useconfirm";
import { Check, Pencil, Plus, Tags, Trash2, X } from "@lucide/vue";
import { busy, send, state } from "./store";
import { useNotifications } from "./notifications";
import { searchText } from "../shared/ingredients";
import type { RecipeTag, Card } from "../shared/model";
import ReorderList from "./ReorderList.vue";
import TagChoices from "./TagChoices.vue";
import TagBadge from "./TagBadge.vue";
import RecipeTags from "./RecipeTags.vue";

const props = defineProps<{ manage?: boolean; preview?: Card }>();
const model = defineModel<string[]>({ default: () => [] });
const assigned = computed(() =>
  props.preview ? (props.preview.tagIds ?? []) : model.value,
);
const iconOnly = computed(() => props.manage || assigned.value.length > 0);
const buttonTitle = computed(() =>
  props.manage
    ? "Gérer les tags"
    : props.preview
      ? "Ajouter ou retirer des tags"
      : "Choisir les tags",
);
const selected = ref<string[]>([]);
let original: string[] = [];
function show() {
  original = [...assigned.value];
  selected.value = [...original];
  reset();
  visible.value = true;
}
function apply(next: string[], previous: string[]) {
  if (props.preview) {
    const added = next.filter((id) => !previous.includes(id));
    const removed = previous.filter((id) => !next.includes(id));
    if (added.length || removed.length) {
      return send(
        "patchRecipeTags",
        { id: props.preview.id, added, removed },
        () => {
          visible.value = false;
          notify.success("Tags de la recette mis à jour");
        },
      );
    }
  } else if (!props.manage) model.value = next;
  visible.value = false;
}
function detach(id: string) {
  apply(
    assigned.value.filter((tagId) => tagId !== id),
    assigned.value,
  );
}
const visible = ref(false);
const name = ref("");
const palette = [
  "#e4572e",
  "#d99b18",
  "#439056",
  "#008889",
  "#3570c5",
  "#8047c8",
  "#c23776",
];
const color = ref(palette[0]);
const editing = ref<string>();
const notify = useNotifications();
const confirm = useConfirm();
const label = computed(() => name.value.trim().replace(/\s+/g, " "));
const pendingOrder = ref<RecipeTag[]>();
const matching = computed(() =>
  (pendingOrder.value ?? state.value.tags).filter((tag) =>
    searchText(tag.name).includes(searchText(label.value)),
  ),
);
const existing = computed(() =>
  matching.value.find(
    (tag) => tag.name.toLowerCase() === label.value.toLowerCase(),
  ),
);

watch(
  () => state.value.tags,
  (tags) => {
    const ids = new Set(tags.map((t) => t.id));
    selected.value = selected.value.filter((id) => ids.has(id));
    if (
      !props.manage &&
      !props.preview &&
      model.value.some((id) => !ids.has(id))
    )
      model.value = model.value.filter((id) => ids.has(id));
    if (editing.value && !tags.some((tag) => tag.id === editing.value)) reset();
  },
  { immediate: true },
);
function reset(tag?: RecipeTag) {
  editing.value = tag?.id;
  name.value = tag?.name ?? "";
  color.value = tag?.color ?? palette[state.value.tags.length % palette.length];
}
function select(ids: string[]) {
  if (ids.length > 50) notify.warn("Maximum 50 tags par recette.");
  else selected.value = ids;
}
function save() {
  if (!label.value || busy.value) return;
  if (existing.value && !editing.value) {
    if (props.manage) return reset(existing.value);
    if (!selected.value.includes(existing.value.id))
      select([...selected.value, existing.value.id]);
    reset();
    return;
  }
  const id = editing.value;
  send<{ id: string }>(
    "saveTag",
    { id, name: label.value, color: color.value },
    (result) => {
      if (!id && !props.manage) select([...selected.value, result.id]);
      notify.success(id ? "Tag modifié" : "Tag créé");
      reset();
    },
  );
}
async function moveTag(from: number, to: number) {
  if (busy.value) return;
  const visible = [...matching.value];
  const slots = new Set(visible.map((tag) => tag.id));
  const [moved] = visible.splice(from, 1);
  visible.splice(to, 0, moved);
  // Only reorder the visible slots when the user has filtered the list.
  let index = 0;
  const order = state.value.tags.map((tag) =>
    slots.has(tag.id) ? visible[index++] : tag,
  );
  pendingOrder.value = order;
  try {
    await send("reorderTags", { ids: order.map((tag) => tag.id) }, () => {});
  } finally {
    pendingOrder.value = undefined;
  }
}
function remove(tag: RecipeTag) {
  confirm.require({
    header: "Supprimer le tag ?",
    message:
      "Le tag « " +
      tag.name +
      " » sera retiré de toutes les recettes du carnet. Les recettes seront conservées.",
    acceptLabel: "Supprimer",
    rejectLabel: "Annuler",
    defaultFocus: "reject",
    acceptProps: { severity: "danger" },
    accept: () =>
      send("deleteTag", { id: tag.id }, () => {
        reset();
        notify.success("Tag supprimé");
      }),
  });
}
</script>

<template>
  <div class="tag-picker">
    <RecipeTags v-if="!manage" :ids="assigned" v-slot="{ tag }">
      <PButton
        unstyled
        type="button"
        class="detach-tag"
        :disabled="busy"
        :aria-label="'Retirer le tag ' + tag.name + ' de la recette'"
        @click="detach(tag.id)"
      >
        <X aria-hidden="true" />
      </PButton>
    </RecipeTags>
    <PButton
      type="button"
      outlined
      :class="{ 'tag-icon': iconOnly }"
      :aria-label="buttonTitle"
      :title="iconOnly ? buttonTitle : undefined"
      @click="show"
    >
      <Plus v-if="!manage && iconOnly" aria-hidden="true" />
      <Tags v-else aria-hidden="true" />
      <span v-if="!iconOnly">Ajouter un tag</span>
    </PButton>
  </div>
  <Modal
    v-model:visible="visible"
    modal
    :style="{ width: 'min(440px, calc(100vw - 24px))' }"
    :header="
      editing
        ? 'Modifier le tag'
        : manage
          ? 'Gérer les tags'
          : 'Tags de la recette'
    "
  >
    <div class="tag-panel">
      <div class="tag-input">
        <InputText
          v-model="name"
          maxlength="32"
          aria-label="Nom du tag"
          :placeholder="editing ? 'Nom du tag' : 'Rechercher ou créer un tag…'"
          @keydown.enter.prevent="save"
        />
        <PButton
          type="button"
          :disabled="!label || busy"
          :aria-label="
            editing
              ? 'Enregistrer le tag'
              : existing
                ? manage
                  ? 'Ouvrir le tag'
                  : 'Sélectionner le tag'
                : 'Créer le tag'
          "
          @click="save"
        >
          <Check v-if="editing || existing" /><Plus v-else />
        </PButton>
      </div>
      <div
        v-if="editing || !existing"
        class="palette"
        role="group"
        aria-label="Couleur du tag"
      >
        <PButton
          v-for="(hex, index) in palette"
          :key="hex"
          unstyled
          type="button"
          :aria-label="
            ['Orange', 'Jaune', 'Vert', 'Turquoise', 'Bleu', 'Violet', 'Rose'][
              index
            ]
          "
          :aria-pressed="color === hex"
          :style="{ '--tag-color': hex }"
          @click="color = hex"
        >
          <Check v-if="color === hex" />
        </PButton>
        <input
          v-model="color"
          type="color"
          aria-label="Couleur personnalisée"
        />
      </div>
      <template v-if="editing">
        <small
          >La modification s’applique à toutes les recettes du carnet.</small
        >
        <PButton type="button" variant="text" @click="reset()">Annuler</PButton>
      </template>
      <template v-else>
        <div v-if="matching.length" class="tag-options">
          <ReorderList
            v-if="manage"
            class="tag-order"
            aria-label="Ordre des tags"
            :items="matching"
            :item-key="(tag) => tag.id"
            :item-label="(tag) => 'le tag ' + tag.name"
            :disabled="busy"
            @move="moveTag"
            v-slot="{ item: tag }"
          >
            <div class="tag-option">
              <TagBadge :tag="tag" />
              <PButton
                type="button"
                variant="text"
                :aria-label="'Modifier le tag ' + tag.name"
                :disabled="busy"
                @click="reset(tag)"
                ><Pencil
              /></PButton>
              <PButton
                type="button"
                variant="text"
                severity="danger"
                :aria-label="'Supprimer le tag ' + tag.name"
                :disabled="busy"
                @click="remove(tag)"
                ><Trash2
              /></PButton>
            </div>
          </ReorderList>
          <div v-else class="tag-choices">
            <TagChoices
              :tags="matching"
              :model-value="selected"
              @update:model-value="select"
            />
          </div>
        </div>
        <small v-else
          >Choisissez une couleur et utilisez + pour créer le tag.</small
        >
        <div class="row spread">
          <PButton
            type="button"
            variant="text"
            v-if="!manage"
            :disabled="!selected.length"
            @click="selected = []"
            ><X />Effacer</PButton
          >
          <PButton
            type="button"
            :disabled="busy"
            @click="apply(selected, original)"
            >{{ preview ? "Appliquer" : "Terminé" }}</PButton
          >
        </div>
      </template>
    </div>
  </Modal>
</template>

<style scoped>
.tag-picker,
.tag-input,
.tag-option,
.palette {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tag-picker {
  flex-wrap: wrap;
}
.tag-picker > .recipe-tags {
  display: contents;
}
.detach-tag {
  flex: none;
  width: 28px;
  height: 28px;
  margin: -4px -9px -4px -5px;
  border-radius: 50%;
}
.detach-tag svg {
  width: 15px;
  height: 15px;
}
.detach-tag:hover,
.detach-tag:focus-visible {
  background: #0001;
  color: inherit;
}
body .tag-picker > .tag-icon.p-button {
  flex: none;
  width: var(--control-height);
  height: var(--control-height);
  padding: 0;
}
.tag-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.tag-options {
  max-height: 38dvh;
  overflow: auto;
  overscroll-behavior-y: contain;
}
.tag-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px;
}
.tag-order {
  --reorder-gap: 2px;
  --reorder-padding: 6px;
}
.tag-option {
  flex: 1;
  min-width: 0;
  gap: 2px;
}
.tag-option .tag-badge {
  margin-right: auto;
  min-width: 0;
}
.tag-option button {
  flex: none;
  width: var(--control-height);
  padding-inline: 0;
}
.palette {
  justify-content: space-between;
  gap: 3px;
  padding: 3px;
}
.palette button,
.palette input {
  width: min(8vw, 33px);
  aspect-ratio: 1;
  border: 0;
  padding: 0;
  cursor: pointer;
}
.palette button {
  display: grid;
  place-items: center;
  background: var(--tag-color);
  border-radius: 50%;
  color: white;
}
.palette [aria-pressed="true"] {
  outline: 2px solid var(--green);
  outline-offset: 2px;
}
</style>
