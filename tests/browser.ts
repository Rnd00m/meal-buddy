import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const server = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
  env: {
    ...process.env,
    PORT: "5197",
    DB_FILE: ":memory:",
    NODE_ENV: "production",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  await once(server.stdout, "data");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1120, height: 900 },
    });
    page.setDefaultTimeout(4000);
    page.on("pageerror", console.error);
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).first().click();
    const field = (name: string, value: string) =>
      page.getByLabel(name, { exact: true }).fill(value);
    await page.goto("http://127.0.0.1:5197", { waitUntil: "domcontentloaded" });
    await page.locator("article").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const bottomGaps = await page
      .locator("article")
      .evaluateAll((cards) =>
        cards.map((card) =>
          Math.round(
            card.getBoundingClientRect().bottom -
              card.querySelector(".meta")!.getBoundingClientRect().bottom,
          ),
        ),
      );
    assert.equal(new Set(bottomGaps).size, 1, "Pieds de carte alignés");
    await click("Connexion");
    const submit = page.locator('.p-dialog button[type="submit"]');
    await submit.waitFor();
    const dimensions = () =>
      submit.evaluate((button: HTMLButtonElement) => [
        button.offsetWidth,
        button.offsetHeight,
        button.closest("form")!.offsetHeight,
      ]);
    const beforeHover = await dimensions();
    await submit.hover();
    assert.deepEqual(await dimensions(), beforeHover, "Dimensions au survol");
    await field("Adresse e-mail", "inconnu@example.org");
    await field("Mot de passe", "test-invalide");
    await click("Se connecter");
    const failure = page
      .locator(".p-toast")
      .getByRole("alert")
      .filter({ hasText: "Identifiants incorrects" });
    await failure.getByRole("button").click();
    await failure.waitFor({ state: "hidden" });
    await click("Créer un compte");
    await field("Pseudo", "Chef_Anne42");
    await field("Adresse e-mail", "anne@example.org");
    const submitRegistration = page.getByRole("button", {
      name: "Créer mon compte",
    });
    const passed = page.locator("#password-checks .met");
    await field("Mot de passe", "Épices et cacao");
    assert.equal(await passed.count(), 3);
    assert(await submitRegistration.isDisabled());
    await field("Mot de passe", "Épices et cacao 7!");
    assert.equal(await passed.count(), 5);
    await click("Afficher le mot de passe");
    assert.equal(
      await page.locator("#account-password").getAttribute("type"),
      "text",
    );
    await click("Masquer le mot de passe");
    await field("Mot de passe", "Épices et cacao 7");
    assert.equal(await passed.count(), 4);
    assert(await submitRegistration.isDisabled());
    await field("Mot de passe", "Épices et cacao 7!");
    await click("Créer mon compte");
    await page.getByText("Votre carnet est vide").waitFor();
    await page.getByRole("button", { name: "Chef_Anne42" }).waitFor();
    await click("Ajouter une recette");
    await field("Nom de la recette", "Crêpes");
    const choose = async (label: string, option: string) => {
      await page.getByRole("combobox", { name: label, exact: true }).click();
      const item = page.getByRole("option", { name: option, exact: true });
      await item.waitFor();
      assert(
        await item.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return (
            box.left >= 0 &&
            box.right <= innerWidth &&
            el.scrollWidth <= el.clientWidth
          );
        }),
        "Option lisible dans la fenêtre",
      );
      await item.click();
      await item.waitFor({ state: "hidden" });
    };
    await choose("Catégorie", "Dessert");
    await page.setViewportSize({ width: 320, height: 640 });
    await choose("Catégorie", "Petit-déjeuner");
    assert(
      await page
        .locator(".p-dialog-content")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await page.setViewportSize({ width: 1120, height: 900 });
    await field("Quantité", "200");
    await field("Unité", "g");
    await field("Ingrédient", "farine");
    await click("Enregistrer la recette");
    const addIcon = page.locator(".meta > button .lucide-plus");
    const basketIcon = page.locator(".meta > button .lucide-shopping-basket");
    await addIcon.waitFor();
    await click("Ajouter une personne");
    await click("Ajouter au panier");
    await page.getByText(/Ajouté au panier · Menus de la semaine/).waitFor();
    await basketIcon.waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    await click("Paniers");
    await page.getByText("3 pers.").waitFor();
    await click("Nouveau panier");
    const name = page.getByLabel("Nom du panier");
    assert.match(await name.inputValue(), /^Menus de la semaine \d{1,2}$/);
    assert.equal(await page.locator('.p-dialog input[type="date"]').count(), 0);
    await field("Nom du panier", "Weekend");
    await click("Définir les parts");
    const increment = page
      .getByRole("dialog")
      .getByRole("button", { name: "Ajouter une personne" });
    await increment.click();
    await increment.click();
    await click("Créer le panier");
    await click("Ajouter un repas");
    await page.getByRole("searchbox").waitFor();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 375, height: 720 });
    await page.getByText("4 pers.", { exact: true }).waitFor();
    await addIcon.waitFor();
    await click("Retirer une personne");
    await page.getByText("3 pers.", { exact: true }).waitFor();
    await click("Ajouter au panier");
    await page
      .locator(".p-toast")
      .getByText("Ajouté au panier · Weekend")
      .waitFor();
    const alreadyAdded = page.getByRole("button", {
      name: "Déjà dans le panier",
    });
    assert(await alreadyAdded.isDisabled());
    await click("Crêpes");
    assert(
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Déjà dans le panier" })
        .isDisabled(),
    );
    await page.keyboard.press("Escape");
    await page.getByRole("searchbox").waitFor();
    await click("Paniers");
    const selected = page.getByRole("combobox", { name: "Panier" });
    assert.equal(await selected.innerText(), "Weekend");
    await selected.click();
    await page.getByRole("option", { name: /Menus de la semaine/ }).click();
    await choose("Panier", "Weekend");
    await click("Retirer une personne");
    await page.getByText("2 pers.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    await click("Ajouter une personne");
    await page.getByText("3 pers.", { exact: true }).waitFor();
    await click("Remplacer");
    await click("Annuler");
    await page.locator(".meal").first().waitFor();
    assert.equal(await page.locator(".meal").count(), 1);
    await click("Remplacer");
    await click("Ajouter une recette");
    await field("Nom de la recette", "Galettes");
    await field("Quantité", "100");
    await field("Unité", "g");
    await field("Ingrédient", "farine");
    await click("Enregistrer la recette");
    await page.getByRole("searchbox").fill("galette");
    await click("Remplacer par Galettes");
    await page.locator(".meal").first().getByText("Galettes").waitFor();
    assert.equal(await page.locator(".meal").count(), 1);
    await page.locator(".meal").first().getByText("3 pers.").waitFor();
    await click("Retirer une personne");
    await page.getByText("2 pers.", { exact: true }).waitFor();
    await click("Voir la liste de courses");
    await page.getByText("100 g farine").click();
    await page.getByText("1 / 1 articles cochés").waitFor();
    await click("Paniers");
    await click("Retirer");
    await page
      .getByText("Galettes", { exact: true })
      .waitFor({ state: "hidden" });
    await click("Recettes");
    await addIcon.waitFor();
    await click("Ajouter au panier");
    await basketIcon.waitFor();
    await click("Galettes");
    await click("Supprimer la recette");
    const confirmation = page.getByRole("alertdialog");
    await confirmation.getByText(/Weekend/).waitFor();
    await click("Annuler");
    await confirmation.waitFor({ state: "hidden" });
    await click("Supprimer la recette");
    await click("Confirmer la suppression");
    await page
      .locator(".p-toast")
      .getByText("Recette supprimée · Galettes")
      .waitFor();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(await page.locator("article").count(), 0);
    await click("Paniers");
    await selected.waitFor();
    assert.equal(await page.locator(".meal").count(), 0);
    await selected.click();
    await page.getByRole("option", { name: /Menus de la semaine/ }).click();
    await click("Supprimer le panier");
    await page.getByRole("alertdialog").waitFor();
    await click("Annuler");
    await page.locator(".meal").waitFor();
    await click("Supprimer le panier");
    await click("Confirmer la suppression");
    await page.getByRole("alertdialog").waitFor({ state: "hidden" });
    await page
      .locator(".p-toast")
      .getByText(/Panier supprimé · Menus/)
      .waitFor();
    assert.equal(await selected.innerText(), "Weekend");
    await click("Supprimer le panier");
    await click("Confirmer la suppression");
    await page.getByText("Préparez vos prochains repas").waitFor();
    await page.setViewportSize({ width: 375, height: 720 });
    assert(await page.evaluate(() => document.body.scrollWidth <= 375));
    console.log("Parcours Chromium validé");
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
