import type { Db } from "../../database/client.ts";
import { ensure } from "../../errors.ts";
import type { Actor } from "./actor.ts";
import { UserRole } from "../../../shared/enums/user-role.enum.ts";
import { UserPermission } from "../../../shared/enums/user-permission.enum.ts";
import { CookbookRole } from "../../../shared/enums/cookbook-role.enum.ts";
import * as repository from "./authorization.repository.ts";

const rolePermissions: Record<UserRole, readonly UserPermission[]> = {
  [UserRole.ADMIN]: [UserPermission.INVITE_USERS],
  [UserRole.USER]: [],
};
type Access = { role: UserRole; permissions: UserPermission[] };
export function hasRole(actor: Pick<Access, "role">, role: UserRole) {
  return actor.role === role;
}
export function hasPermission(actor: Access, permission: UserPermission) {
  return (
    rolePermissions[actor.role].includes(permission) ||
    actor.permissions.includes(permission)
  );
}
export function isCookbookOwner(actor: { cookbookRole: CookbookRole }) {
  return actor.cookbookRole === CookbookRole.OWNER;
}
export function listUsers(db: Db, actor: Actor) {
  ensure(hasRole(actor, UserRole.ADMIN));
  return repository.listAccounts(db);
}
async function authorizeChange(db: Db, actor: Actor) {
  ensure(hasRole(actor, UserRole.ADMIN));
  const admins = await repository.lockAdmins(db);
  ensure(admins.some((a) => a.id === actor.person));
  return admins;
}
function requireSuccessor(admins: { id: string }[], user: string) {
  ensure(
    admins.some((a) => a.id !== user),
    "Le dernier administrateur doit être remplacé.",
    409,
  );
}
export async function protectAccountDeletion(db: Db, actor: Actor) {
  const admins = await repository.lockAdmins(db);
  if (admins.some((a) => a.id === actor.person))
    requireSuccessor(admins, actor.person);
}
export async function changeRole(
  db: Db,
  actor: Actor,
  user: string,
  role: UserRole,
) {
  const admins = await authorizeChange(db, actor);
  if (role !== UserRole.ADMIN) requireSuccessor(admins, user);
  await repository.setRole(db, user, role);
  return { ok: true };
}
export async function changePermission(
  db: Db,
  actor: Actor,
  user: string,
  permission: UserPermission,
  enabled: boolean,
) {
  await authorizeChange(db, actor);
  await repository.setPermission(db, user, permission, actor.person, enabled);
  return { ok: true };
}
