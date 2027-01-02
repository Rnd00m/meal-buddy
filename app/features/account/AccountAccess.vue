<script setup lang="ts">
import { ref } from "vue";
import { UserRole } from "@shared/enums/user-role.enum";
import { UserPermission } from "@shared/enums/user-permission.enum";
import type { AccountAccess } from "@shared/schemas/authorization.schema";
import {
  accounts,
  changePermission,
  changeRole,
} from "@/api/authorization.api";
import { report, state } from "@/stores/cookbook";
import { sync } from "@/stores/session";
import { useNotifications } from "@/composables/useNotifications";
const users = ref<AccountAccess[]>([]);
const busy = ref(false);
const notify = useNotifications();
async function refresh(change?: () => Promise<unknown>) {
  const viewer = state.value.accountId;
  if (!viewer || busy.value) return;
  busy.value = true;
  try {
    if (change) {
      await change();
      notify.success("Droits mis à jour");
      await sync.update();
    }
    if (state.value.role === UserRole.ADMIN && viewer === state.value.accountId)
      users.value = await accounts(viewer);
  } catch (error) {
    report(error);
  } finally {
    busy.value = false;
  }
}
function toggleRole(user: AccountAccess) {
  const next = user.role === UserRole.ADMIN ? UserRole.USER : UserRole.ADMIN;
  const message =
    next === UserRole.ADMIN
      ? "Donner à " + user.email + " le droit de gérer tous les comptes ?"
      : "Retirer le rôle administrateur de " + user.email + " ?";
  if (window.confirm(message)) void refresh(() => changeRole(user.id, next));
}
const invite = UserPermission.INVITE_USERS;
function open(event: Event) {
  if ((event.target as HTMLDetailsElement).open) void refresh();
  else users.value = [];
}
</script>
<template>
  <details @toggle="open">
    <summary>Rôles et permissions</summary>
    <p v-if="busy" role="status">Mise à jour…</p>
    <section v-for="user in users" :key="user.id" class="stack">
      <strong>{{ user.name }} · {{ user.email }}</strong>
      <span>{{
        user.role === UserRole.ADMIN ? "Administrateur" : "Utilisateur"
      }}</span>
      <label
        ><input
          type="checkbox"
          :checked="user.permissions.includes(invite)"
          :disabled="busy"
          @click.prevent="
            refresh(() =>
              changePermission(
                user.id,
                invite,
                !user.permissions.includes(invite),
              ),
            )
          "
        />
        Autoriser les invitations à l’inscription</label
      >
      <small v-if="user.role === UserRole.ADMIN"
        >Le rôle administrateur permet déjà d’inviter. Cette permission restera
        applicable après un changement de rôle.</small
      >
      <PButton
        variant="text"
        type="button"
        :disabled="busy"
        @click="toggleRole(user)"
        >{{
          user.role === UserRole.ADMIN
            ? "Retirer le rôle administrateur"
            : "Nommer administrateur"
        }}</PButton
      >
    </section>
  </details>
</template>
<style scoped>
summary {
  cursor: pointer;
  font-weight: 600;
}
section {
  border-top: 1px solid var(--line);
  margin-top: 12px;
  padding-top: 12px;
  overflow-wrap: anywhere;
}
</style>
