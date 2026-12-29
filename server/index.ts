import express from "express";
import app from "./api.ts";

app.use(express.static("dist"));
app.listen(Number(process.env.PORT || 5173), "127.0.0.1", () =>
  console.log("Meal Buddy prêt"),
);
