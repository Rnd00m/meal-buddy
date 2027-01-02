import { API } from "@shared/api";
import { authorization } from "@/services/supabase";
import { mutate, queries } from "./client";

async function photoRequest(
  path: string,
  method: string,
  body?: Blob | string,
) {
  const headers = await authorization();
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  const result = await fetch(API + "/photos" + path, { method, headers, body });
  if (!result.ok) throw new Error("Photo indisponible.");
  return result;
}
export const photosApi = {
  upload: (path: string, blob: Blob) =>
    mutate(["upload", path], async () => {
      await photoRequest("/" + path, "PUT", blob);
    }),
  download: (path: string) =>
    queries.fetchQuery({
      queryKey: ["photos", path],
      gcTime: 0,
      queryFn: async () => (await photoRequest("/" + path, "GET")).blob(),
    }),
  remove: (paths: string[]) =>
    mutate(["removePhotos"], async () => {
      await photoRequest("", "DELETE", JSON.stringify({ paths }));
    }),
};
