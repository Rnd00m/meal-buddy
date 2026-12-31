import { defineAuthenticatedHandler } from "../../../../http/authenticated.ts";
import { getRouterParam } from "h3";
import { id } from "../../../../../shared/api.ts";
import { getShoppingList } from "../../../../domains/baskets/shopping.service.ts";

export default defineAuthenticatedHandler(({ db, actor, event }) =>
  getShoppingList(db, actor, id.parse(getRouterParam(event, "basket"))),
);
