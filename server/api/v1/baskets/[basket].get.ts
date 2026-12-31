import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";
import { getRouterParam } from "h3";
import { id } from "../../../../shared/api.ts";
import { getBasket } from "../../../domains/baskets/basket.repository.ts";

export default defineAuthenticatedHandler(({ db, actor, event }) =>
  getBasket(db, actor.space, id.parse(getRouterParam(event, "basket"))),
);
