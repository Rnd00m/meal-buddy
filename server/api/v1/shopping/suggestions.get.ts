import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { suggestions } from "../../../domains/baskets/basket.repository.ts";

export default defineAuthenticatedHandler(({ db, actor }) =>
  suggestions(db, actor.space),
);
