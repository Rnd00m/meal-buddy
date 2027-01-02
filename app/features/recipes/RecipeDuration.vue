<script setup lang="ts">
import { formatDuration } from "@shared/durations";
import { Clock3 } from "@lucide/vue";

defineProps<{ minutes: number }>();
</script>

<template>
  <span class="duration"
    ><Clock3 aria-hidden="true" />{{ formatDuration(minutes) }}</span
  >
</template>
