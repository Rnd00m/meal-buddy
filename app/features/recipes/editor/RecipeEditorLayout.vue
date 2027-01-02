<script setup lang="ts">
import Tabs from "primevue/tabs";
import TabList from "primevue/tablist";
import Tab from "primevue/tab";
import TabPanels from "primevue/tabpanels";
import TabPanel from "primevue/tabpanel";

defineProps<{ editing: boolean; importing: boolean }>();
const tab = defineModel<string>({ required: true });
</script>

<template>
  <template v-if="editing">
    <slot name="import" />
    <slot />
  </template>
  <Tabs v-else v-model:value="tab">
    <TabList aria-label="Mode d’ajout de la recette">
      <Tab value="create" :disabled="tab === 'import' && importing"
        >Création</Tab
      >
      <Tab value="import">Imports</Tab>
    </TabList>
    <TabPanels>
      <TabPanel value="create"><slot /></TabPanel>
      <TabPanel value="import"><slot name="import" /></TabPanel>
    </TabPanels>
  </Tabs>
</template>

<style scoped>
.p-tab {
  flex: 1;
  justify-content: center;
  padding-block: 10px;
}
.p-tabpanels {
  padding: 12px 0 0;
}
</style>
