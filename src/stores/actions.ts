import { maxPhotos, photoSource, recipe, type Recipe } from "@shared/model";
import { client } from "@/services/supabase";
import { isStored, removePhotos, uploadPhoto } from "@/services/photos";
import { queueEdit } from "./basketQueue";
import {
  basket,
  pendingEdits,
  busy,
  open,
  error,
  requireConnection,
  report,
} from "./cookbook";
import { authenticate, sync, type Credentials } from "./session";

type Payload = Credentials & {
  id?: string;
  recipe?: Recipe;
  photos?: (string | Blob)[];
  url?: string;
  [key: string]: unknown;
};
async function importRecipe(url: string) {
  const { data } = await client().auth.getSession();
  const response = await fetch("/api/import", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + data.session?.access_token,
    },
    body: JSON.stringify({ url }),
  });
  if (response.status === 429)
    throw new Error("Trop de requêtes. Réessayez dans une minute.");
  const result = await response.json();
  if (!response.ok) throw new Error(result.message);
  return result;
}
async function cleanup(paths: string[]) {
  const files = paths.filter(isStored);
  if (!files.length) return;
  try {
    await removePhotos(files);
  } catch {
    error.value = "La suppression des photos a échoué.";
  }
}
export async function change(action: string, body: Payload) {
  const { photos = [], ...args } = body;
  const expected = sync.space;
  if (!expected) throw new Error("Reconnectez-vous à votre compte.");
  const uploaded: string[] = [];
  if (action === "save") {
    const parsed = recipe.safeParse(args.recipe);
    if (!parsed.success) throw new Error("Vérifiez les champs de la recette.");
    const sources = photos.filter(
      (photo): photo is string => typeof photo === "string",
    );
    if (
      photos.length > maxPhotos ||
      new Set(sources).size !== sources.length ||
      sources.some((source) => !photoSource.safeParse(source).success)
    )
      throw new Error("Vérifiez les liens des photos et retirez les doublons.");
    const images: string[] = [];
    try {
      for (const photo of photos) {
        if (typeof photo === "string") images.push(photo);
        else {
          const path = await uploadPhoto(expected, photo);
          uploaded.push(path);
          images.push(path);
        }
      }
    } catch (e) {
      await cleanup(uploaded);
      throw e;
    }
    args.recipe = {
      ...parsed.data,
      image: images[0] ?? "",
      extraImages: images.slice(1),
    };
    // Older databases must reject a gallery rather than silently dropping photos.
    if (images.length > 1) action = "saveGallery";
  }
  const { data, error: err } = await client().rpc("meal_change", {
    act: action,
    args,
    expected,
  });
  if (err) {
    await cleanup(uploaded);
    if (
      err.message === "Action inconnue" &&
      ["saveTag", "deleteTag", "patchRecipeTags", "reorderTags"].includes(
        action,
      )
    )
      throw new Error(
        "Appliquez la migration Supabase des tags avant de les modifier.",
      );
    throw new Error(
      err.code === "P0001"
        ? err.message
        : "Enregistrement impossible. Vérifiez la connexion et les migrations Supabase.",
    );
  }
  void cleanup(
    data.removedPhotos ?? (data.removedPhoto ? [data.removedPhoto] : []),
  );
  if (action !== "invite") await sync.update(data.stamp);
  return data;
}
export async function send<T = unknown>(
  action: string,
  body: Payload = {},
  done: (result: T) => void = () => open(""),
) {
  if (busy.value) return;
  if (
    (action === "meal" || action === "remove") &&
    basket.value &&
    body.basket === basket.value.id
  ) {
    const basketId = basket.value.id;
    const previous = basket.value.meals.find((m) => m.id === body.id)?.recipeId;
    if (body.id && !previous) return report(new Error("Repas supprimé"));
    const edit =
      action === "meal"
        ? {
            kind: "meal" as const,
            previous,
            recipeId: String(body.recipeId),
            count: Number(body.count),
          }
        : { kind: "remove" as const, previous: previous! };
    if (await queueEdit(edit)) done({ basketId } as T);
    return;
  }
  if (!requireConnection()) return;
  if (
    pendingEdits.value.length &&
    ["logout", "leave", "join", "deleteBasket"].includes(action)
  ) {
    error.value = "Attendez la synchronisation des modifications du panier.";
    return;
  }
  busy.value = true;
  error.value = "";
  try {
    if (["login", "register", "logout"].includes(action))
      done((await authenticate(action, body)) as T);
    else if (action === "import") done(await importRecipe(body.url!));
    else done(await change(action, body));
  } catch (e) {
    report(e);
  } finally {
    busy.value = false;
  }
}
