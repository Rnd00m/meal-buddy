<script setup lang="ts">
import Editor from "primevue/editor";
import type Quill from "quill";
import { maxDescriptionLength } from "@shared/model";
import { cleanDescription } from "../description";

const text = defineModel<string>("text");
const html = defineModel<string>("html");
const inlineFormats = {
  bold: "Gras",
  italic: "Italique",
  underline: "Souligner",
};
const formats = [...Object.keys(inlineFormats), "header", "list"];
const label = "Description (facultative)";

function initialize({ instance }: { instance: Quill }) {
  const root = instance.root;
  root.setAttribute("role", "textbox");
  root.setAttribute("aria-label", label);
  root.setAttribute("aria-multiline", "true");
  if (!html.value && text.value) instance.setText(text.value);
}
function update({ instance }: { instance: Quill }) {
  // The final newline belongs to Quill, not the user.
  if (instance.getLength() - 1 > maxDescriptionLength) {
    instance.deleteText(
      maxDescriptionLength,
      instance.getLength() - 1 - maxDescriptionLength,
    );
  }
  text.value = instance.getText().slice(0, -1);
  html.value = text.value.trim()
    ? cleanDescription(instance.getSemanticHTML())
    : "";
}
</script>
<template>
  <div class="field description-editor">
    <span>{{ label }}</span>
    <Editor
      :model-value="cleanDescription(html ?? '')"
      :formats="formats"
      placeholder="Conseils, variantes, conservation…"
      @load="initialize"
      @text-change="update"
    >
      <template #toolbar>
        <span class="ql-formats">
          <button
            v-for="(title, index) in ['Titre', 'Sous-titre']"
            :key="title"
            type="button"
            class="ql-header"
            :value="index + 1"
            :aria-label="title"
            :title="title"
          ></button>
          <button
            v-for="(title, format) in inlineFormats"
            :key="format"
            type="button"
            :class="'ql-' + format"
            :aria-label="title"
            :title="title"
          ></button>
          <button
            type="button"
            class="ql-list"
            value="bullet"
            aria-label="Liste à puces"
            title="Liste à puces"
          ></button>
          <button
            type="button"
            class="ql-list"
            value="ordered"
            aria-label="Liste numérotée"
            title="Liste numérotée"
          ></button>
        </span>
      </template>
    </Editor>
  </div>
</template>
<style scoped>
.description-editor :deep(.ql-editor) {
  min-height: 5rem;
  max-height: 32dvh;
}
.description-editor :deep(.ql-toolbar .ql-formats) {
  display: flex;
  flex-wrap: wrap;
  margin: 0;
}
.description-editor :deep(.ql-toolbar button) {
  width: 36px;
  height: 36px;
  padding: 8px;
  border-radius: 8px;
}
.description-editor :deep(.ql-toolbar button.ql-active) {
  background: var(--p-primary-50);
}
</style>
