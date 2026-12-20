import express from "express";
import app from "./api.ts";

const production = process.env.NODE_ENV === "production";
if (production) app.use(express.static("dist"));
else
  app.use(
    (
      await (
        await import("vite")
      ).createServer({ server: { middlewareMode: true } })
    ).middlewares,
  );
app.listen(Number(process.env.PORT || 5173), "127.0.0.1", () =>
  console.log("Meal Buddy prêt"),
);
