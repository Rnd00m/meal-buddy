import { defineApi } from "../../../http/api.ts";
import { examples } from "../../../seed.ts";

export default defineApi(() =>
  examples.map((sample) => ({ ...sample, fans: undefined, isFavorite: false })),
);
