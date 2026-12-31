import { defineImportHandler } from "../../../http/import.ts";
import { importRecipe } from "../../../domains/imports/import.service.ts";

export default defineImportHandler(12, (url) => importRecipe(url));
