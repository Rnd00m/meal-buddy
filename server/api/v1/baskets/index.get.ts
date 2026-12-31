import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { listBaskets } from "../../../domains/baskets/basket.repository.ts";

export default defineAuthenticatedHandler(({ db, actor }) =>
  listBaskets(db, actor.space),
);
