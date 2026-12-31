import { defineAuthenticatedHandler } from "../../../http/authenticated.ts";

export default defineAuthenticatedHandler(({ actor }) => ({
  name: actor.name,
  email: actor.email,
  space: actor.space,
}));
