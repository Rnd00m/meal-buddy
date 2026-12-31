import type { Db } from "../../database/client.ts";
import { ensure } from "../../errors.ts";
import type { Actor } from "../sync/actor.ts";
import { accept, issueInvitation } from "./invitations.ts";
import {
  convertPersonalBook,
  deletePersonal,
  detachMember,
  dissolve,
  lockBook,
  personalBook,
  refreshFamily,
  requireEmpty,
  transferOwnership,
} from "./family.repository.ts";

export async function createFamily(db: Db, actor: Actor, title: string) {
  ensure(!actor.family);
  await convertPersonalBook(db, actor.space, actor.person, title);
  await refreshFamily(db, actor.space);
  return {};
}

export async function inviteFamilyMember(db: Db, actor: Actor) {
  ensure(actor.owner && actor.family);
  const code = await issueInvitation(db, actor, actor.space);
  return { code };
}

export async function joinFamily(db: Db, actor: Actor, code: string) {
  await accept(db, actor, code);
  await refreshFamily(db, actor.space);
  return {};
}

export async function leaveFamily(db: Db, actor: Actor) {
  ensure(actor.family && !actor.owner);
  await detachMember(db, actor.space, actor.person);
  await refreshFamily(db, actor.space);
  return {};
}

export async function removeFamilyMember(db: Db, actor: Actor, member: string) {
  ensure(actor.family && actor.owner && member !== actor.person);
  await detachMember(db, actor.space, member);
  await refreshFamily(db, actor.space);
  return {};
}

export async function deleteFamily(db: Db, actor: Actor) {
  ensure(actor.family && actor.owner);
  await dissolve(db, actor.space, actor.person);
  await refreshFamily(db, actor.space);
  return {};
}

// Identity deletion remains a separate provider operation.
export async function removeAccount(db: Db, actor: Actor) {
  const { space, person } = actor;
  await lockBook(db, space);
  if (actor.family && actor.owner) await transferOwnership(db, space, person);
  const own = await personalBook(db, person);
  if (actor.family) await requireEmpty(db, own);
  await deletePersonal(db, own, person);
}
