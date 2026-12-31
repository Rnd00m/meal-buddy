import { compareMedia } from "../scripts/migration/v1-to-v2/media.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { prepare, selectNext } from "../scripts/migration/v1-to-v2/import.ts";
import {
  sql,
  v7,
  one,
  rows,
  digest,
} from "../scripts/migration/v1-to-v2/sql.ts";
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
import { current } from "../server/domains/sync/actor.ts";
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
test("V2 sans Supabase • partage, copie autonome, succession, déduplication et isolation", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = drizzle(pg);
  await db.transaction(prepare);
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
    await selectNext(tx);
    for (const id of [admin, guest, other]) {
      await tx.execute(
        sql`insert into users values(${id},'Utilisateur',${id},true)`,
      );
      await tx.execute(
        sql`insert into user_identities values('supabase',${id},${id})`,
      );
      await personal(tx, id, true);
    }
    const owner = await current(tx, admin);
    await createFamily(tx, owner, "F");
    const a = await current(tx, admin);
    const photo = v7(),
      image = a.space + "/" + photo + ".webp";
    const bytes = Buffer.from("RIFF....WEBPphoto");
    await assert.rejects(
      uploadPhoto(tx, a.space, photo, Buffer.from("invalid"), store),
      /Photo invalide/,
    );
    assert.equal(await uploadPhoto(tx, a.space, photo, bytes, store), image);
    assert.deepEqual(await downloadPhoto(tx, a.space, image, store), bytes);
    await assert.rejects(
      downloadPhoto(tx, (await current(tx, other)).space, image, store),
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
    await tx.execute(sql`create schema storage`);
    await tx.execute(
      sql`create table storage.objects(name text,bucket_id text,owner_id text)`,
    );
    await tx.execute(
      sql`insert into storage.objects values(${image},'meal-photos','original')`,
    );
    const manifest = [{ key: image, owner: "original", sha256: digest(bytes) }];
    assert.equal((await compareMedia(tx, store, manifest)).checked, 1);
    await assert.rejects(
      compareMedia(tx, store, [{ ...manifest[0], owner: "other" }]),
      /Propriétaire/,
    );
    await assert.rejects(
      compareMedia(tx, store, [{ ...manifest[0], sha256: "0".repeat(64) }]),
      /Octets/,
    );
    const { token } = await createShare(tx, a, id);
    assert.ok(token);
    const target = await current(tx, other);
    const result = await importSharedRecipe(tx, target, token, store);
    assert.deepEqual(
      await importSharedRecipe(tx, target, token, store),
      result,
    );
    assert.equal(objects.size, 2);
    await revokeShare(tx, a, id);
    await assert.rejects(sharedRecipe(tx, token));
    assert.notEqual(
      (
        await one(
          tx,
          sql`select object_key from media where book=${target.space}`,
        )
      ).object_key,
      image,
    );
    const { code } = await inviteFamilyMember(tx, a);
    await joinFamily(tx, await current(tx, guest), code);
    const member = await current(tx, guest);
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
    const next = await current(tx, guest);
    assert.equal(next.owner, true);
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
    assert.equal((await rows(tx, sql`select from media`)).length, 2);
    await assert.rejects(removeAccount(tx, next), /Dernier/);
    await deleteFamily(tx, next);
    const privateBook = await current(tx, guest);
    assert.equal(privateBook.family, "");
    assert.equal(privateBook.space, next.space);
    assert.equal((await getRecipe(tx, privateBook, id)).isFavorite, true);
  });
});
