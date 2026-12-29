import { createServer } from "vite";
import app from "./api.ts";
import { mountDocs } from "./docs.ts";

if (process.env.NODE_ENV !== "development")
  throw new Error("Utilisez pnpm dev pour le serveur de développement.");
mountDocs(app);
app.use((await createServer({ server: { middlewareMode: true } })).middlewares);
const port = Number(process.env.PORT || 5173);
app.listen(port, "127.0.0.1", () =>
  console.info("Meal Buddy • API http://127.0.0.1:" + port + "/api/docs/"),
);
