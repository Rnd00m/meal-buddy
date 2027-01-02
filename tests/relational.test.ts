import { database } from "./fixture.ts";
import { v7, digest } from "../server/ids.ts";
import { users, identities, media } from "../server/database/schema/index.ts";
import { eq } from "drizzle-orm";
import test from "node:test";
import assert from "node:assert/strict";
import { personal } from "../server/domains/families/family.repository.ts";
import {
  removeAccount,
  createFamily,
  inviteFamilyMember,
  joinFamily,
  leaveFamily,
  deleteFamily,
  removeFamilyMember,
} from "../server/domains/families/family.service.ts";
import { getCurrentActor } from "../server/domains/authorization/actor.ts";
import { snapshot } from "../server/domains/sync/snapshot.ts";
import {
  uploadPhoto,
  downloadPhoto,
  removePhotos,
} from "../server/domains/media/photo.service.ts";
import { withIdempotency } from "../server/domains/sync/idempotency.ts";
import {
  createRecipe,
  toggleFavorite,
  archiveRecipePhotos,
} from "../server/domains/recipes/recipe.service.ts";
import { addMealToLatestBasket } from "../server/domains/baskets/meal.service.ts";
import { addShoppingItem } from "../server/domains/baskets/shopping.service.ts";
import {
  createShare,
  revokeShare,
  importSharedRecipe,
  sharedRecipe,
} from "../server/domains/shares/share.service.ts";
import { examples } from "../server/seed.ts";
import { getRecipe } from "../server/domains/recipes/recipe.repository.ts";
test("Carnets sans Supabase • partage, copie autonome, succession, déduplication et isolation", async (t) => {
  const { db } = await database(t);
  const objects = new Map<string, Buffer>();
  const store = {
    async get(k: string) {
      return objects.get(k)!;
    },
    async put(k: string, b: Buffer) {
      objects.set(k, b);
    },
    async remove(k: string) {
      objects.delete(k);
    },
  };
  const admin = v7(),
    guest = v7(),
    other = v7();
  await db.transaction(async (tx) => {
    for (const id of [admin, guest, other]) {
      await tx.insert(users).values({ id, name: "Utilisateur", email: id });
      await tx
        .insert(identities)
        .values({ provider: "supabase", subject: id, user: id });
      await personal(tx, id, true);
    }
    const owner = await getCurrentActor(tx, admin);
    await createFamily(tx, owner, "F");
    const a = await getCurrentActor(tx, admin);
    const photo = v7(),
      image = a.space + "/" + photo + ".webp";
    const bytes = Buffer.from("RIFF....WEBPphoto");
    await assert.rejects(
      uploadPhoto(tx, a.space, photo, Buffer.from("invalid"), store, a.person),
      /Photo invalide/,
    );
    assert.equal(
      await uploadPhoto(tx, a.space, photo, bytes, store, a.person),
      image,
    );
    assert.deepEqual(await downloadPhoto(tx, a.space, image, store), bytes);
    await assert.rejects(
      downloadPhoto(tx, (await getCurrentActor(tx, other)).space, image, store),
    );
    const { id } = await createRecipe(tx, a, { ...examples[0], image });
    await assert.rejects(
      archiveRecipePhotos(tx, a, id, [], [image]),
      /Photos modifiées/,
    );
    await archiveRecipePhotos(tx, a, id, [image], [image]);
    assert.ok(id);
    await removePhotos(tx, a.space, [image]);
    assert.deepEqual(await downloadPhoto(tx, a.space, image, store), bytes);
    const [photoRecord] = await tx.select().from(media);
    assert.equal(photoRecord.sha256, digest(bytes));
    assert.equal(photoRecord.createdBy, a.person);
    assert.equal(photoRecord.size, bytes.length);
    const { token } = await createShare(tx, a, id);
    assert.ok(token);
    const target = await getCurrentActor(tx, other);
    const result = await importSharedRecipe(tx, target, token, store);
    assert.deepEqual(
      await importSharedRecipe(tx, target, token, store),
      result,
    );
    assert.equal(objects.size, 2);
    await revokeShare(tx, a, id);
    await assert.rejects(sharedRecipe(tx, token));
    const [copy] = await tx
      .select()
      .from(media)
      .where(eq(media.book, target.space));
    assert.notEqual(copy.objectKey, image);
    assert.equal(copy.createdBy, target.person);
    const shared = await getRecipe(tx, target, result.id);
    assert.equal(shared.sourceType, "share");
    assert.equal(shared.createdBy, target.person);
    assert.equal(shared.sourceUrl, undefined);
    const { code } = await inviteFamilyMember(tx, a);
    await joinFamily(tx, await getCurrentActor(tx, guest), code);
    const member = await getCurrentActor(tx, guest);
    await toggleFavorite(tx, member, id);
    assert.equal((await getRecipe(tx, member, id)).isFavorite, true);
    assert.equal((await getRecipe(tx, a, id)).isFavorite, false);
    const ownerSnapshot = await snapshot(tx, a);
    const ownRecipe = ownerSnapshot.changes.find(
      (row) => row.kind === "recipes" && row.id === id,
    );
    assert.ok(ownRecipe?.kind === "recipes" && ownRecipe.body);
    assert.equal(ownRecipe.body.isFavorite, false);
    assert.ok(!("fans" in ownRecipe.body));
    const operation = v7();
    const args = { title: "Menu", recipeId: id, count: 2 };
    const addMeal = () =>
      withIdempotency(tx, member, "firstMeal", args, operation, () =>
        addMealToLatestBasket(tx, member, args),
      );
    const response = await addMeal();
    assert.deepEqual(await addMeal(), response);
    assert.ok(response.basketId);
    await addShoppingItem(tx, a, response.basketId, "Pain");
    await assert.rejects(leaveFamily(tx, a));
    await assert.rejects(removeFamilyMember(tx, member, a.person));
    await assert.rejects(deleteFamily(tx, member));
    await assert.rejects(inviteFamilyMember(tx, member));
    await assert.rejects(removeFamilyMember(tx, a, a.person));
    await removeAccount(tx, a);
    const next = await getCurrentActor(tx, guest);
    assert.equal(next.owner, true);
    assert.equal((await getRecipe(tx, next, id)).createdBy, null);
    assert.equal(next.space, a.space);
    const state = await snapshot(tx, next);
    assert.ok(
      state.changes.some((c) => c.kind === "recipes" && c.body?.isFavorite),
    );
    assert.ok(
      state.changes.some(
        (c) => c.kind === "baskets" && c.body?.manualItems?.includes("Pain"),
      ),
    );
    assert.equal((await tx.select().from(media)).length, 2);
    await assert.rejects(removeAccount(tx, next), /Dernier/);
    await deleteFamily(tx, next);
    const privateBook = await getCurrentActor(tx, guest);
    assert.equal(privateBook.family, "");
    assert.equal(privateBook.space, next.space);
    assert.equal((await getRecipe(tx, privateBook, id)).isFavorite, true);
  });
});
