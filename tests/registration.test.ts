import assert from "node:assert/strict";
import test from "node:test";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { database } from "./fixture.ts";
import { v7 } from "../server/ids.ts";
import {
  bootstrap,
  initialize,
  migrationConfig,
} from "../scripts/database/setup.ts";
import { confirmSession } from "../server/domains/accounts/account.service.ts";
import { getCurrentActor } from "../server/domains/authorization/actor.ts";
import {
  changeRole,
  changePermission,
  listUsers,
} from "../server/domains/authorization/authorization.service.ts";
import {
  issueSignupInvitation,
  preview,
} from "../server/domains/families/invitations.ts";
import {
  createFamily,
  inviteFamilyMember,
  removeAccount,
  removeFamilyMember,
} from "../server/domains/families/family.service.ts";
import { UserPermission } from "../shared/enums/user-permission.enum.ts";
import { UserRole } from "../shared/enums/user-role.enum.ts";
import {
  permissions,
  appState,
  users,
} from "../server/database/schema/index.ts";
import { CookbookRole } from "../shared/enums/cookbook-role.enum.ts";

const person = (name: string) => ({
  subject: v7(),
  email: name + "@example.org",
  name,
});
test("Initialisation à vide, invitations uniques et droits des comptes", async (t) => {
  const { db } = await database(t);
  const [initial] = await db.select().from(appState);
  await migrate(db, migrationConfig);
  await initialize(db);
  assert.deepEqual(await db.select().from(appState), [initial]);
  const first = person("admin"),
    second = person("alice"),
    third = person("bob");
  const adminId = await db.transaction((tx) => bootstrap(tx, first));
  assert.equal(await db.transaction((tx) => bootstrap(tx, first)), adminId);
  await assert.rejects(
    db.transaction((tx) => bootstrap(tx, second)),
    /premier compte/,
  );
  const admin = await getCurrentActor(db, first.subject);
  assert.equal(admin.role, UserRole.ADMIN);
  assert.equal(admin.canInvite, true);
  assert.deepEqual(admin.permissions, []);
  const grant = UserPermission.INVITE_USERS;
  await assert.rejects(
    db.transaction((tx) => changeRole(tx, admin, admin.person, UserRole.USER)),
    /dernier administrateur/,
  );
  await assert.rejects(
    db.transaction((tx) => removeAccount(tx, admin)),
    /dernier administrateur/,
  );
  await assert.rejects(
    db.transaction((tx) => confirmSession(tx, second)),
    /Invitation/,
  );
  const code = await issueSignupInvitation(db, admin);
  const signup = {
    ...second,
    signupInvitation: code,
    role: UserRole.ADMIN,
    permissions: [grant],
  };
  const id = await db.transaction((tx) => confirmSession(tx, signup));
  assert.equal(await db.transaction((tx) => confirmSession(tx, signup)), id);
  await assert.rejects(
    db.transaction((tx) =>
      confirmSession(tx, { ...third, signupInvitation: code }),
    ),
    /Invitation/,
  );
  const user = await getCurrentActor(db, second.subject);
  assert.equal(user.role, UserRole.USER);
  assert.equal(user.canInvite, false);
  assert.equal(user.cookbookRole, CookbookRole.OWNER);
  await assert.rejects(issueSignupInvitation(db, user));
  await assert.rejects(
    db.transaction((tx) => changePermission(tx, user, id, grant, true)),
  );
  await assert.rejects(
    db.transaction((tx) => changeRole(tx, user, id, UserRole.ADMIN)),
  );
  await db.transaction((tx) => changePermission(tx, admin, id, grant, true));
  const [permission] = await db
    .select()
    .from(permissions)
    .where(eq(permissions.user, id));
  assert.equal(permission.grantedBy, adminId);
  const authorized = await getCurrentActor(db, second.subject);
  assert.equal(authorized.role, UserRole.USER);
  assert.equal(authorized.canInvite, true);
  await assert.rejects(async () => listUsers(db, authorized));
  await db.transaction((tx) => createFamily(tx, authorized, "Famille"));
  const owner = await getCurrentActor(db, second.subject);
  const { code: familyInvitation } = await inviteFamilyMember(db, owner);
  assert.equal((await preview(db, familyInvitation))?.canSignup, true);
  await db.transaction((tx) => changePermission(tx, admin, id, grant, false));
  assert.equal((await preview(db, familyInvitation))?.canSignup, false);
  await assert.rejects(
    db.transaction((tx) => confirmSession(tx, { ...third, familyInvitation })),
  );
  await db.transaction((tx) => changePermission(tx, admin, id, grant, true));
  await db.transaction((tx) =>
    confirmSession(tx, { ...third, familyInvitation }),
  );
  const member = await getCurrentActor(db, third.subject);
  assert.equal(member.space, owner.space);
  assert.equal(member.cookbookRole, CookbookRole.MEMBER);
  assert.equal(await preview(db, familyInvitation), null);
  await db.transaction((tx) =>
    changeRole(tx, admin, member.person, UserRole.ADMIN),
  );
  const promoted = await getCurrentActor(db, third.subject);
  assert.equal(promoted.owner, false);
  await assert.rejects(removeFamilyMember(db, promoted, id));
  assert.equal((await listUsers(db, promoted)).length, 3);
  await db.transaction((tx) => changeRole(tx, admin, adminId, UserRole.USER));
  await assert.rejects(
    db.transaction((tx) => changePermission(tx, admin, id, grant, false)),
  );
  assert.equal((await db.select().from(users)).length, 3);
});
