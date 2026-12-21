<script setup lang="ts">
import { Clock3 } from "@lucide/vue";

defineProps<{ minutes: number }>();
</script>

<template>
  <span class="duration"><Clock3 aria-hidden="true" />{{ minutes }} min</span>
</template>
