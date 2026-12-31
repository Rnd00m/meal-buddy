import { testOfflineIdentity } from "./offlineIdentity.browser.ts";
import { testRecipeSearch } from "./recipeSearch.browser.ts";
import { checkGestureArea, testSystemBars } from "./systemBars.browser.ts";
import { testScreenWake } from "./screenWake.browser.ts";
import { chromium, type Locator } from "playwright";
import { compressPhoto } from "../server/domains/imports/photo.ts";
import sharp from "sharp";
import { browserBackend } from "./browserBackend.ts";

import assert from "node:assert/strict";
const { savedBasket, stop, remoteFavorite, releaseUpdate, confirmAddress } =
  await browserBackend();
try {
  const browser = await chromium.launch();
  try {
    await testOfflineIdentity(browser, "http://127.0.0.1:5197");
    await testRecipeSearch(browser, "http://127.0.0.1:5197");
    await testSystemBars(browser, "http://127.0.0.1:5197");
    await testScreenWake(browser, "http://127.0.0.1:5197");
    const context = await browser.newContext({
      viewport: { width: 1120, height: 900 },
      hasTouch: true,
    });
    const page = await context.newPage();
    async function checkDisabledLabel(button: Locator) {
      assert(await button.isDisabled());
      await button.hover();
      await button.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((a) => a.finished));
      });
      const { color, background } = await button.evaluate((element) => ({
        color: getComputedStyle(element).color,
        background: getComputedStyle(element).backgroundColor,
      }));
      assert.notEqual(color, background);
    }
    page.setDefaultTimeout(6000);
    let signal: ((stamp: string) => void) | undefined;
    await page.routeWebSocket("**/realtime/v1/websocket**", (socket) => {
      socket.onMessage((message) => {
        const [join, ref, topic, event, payload] = JSON.parse(
          message.toString(),
        );
        if (event === "phx_join") {
          const filter = payload.config.postgres_changes[0];
          assert.equal(filter.table, "meal_signals");
          signal = (stamp) =>
            socket.send(
              JSON.stringify([
                join,
                null,
                topic,
                "postgres_changes",
                {
                  ids: [1],
                  data: {
                    type: "UPDATE",
                    schema: "public",
                    table: "meal_signals",
                    record: { stamp },
                    old_record: {},
                    columns: [{ name: "stamp", type: "uuid" }],
                  },
                },
              ]),
            );
          socket.send(
            JSON.stringify([
              join,
              ref,
              topic,
              "phx_reply",
              {
                status: "ok",
                response: { postgres_changes: [{ ...filter, id: 1 }] },
              },
            ]),
          );
        } else if (event === "heartbeat")
          socket.send(
            JSON.stringify([
              join,
              ref,
              topic,
              "phx_reply",
              { status: "ok", response: {} },
            ]),
          );
      });
    });
    page.on("pageerror", console.error);
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).first().click();
    const activeFilters = () =>
      page.locator('.filters button[aria-pressed="true"]').allTextContents();
    const navigate = (name: string) =>
      page.getByRole("tab", { name, exact: true }).click();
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
    const favicon = await page.locator('link[rel="icon"]').getAttribute("href");
    assert(
      favicon &&
        (await page.request.get(new URL(favicon, page.url()).href)).ok(),
    );
    for (const width of [1120, 320]) {
      await page.setViewportSize({ width, height: 680 });
      const edges = await page.evaluate(() => {
        const title = document.querySelector(".intro")!.getBoundingClientRect();
        const header = document
          .querySelector("header")!
          .getBoundingClientRect();
        const grid = document.querySelector(".grid")!.getBoundingClientRect();
        return [
          title.left,
          title.top - header.bottom,
          document.documentElement.clientWidth - title.right,
          document.documentElement.scrollHeight - grid.bottom - scrollY,
        ];
      });
      assert(
        Math.max(...edges) - Math.min(...edges) < 1,
        "Espacement uniforme autour du contenu",
      );
      const search = page.getByRole("searchbox");
      const toolbar = page.locator(".tools");
      const checkPinned = async () => {
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
        const header = (await page.locator("header").boundingBox())!;
        if (width > 760) assert.equal(header.y, 0);
        else assert(header.y + header.height <= 0);
        const expectedTop = width > 760 ? header.height : 0;
        assert(Math.abs((await toolbar.boundingBox())!.y - expectedTop) < 1);
      };
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      assert(await page.evaluate(() => window.scrollY > 300));
      await checkPinned();
      const lastRecipe = page.locator("article .picture").last();
      const scrollPosition = await page.evaluate(() => window.scrollY);
      await lastRecipe.click();
      const recipePage = page.locator("main.recipe-page");
      await recipePage.locator("h1:focus").waitFor();
      assert.match(page.url(), /#\/recettes\//);
      assert.equal(await page.getByRole("dialog").count(), 0);
      assert.equal(await search.isVisible(), false);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const menu = page.locator(".pages > header");
      assert.equal(await menu.isVisible(), width > 760);
      if (width > 760) {
        assert.equal((await menu.boundingBox())!.y, 0);
        await menu.getByRole("button", { name: "Connexion" }).waitFor();
      }
      assert.equal(
        (await recipePage.locator("header").boundingBox())!.y,
        width > 760 ? (await menu.boundingBox())!.height : 0,
      );
      if (width === 320) {
        const direct = await context.newPage();
        await direct.goto(page.url(), { waitUntil: "domcontentloaded" });
        await direct.locator(".recipe-page h1").waitFor({ timeout: 6000 });
        assert.equal(await direct.title(), await page.title());
        await direct
          .getByRole("button", { name: "Retour", exact: true })
          .click();
        await direct.getByRole("searchbox").waitFor({ timeout: 6000 });
        await direct.close();
      }
      await page.goBack();
      await search.waitFor();
      await checkPinned();
      assert.equal(await page.evaluate(() => window.scrollY), scrollPosition);
      await page.goForward();
      await recipePage.waitFor();
      if (width > 760) {
        const recipesTab = page.getByRole("tab", {
          name: "Recettes",
          exact: true,
        });
        assert.equal(await recipesTab.getAttribute("tabindex"), "0");
        await recipesTab.press("Enter");
      } else await click("Retour");
      await search.waitFor();
      await checkPinned();
      await search.click();
      if (width === 320) await page.setViewportSize({ width, height: 390 });
      for (const letter of "verrines") {
        await search.pressSequentially(letter);
        await checkPinned();
      }
      await search.press("Enter");
      await search.blur();
      await page.setViewportSize({ width, height: 680 });
      await checkPinned();
      assert.equal(await page.locator("article").count(), 1);
      const card = (await page.locator("article").boundingBox())!;
      const tools = (await toolbar.boundingBox())!;
      assert(card.y >= tools.y + tools.height && card.y < 680);
      await lastRecipe.click();
      await click("Retour");
      await search.waitFor();
      assert.equal(await search.inputValue(), "verrines");
      await checkPinned();
      await search.fill("aucun résultat possible");
      await page.getByText("Aucune recette trouvée").waitFor();
      await checkPinned();
      await search.fill("");
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const dessert = page.getByRole("button", {
        name: "Desserts",
        exact: true,
      });
      const neutralColor = await dessert.evaluate(
        (el) => getComputedStyle(el).color,
      );
      await click("Desserts");
      await checkPinned();
      assert.equal(await page.locator("article").count(), 1);
      await click("Desserts");
      assert.equal(
        await dessert.evaluate((el) => getComputedStyle(el).color),
        neutralColor,
      );
      assert.deepEqual(await activeFilters(), ["Toutes"]);
      assert((await page.locator("article").count()) > 1);
      await page.evaluate(() => window.scrollTo(0, 0));
      if (width > 760) {
        await page.locator("article .picture").first().click();
        await recipePage.waitFor();
        await navigate("Paniers");
        await recipePage.waitFor({ state: "detached" });
        await page
          .getByRole("heading", { name: /panier/i })
          .first()
          .waitFor();
        await navigate("Recettes");
        await search.waitFor();
      }
    }
    const addButton = page.getByRole("button", {
      name: "Ajouter une recette",
      exact: true,
    });
    const accountButton = page.getByRole("button", {
      name: "Connexion",
      exact: true,
    });
    const nav = page.getByRole("tablist", { name: "Navigation principale" });
    await nav.waitFor();
    assert(
      (await accountButton.boundingBox())!.y < (await nav.boundingBox())!.y,
    );
    assert((await addButton.boundingBox())!.width <= 48);
    assert(await nav.evaluate((el) => el.scrollWidth <= el.clientWidth));
    const session = await page.context().newCDPSession(page);
    const swipe = async (
      x: number,
      y: number,
      dx: number,
      preview?: string,
    ) => {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let i = 1; i <= 5; i++)
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + (dx * i) / 5, y }],
        });
      if (preview) {
        const neighbor = page.locator(".page-preview h1");
        await neighbor.waitFor();
        assert.equal(await neighbor.textContent(), preview);
        const track = await page.locator(".page-track").boundingBox();
        assert(
          track &&
            Math.sign(track.x) === Math.sign(dx) &&
            Math.abs(track.x) < track.width,
        );
      }
      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    };
    const selectedPage = (name: string) =>
      page.getByRole("tab", { name, selected: true }).waitFor();
    const checkMobileBasketButton = async () => {
      const button = page.getByRole("button", { name: "Nouveau panier" });
      await button.locator("svg.lucide-plus").waitFor();
      assert(await button.locator("span").isHidden());
      assert.equal((await button.boundingBox())!.width, 44);
    };
    await page.locator(".filters").evaluate((el) => (el.scrollLeft = 0));
    const filters = await page.locator(".filters").boundingBox();
    await swipe(250, filters!.y + 16, -160);
    await page.waitForFunction(
      () => document.querySelector(".filters")!.scrollLeft > 0,
    );
    await selectedPage("Recettes");
    // Start the gesture below all rows of filters, even on narrow screens.
    const swipeY = Math.ceil(filters!.y + filters!.height + 40);
    await swipe(250, swipeY, -42, "Mes paniers");
    await page.locator(".page-preview").waitFor({ state: "detached" });
    await selectedPage("Recettes");
    assert.equal((await page.locator(".page-track").boundingBox())!.x, 0);
    await swipe(250, swipeY, -160, "Mes paniers");
    await selectedPage("Paniers");
    await swipe(250, swipeY, -160, "Liste de courses");
    await selectedPage("Courses");
    await swipe(60, swipeY, 160, "Mes paniers");
    await selectedPage("Paniers");
    await swipe(60, swipeY, 160);
    await selectedPage("Recettes");
    const checkSettled = async (name: string, title: string) => {
      await selectedPage(name);
      await page.locator(".page-preview").waitFor({ state: "detached" });
      assert.equal(await page.locator("main h1").textContent(), title);
      assert.equal((await page.locator(".page-track").boundingBox())!.x, 0);
    };
    await checkSettled("Recettes", "Les recettes");
    // No wait for the first animation before starting the next gesture.
    await swipe(250, swipeY, -160);
    await swipe(250, swipeY, -160);
    await checkSettled("Courses", "Liste de courses");
    await swipe(60, swipeY, 160);
    await swipe(60, swipeY, 160);
    await checkSettled("Recettes", "Les recettes");
    await swipe(250, swipeY, -160);
    await swipe(60, swipeY, 160);
    await checkSettled("Recettes", "Les recettes");
    await session.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 47, bottom: 34 },
    });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    assert.equal((await page.locator(".tools").boundingBox())!.y, 47);
    await checkGestureArea(page);
    await session.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
    await page.evaluate(() => window.scrollTo(0, 0));
    await session.detach();
    for (const name of ["Paniers", "Courses"]) {
      await navigate(name);
      assert.equal(
        await page
          .locator("main .meal, main .page-add, main .p-checkbox")
          .count(),
        0,
      );
      assert.equal(
        await page.getByRole("button", { name: "Créer un compte" }).count(),
        0,
      );
      await page
        .getByRole("main")
        .getByRole("button", { name: "Se connecter", exact: true })
        .click();
      await page.getByRole("dialog", { name: "Connexion" }).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    }
    await navigate("Recettes");
    await page.setViewportSize({ width: 1120, height: 900 });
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
    await page.getByRole("button", { name: "Installer Meal Buddy" }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Créer un compte" }).count(),
      0,
    );
    await field("Adresse e-mail", "admin@example.org");
    await field("Mot de passe", "admin-test");
    await click("Se connecter");
    await click("Chef");
    await page.setViewportSize({ width: 320, height: 680 });
    await click("Créer un lien d’inscription");
    const qr = page.getByRole("img", { name: "QR code d’inscription" });
    await qr.waitFor();
    assert(
      await qr
        .locator("canvas")
        .evaluate((el: HTMLCanvasElement) => el.toDataURL().length > 1000),
    );
    const signupUrl = await page
      .getByLabel("Lien d’inscription", { exact: true })
      .inputValue();
    assert.match(signupUrl, /#inscription\/[a-f0-9-]{36}$/);
    const download = page.waitForEvent("download");
    await click("Télécharger le QR code");
    assert.equal(
      (await download).suggestedFilename(),
      "invitation-meal-buddy.png",
    );
    await field("Nom de la famille", "Famille Test");
    await click("Créer une famille");
    await click("Famille Test");
    await page.getByRole("button", { name: "Supprimer la famille" }).waitFor();
    assert.equal(
      await page.getByRole("dialog").locator('input[type="email"]').count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Créer un lien d’invitation" })
        .getAttribute("type"),
      "button",
    );
    await click("Créer un lien d’invitation");
    const familyQR = page.getByRole("img", {
      name: "QR code d’invitation familiale",
    });
    await familyQR.waitFor();
    assert(
      await familyQR
        .locator("canvas")
        .evaluate((el: HTMLCanvasElement) => el.toDataURL().length > 1000),
    );
    const familyUrl = await page
      .getByLabel("Lien d’invitation familiale", { exact: true })
      .inputValue();
    assert.match(familyUrl, /\/#famille\/([a-f0-9-]{36})$/);
    const familyDownload = page.waitForEvent("download");
    await click("Télécharger le QR code");
    assert.equal(
      (await familyDownload).suggestedFilename(),
      "invitation-famille-meal-buddy.png",
    );

    await click("Créer un lien d’invitation");
    await page.waitForFunction(
      (old) =>
        Array.from(document.querySelectorAll("input")).some(
          (input) => input.value.includes("#famille/") && input.value !== old,
        ),
      familyUrl,
    );
    const signupFamilyUrl = await page
      .getByLabel("Lien d’invitation familiale", { exact: true })
      .inputValue();
    await click("Se déconnecter");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 1120, height: 900 });
    await page.goto(familyUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("dialog", { name: "Inscription" }).waitFor();
    await page.getByText("« Famille Test »", { exact: true }).waitFor();
    await click("Déjà inscrit ? Se connecter");
    await page.getByRole("dialog", { name: "Connexion" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.goto(signupUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("dialog", { name: "Inscription" }).waitFor();
    assert.equal(new URL(page.url()).hash, "");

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
    await page.getByRole("dialog", { name: "Connexion" }).waitFor();
    await field("Mot de passe", "Épices et cacao 7!");
    await click("Se connecter");
    await page
      .getByText("Confirmez votre adresse e-mail avant de vous connecter.", {
        exact: true,
      })
      .waitFor();
    await confirmAddress();
    await click("Se connecter");
    await page.getByText("Votre carnet est vide").waitFor();
    await page.getByRole("button", { name: "Chef_Anne42" }).waitFor();
    await click("Ajouter une recette");
    const imports = page.getByRole("tab", { name: "Imports" });
    const creation = page.getByRole("tab", { name: "Création" });
    await creation.waitFor();
    assert.deepEqual(
      await page.getByRole("dialog").getByRole("tab").allTextContents(),
      ["Création", "Imports"],
    );
    const fieldHeight = (label: string) =>
      page.getByLabel(label, { exact: true }).evaluate((el) => el.clientHeight);
    const inputHeight = await fieldHeight("Nom de la recette");
    assert(await page.getByLabel("Lien de recette").isHidden());
    await imports.click();
    assert.equal(await fieldHeight("Lien de recette"), inputHeight);
    const linkBox = (await page.getByLabel("Lien de recette").boundingBox())!;
    const importBox = (await page
      .getByRole("button", { name: "Importer", exact: true })
      .boundingBox())!;
    assert.equal(importBox.height, linkBox.height);
    assert(importBox.y >= linkBox.y + linkBox.height);
    assert(await page.getByLabel("Nom de la recette").isHidden());
    await page.locator('input[accept*=".html"]').setInputFiles({
      name: "recette.html",
      mimeType: "text/html",
      buffer: Buffer.from(`<h1>Pain de campagne</h1>
      <section><h2>Ingrédients pour 4</h2><ul><li>250 g de farine</li></ul></section>
      <section><h2>Préparation</h2><p>Pétrir.</p><p>Cuire.</p></section>`),
    });
    await page.locator("#step-1").waitFor();
    assert.equal(await page.locator("#step-1").inputValue(), "Cuire.");
    await imports.click();
    const remotePhoto = "https://example.org/crepes.jpg";
    const source = await sharp({
      create: { width: 1400, height: 800, channels: 3, background: "orange" },
    })
      .jpeg()
      .toBuffer();
    const waitForProgress = async (label: string) => {
      const dialog = page.getByRole("dialog");
      const progress = dialog.getByRole("status").filter({ hasText: label });
      await progress.waitFor();
      const spinner = progress.locator("svg");
      await spinner.waitFor();
      const bounds = (await dialog.boundingBox())!;
      const overlay = (await progress.boundingBox())!;
      assert(Math.abs(overlay.y - bounds.y) < 2);
      assert(Math.abs(overlay.height - bounds.height) < 3);
      const box = (await spinner.boundingBox())!;
      assert(Math.abs(box.x + box.width / 2 - bounds.x - bounds.width / 2) < 2);
      assert(box.y > bounds.y && box.y + box.height < bounds.y + bounds.height);
      assert(
        await dialog
          .locator(".p-dialog-content")
          .evaluate((el) => el.hasAttribute("inert")),
      );
    };
    const bookPage = async (lines: string[]) =>
      Buffer.from(
        await page.evaluate((lines) => {
          const canvas = document.createElement("canvas");
          canvas.width = 1050;
          canvas.height = 650;
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, 1050, 650);
          ctx.fillStyle = "black";
          ctx.font = "40px Arial";
          lines.forEach((line, i) => ctx.fillText(line, 75, 70 + i * 73));
          return canvas.toDataURL().split(",")[1];
        }, lines),
        "base64",
      );
    const cover = await bookPage([
      "Pain maison",
      "Pour 4 personnes",
      "Ingrédients",
      "250 g de farine",
      "10 g de sel",
    ]);
    const instructions = await bookPage([
      "Préparation",
      "Mélanger la farine et le sel.",
      "Pétrir la pâte pendant dix minutes.",
    ]);
    const scanBook = async (target: typeof page, first: boolean) => {
      const scan = target.getByRole("region", {
        name: "Importer depuis un livre",
      });
      await scan
        .locator(first ? "input[capture=environment]" : "input[multiple]")
        .setInputFiles({
          name: "page.png",
          mimeType: "image/png",
          buffer: cover,
        });
      await scan.getByText("Page 1").waitFor();
      const secondPage = {
        name: "suite.png",
        mimeType: "image/png",
        buffer: instructions,
      };
      if (first) {
        await scan
          .locator("input[multiple]")
          .setInputFiles([
            { name: "test.jpg", mimeType: "image/jpeg", buffer: source },
            secondPage,
          ]);
        await click("Monter la page 3");
        await click("Retirer la page 3");
        await click("Recadrer la page 1");
        await scan.getByRole("slider").first().press("ArrowRight");
        await click("Terminer le recadrage");
      } else {
        await scan
          .locator("input[capture=environment]")
          .setInputFiles(secondPage);
        await scan.getByText("Page 2").waitFor();
      }
      if (first)
        await scan.getByRole("checkbox", { name: /Relire le texte/ }).check();
      await scan.getByRole("button", { name: "Analyser les photos" }).click();
      if (first) {
        const text = scan.getByLabel("Texte de la page 1");
        await text.waitFor({ timeout: 20000 });
        assert.match(await text.inputValue(), /Pain maison/);
        await text.fill(
          (await text.inputValue()).replace("Pain maison", "Pain corrigé"),
        );
        await click("Importer le texte corrigé");
      }
      const title = target.getByLabel("Nom de la recette");
      await title.waitFor({ timeout: 20000 });
      assert.equal(
        await title.inputValue(),
        first ? "Pain corrigé" : "Pain maison",
      );
      assert.match(
        await target.locator("#step-0").inputValue(),
        /farine et le sel/,
      );
      assert.equal(await target.locator("img.preview").count(), 0);
      assert.equal(
        await target
          .getByLabel("Ingrédient", { exact: true })
          .first()
          .inputValue(),
        "farine",
      );
    };
    await scanBook(page, true);
    await imports.click();
    await page
      .getByRole("region", { name: "Importer depuis un livre" })
      .waitFor();
    await page.route(remotePhoto, (route) =>
      route.fulfill({ contentType: "image/jpeg", body: source }),
    );
    let downloads = 0;
    await page.route("**/api/v1/imports/photo", async (route) => {
      await waitForProgress("Enregistrement de la recette en cours");
      downloads++;
      if (
        route.request().postDataJSON().url === "https://example.org/broken.jpg"
      ) {
        await route.fulfill({
          status: 400,
          json: { message: "Photo inaccessible." },
        });
        return;
      }
      assert.equal(route.request().postDataJSON().url, remotePhoto);
      assert(route.request().headers().authorization.startsWith("Bearer "));
      await route.fulfill({
        contentType: "image/webp",
        body: await compressPhoto(source),
      });
    });
    await page.route("**/api/v1/imports/recipe", async (route) => {
      await waitForProgress("Import");
      await route.fulfill({
        json: {
          title: "Crêpes",
          ingredients: [{ qty: null, unit: "", name: "Farine" }],
          category: "Plat",
          minutes: 20,
          prepMinutes: 5,
          cookMinutes: 15,
          servings: 2,
          image: remotePhoto,
          steps: "Cuire.\n\nMélanger.",
        },
      });
    });
    await field("Lien de recette", "https://jow.fr/recipes/test");
    await click("Importer");
    const importedPreview = page.getByRole("img", {
      name: "Aperçu de la photo importée",
    });
    await importedPreview.waitFor();
    await importedPreview.evaluate((img: HTMLImageElement) => img.decode());
    const photoInput = page.getByLabel("Lien HTTPS de la photo", {
      exact: true,
    });
    assert.equal(await photoInput.count(), 0);
    await click("Modifier le lien de la photo importée");
    assert.equal(await photoInput.inputValue(), remotePhoto);
    await click("Retirer la photo 1");
    assert.equal(await photoInput.inputValue(), "");
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(downloads, 0);
    await click("Ajouter une recette");
    await imports.click();
    await field("Lien de recette", "https://jow.fr/recipes/test");
    await click("Importer");
    await importedPreview.waitFor();
    await page.getByLabel("Étape 2", { exact: true }).waitFor();
    assert.equal(await creation.getAttribute("aria-selected"), "true");
    const prep = page.getByLabel("Préparation (min)", { exact: true });
    const cook = page.getByLabel("Cuisson (min)", { exact: true });
    assert.equal(await prep.inputValue(), "5");
    assert.equal(await cook.inputValue(), "15");
    await cook.fill("18");
    await cook.blur();
    await page.getByText("Total : 23 min", { exact: true }).waitFor();
    const stepHandle = (index: number) =>
      page.getByRole("button", {
        name: "Déplacer l’étape " + index,
        exact: true,
      });
    await stepHandle(2).dragTo(stepHandle(1), {
      targetPosition: { x: 20, y: 4 },
    });
    assert.equal(await page.locator("#step-0").inputValue(), "Mélanger.");
    await stepHandle(1).press("ArrowDown");
    await stepHandle(2).press("ArrowUp");
    assert.equal(
      await page.getByLabel("Étape 1", { exact: true }).inputValue(),
      "Mélanger.",
    );
    const stepViewport = page.viewportSize()!;
    async function checkEditorRow(
      input: Locator,
      handle: Locator,
      remove: Locator,
    ) {
      const box = (await input.boundingBox())!;
      const left = (await handle.boundingBox())!;
      const right = (await remove.boundingBox())!;
      assert(left.x >= 0 && left.x + left.width <= box.x + 1);
      assert(right.x >= box.x + box.width - 1);
      assert(right.x + right.width <= page.viewportSize()!.width);
      for (const button of [left, right]) {
        assert(
          Math.abs(button.y + button.height / 2 - box.y - box.height / 2) < 1,
        );
        assert(button.width >= 44 && button.height >= 44);
      }
    }
    for (const width of [320, 390, 600, 1120]) {
      await page.setViewportSize({ width, height: 740 });
      await checkEditorRow(
        page.locator("#step-0"),
        stepHandle(1),
        page.getByRole("button", { name: "Supprimer l’étape 1", exact: true }),
      );
    }
    await page.setViewportSize(stepViewport);
    await field("Étape 2", "Faire cuire.");
    await click("Ajouter une étape");
    await field("Étape 3", "Servir.");
    await click("Supprimer l’étape 3");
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
    await choose("Catégorie", "Apéritif");
    await choose("Catégorie", "Petit-déjeuner");
    assert(
      await page
        .locator(".p-dialog-content")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    const editTags = page.getByRole("button", { name: "Choisir les tags" });
    assert.equal(await editTags.innerText(), "Ajouter un tag");
    assert.equal(await editTags.locator("svg.lucide-tags").count(), 1);
    await click("Choisir les tags");
    assert(
      await page
        .getByRole("dialog", { name: "Tags de la recette" })
        .locator(".p-dialog-content")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await field("Nom du tag", "Rapide");
    await click("Bleu");
    await click("Créer le tag");
    await page
      .getByRole("button", { name: "Rapide", exact: true, pressed: true })
      .waitFor();
    await field("Nom du tag", "Maison");
    await click("Créer le tag");
    await page
      .getByRole("button", { name: "Maison", exact: true, pressed: true })
      .waitFor();
    await click("Terminé");
    await page
      .getByRole("dialog", { name: "Tags de la recette" })
      .waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).overflowY,
      ),
      "hidden",
    );
    assert.equal(await editTags.innerText(), "");
    assert.equal(await editTags.locator("svg.lucide-plus").count(), 1);
    assert.equal(
      await page.locator(".tag-picker .recipe-tags + button").count(),
      1,
    );
    await page.setViewportSize({ width: 1120, height: 900 });
    await field("Quantité", "200");
    await field("Unité", "g");
    await field("Ingrédient", "farine");
    assert.equal(downloads, 0);
    // A broken second link must roll back the first upload and keep the draft open.
    await click("Ajouter un lien");
    await field("Lien HTTPS de la photo 2", "https://example.org/broken.jpg");
    const rollback = page.waitForRequest(
      (r) => r.method() === "DELETE" && r.url().endsWith("/api/v1/photos"),
    );
    await click("Enregistrer la recette");
    assert.equal((await rollback).postDataJSON().paths.length, 1);
    await page.locator(".p-toast").getByText("Photo inaccessible.").waitFor();
    await page.locator(".modal-progress").waitFor({ state: "detached" });
    assert.equal(downloads, 2);
    await click("Retirer la photo 2");
    const savedPhoto = page.waitForRequest(
      (r) => r.url().endsWith("/api/v1/recipes") && r.method() === "POST",
    );
    await click("Enregistrer la recette");
    const payload = (await savedPhoto).postDataJSON();
    assert.equal(downloads, 3);
    assert.match(payload.recipe.image, /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/);
    assert(!JSON.stringify(payload).includes(remotePhoto));
    const addIcon = page.locator(".meta > button .lucide-plus");
    const basketIcon = page.locator(".meta > button .lucide-shopping-basket");
    await addIcon.waitFor();
    await page.locator("article .recipe-tags").getByText("Rapide").waitFor();
    const orderSaved = (action = "reorder") =>
      page.waitForResponse((response) =>
        response
          .url()
          .endsWith(
            action === "manualItem"
              ? "/shopping-items"
              : action === "reorderTags"
                ? "/tags/order"
                : "/shopping-order",
          ),
      );
    const dragFirstToLast = async (handles: Locator, action: string) => {
      // Wait until the dialog has finished scaling and the handles are stable.
      await handles.first().click({ trial: true });
      const topHandle = (await handles.first().boundingBox())!;
      const bottomHandle = (await handles.last().boundingBox())!;
      assert.equal(topHandle.height, bottomHandle.height);
      const drag = await page.context().newCDPSession(page);
      const moved = orderSaved(action);
      for (let i = 0; i <= 6; i++) {
        await drag.send("Input.dispatchTouchEvent", {
          type: i === 0 ? "touchStart" : "touchMove",
          touchPoints: [
            {
              x: topHandle.x + 20,
              y:
                topHandle.y +
                20 +
                ((bottomHandle.y - topHandle.y + 12) * i) / 6,
            },
          ],
        });
      }
      await drag.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await drag.detach();
      assert((await moved).ok());
    };
    const previousViewport = page.viewportSize()!;
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      const filterList = page.locator(".filters");
      const lastTag = filterList.locator(".tag-choice").last();
      await lastTag.evaluate((tag) => {
        for (let i = 0; i < 20; i++) {
          const copy = tag.cloneNode(true) as HTMLElement;
          copy.dataset.extra = "";
          tag.before(copy);
        }
      });
      const searchBox = (await page.locator(".search-row").boundingBox())!;
      const filterBox = (await filterList.boundingBox())!;
      assert(searchBox.y + searchBox.height <= filterBox.y);
      const scrollsHorizontally = await filterList.evaluate(
        (el) => el.scrollWidth > el.clientWidth,
      );
      assert.equal(scrollsHorizontally, width === 375);
      if (width === 375) {
        assert.equal(filterBox.height, (await lastTag.boundingBox())!.height);
      }
      await lastTag.click();
      assert.equal(await lastTag.getAttribute("aria-pressed"), "true");
      await lastTag.click();
      await filterList.evaluate((el) =>
        el.querySelectorAll("[data-extra]").forEach((copy) => copy.remove()),
      );
    }
    await page.setViewportSize(previousViewport);
    const toggleFilter = (name: string) =>
      page
        .locator(".filters")
        .getByRole("button", { name, exact: true })
        .click();
    await toggleFilter("Rapide");
    await toggleFilter("Maison");
    const badgeColors = (container: string, name: string) =>
      page
        .locator(container + " .tag-badge")
        .filter({ hasText: name })
        .evaluate((el) => {
          const css = getComputedStyle(el);
          return [
            css.backgroundColor,
            css.color,
            getComputedStyle(el.querySelector(".tag-dot")!).backgroundColor,
            css.borderTopColor,
            css.borderTopWidth,
            css.borderTopStyle,
          ];
        });
    const activeTagColors = await badgeColors(".filters", "Rapide");
    for (const tag of ["Rapide", "Maison"]) {
      const colors = await badgeColors(".filters", tag);
      assert.deepEqual(colors, await badgeColors("article", tag));
      assert.notEqual(colors[0], colors[2]);
      assert.deepEqual(colors.slice(4), ["1px", "solid"]);
    }
    const manageTags = page.getByRole("button", { name: "Gérer les tags" });
    assert.equal(await manageTags.innerText(), "");
    await click("Gérer les tags");
    await field("Nom du tag", "Été");
    await page.getByLabel("Nom du tag", { exact: true }).press("Enter");
    await page.getByRole("button", { name: "Modifier le tag Été" }).waitFor();
    const tagStyle = (container: string) =>
      page
        .locator(container + " .tag-badge")
        .filter({ hasText: "Été" })
        .evaluate((el) => {
          const css = getComputedStyle(el);
          return [
            css.height,
            css.padding,
            css.fontSize,
            css.borderRadius,
            css.backgroundColor,
            css.color,
          ];
        });
    const filterStyle = await tagStyle(".filters");
    assert.equal(filterStyle[4], "rgb(255, 255, 255)");
    const managedStyle = await tagStyle(".tag-options");
    assert.deepEqual(managedStyle.slice(0, 4), filterStyle.slice(0, 4));
    assert.notEqual(managedStyle[4], filterStyle[4]);
    assert.deepEqual(
      await badgeColors(".tag-options", "Rapide"),
      activeTagColors,
    );
    await page.setViewportSize({ width: 320, height: 680 });
    const tagHandles = page.locator(".tag-order .drag-handle");
    const filterNames = () =>
      page.locator(".filters .tag-badge").allTextContents();
    assert.deepEqual(await filterNames(), ["Été", "Maison", "Rapide"]);
    await field("Nom du tag", "e");
    assert.equal(await tagHandles.count(), 2);
    await dragFirstToLast(tagHandles, "reorderTags");
    await page.locator(".tag-order .drag-handle:enabled").first().waitFor();
    assert.deepEqual(await filterNames(), ["Rapide", "Maison", "Été"]);
    await field("Nom du tag", "");
    const keyMove = orderSaved("reorderTags");
    await tagHandles.first().press("ArrowDown");
    assert((await keyMove).ok());
    await click("Terminé");
    assert.deepEqual(await filterNames(), ["Maison", "Rapide", "Été"]);
    await page.setViewportSize({ width: 1120, height: 900 });
    await addIcon.waitFor();
    await toggleFilter("Été");
    await page.getByText("Aucune recette trouvée").waitFor();
    await toggleFilter("Été");
    assert.deepEqual(await tagStyle(".filters"), filterStyle);
    await addIcon.waitFor();
    await page.getByRole("searchbox").fill("sans correspondance");
    await page.getByText("Aucune recette trouvée").waitFor();
    await page.getByRole("searchbox").fill("farine");
    await addIcon.waitFor();
    await page.getByRole("searchbox").fill("");
    await click("Favoris");
    await page.getByText("Aucune recette trouvée").waitFor();
    await click("Favoris");
    await addIcon.waitFor();
    assert.deepEqual(await activeFilters(), ["Maison", "Rapide"]);
    await toggleFilter("Rapide");
    assert.deepEqual(await activeFilters(), ["Maison"]);
    await toggleFilter("Maison");
    assert.deepEqual(await activeFilters(), ["Toutes"]);
    await toggleFilter("Rapide");
    await click("Toutes");
    assert.deepEqual(await activeFilters(), ["Toutes"]);
    await toggleFilter("Maison");
    await click("Gérer les tags");
    await click("Modifier le tag Maison");
    await field("Nom du tag", "Familial");
    await click("Vert");
    await click("Enregistrer le tag");
    await click("Supprimer le tag Familial");
    await page.getByRole("alertdialog").waitFor();
    await page.mouse.click(3, 3);
    await page.getByRole("alertdialog").waitFor({ state: "hidden" });
    await page.getByRole("dialog", { name: "Gérer les tags" }).waitFor();
    await click("Supprimer le tag Familial");
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Annuler" })
      .click();
    await page.getByRole("alertdialog").waitFor({ state: "hidden" });
    await click("Supprimer le tag Familial");
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Supprimer", exact: true })
      .click();
    await page.getByText("Tag supprimé", { exact: true }).waitFor();
    await click("Terminé");
    assert.deepEqual(await activeFilters(), ["Toutes"]);
    const badges = page.locator("article .recipe-tags .p-badge");
    assert.equal(await badges.count(), 1);
    await page.locator("article .picture").click();
    assert.deepEqual(
      await badgeColors(".recipe-page .recipe-tags", "Rapide"),
      activeTagColors,
    );
    for (const selected of [false, true]) {
      await click("Ajouter ou retirer des tags");
      if (!selected)
        assert.deepEqual(await tagStyle(".tag-choices"), filterStyle);
      await page
        .getByRole("dialog", { name: "Tags de la recette" })
        .getByRole("button", { name: "Été", exact: true, pressed: selected })
        .click();
      await click("Appliquer");
      await page
        .getByRole("dialog", { name: "Tags de la recette" })
        .waitFor({ state: "hidden" });
      assert.equal(await badges.count(), selected ? 1 : 2);
      await page.getByRole("button", { name: "Modifier la recette" }).waitFor();
    }
    await click("Retirer le tag Rapide de la recette");
    await page
      .locator(".recipe-page .recipe-tags")
      .waitFor({ state: "hidden" });
    assert.equal(await badges.count(), 0);
    assert((await filterNames()).includes("Rapide"));
    await click("Ajouter ou retirer des tags");
    await page
      .getByRole("dialog", { name: "Tags de la recette" })
      .getByRole("button", { name: "Rapide", exact: true })
      .click();
    await click("Appliquer");
    await page.locator(".recipe-page .recipe-tags").waitFor();
    await page
      .getByRole("dialog", { name: "Tags de la recette" })
      .waitFor({ state: "hidden" });
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert(signal, "Realtime subscription missing");
    const remote = await remoteFavorite();
    assert.ok(remote.stamp);
    signal(remote.stamp);
    await page.locator("article .like[aria-pressed=true]").waitFor();

    await click("Ajouter une personne");
    await click("Ajouter au panier");
    await page.getByText(/Ajouté au panier · Menus de la semaine/).waitFor();
    await basketIcon.waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    await navigate("Paniers");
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
    assert.equal(await page.locator("article .duration").innerText(), "23 min");
    await click("Crêpes");
    assert.deepEqual(await page.locator(".timings dd").allTextContents(), [
      "5 min",
      "18 min",
    ]);
    await page.locator(".preparation li").first().waitFor();
    assert.deepEqual(await page.locator(".preparation li").allTextContents(), [
      "Mélanger.",
      "Faire cuire.",
    ]);
    await checkDisabledLabel(
      page
        .getByRole("main")
        .getByRole("button", { name: "Déjà dans le panier" }),
    );
    await click("Modifier la recette");
    await page
      .getByRole("dialog", { name: "Modifier la recette" })
      .getByRole("button", { name: "Retirer le tag Rapide de la recette" })
      .click();
    assert.equal(await editTags.innerText(), "Ajouter un tag");
    assert.equal(await editTags.locator("svg.lucide-tags").count(), 1);
    assert.equal(await badges.count(), 1);
    await field("Lien de recette", "https://jow.fr/recipes/test");
    await click("Remplacer les étapes");
    await page.getByText("Étapes importées.", { exact: false }).waitFor();
    assert.equal(
      await page.getByLabel("Étape 1", { exact: true }).inputValue(),
      "Cuire.",
    );
    assert.equal(
      await page.getByLabel("Ingrédient", { exact: true }).inputValue(),
      "farine",
    );
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await click("Retour");
    await page.getByRole("searchbox").waitFor();
    await navigate("Paniers");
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
    await checkMobileBasketButton();
    await click("Remplacer");
    await click("Annuler");
    await page.locator(".meal").first().waitFor();
    assert.equal(await page.locator(".meal").count(), 1);
    await click("Remplacer");
    await click("Ajouter une recette");
    await field("Nom de la recette", "Galettes");
    const description = page.getByRole("textbox", {
      name: "Description (facultative)",
    });
    await description.click();
    await description.evaluate((el) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData(
        "text/html",
        '<p><em>Essai</em> <a href="https://example.org">test</a></p>',
      );
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await description.getByText("Essai test").waitFor();
    assert.equal(await description.locator("em").textContent(), "Essai");
    assert.equal(await description.locator("a").count(), 0);
    await description.press("Control+a");
    await page.keyboard.press("Backspace");
    await click("Titre");
    await page.keyboard.type("Astuces");
    await page.keyboard.press("Enter");
    await click("Sous-titre");
    await page.keyboard.type("Service");
    await page.keyboard.press("Enter");
    await click("Gras");
    await page.keyboard.type("Conseil");
    await click("Gras");
    await page.keyboard.press("Enter");
    await click("Liste à puces");
    await click("Italique");
    await page.keyboard.type("Salade");
    await click("Italique");
    await page.keyboard.press("Enter");
    await click("Souligner");
    await page.keyboard.type("Sauce");
    await click("Souligner");
    await description.locator('li[data-list="bullet"]').nth(1).waitFor();
    await click("Liste numérotée");
    await description.locator('li[data-list="ordered"]').waitFor();
    const descriptionStyles = (root: Locator) =>
      root.locator("h1,h2,p,strong,li,em,u").evaluateAll((nodes) =>
        nodes.map((node) => {
          const css = getComputedStyle(node);
          return {
            tag: node.tagName,
            font: css.font,
            color: css.color,
            lineHeight: css.lineHeight,
            letterSpacing: css.letterSpacing,
            margin: css.margin,
            padding: css.padding,
            ...(node.tagName === "LI" && {
              marker: css.listStyleType,
              indent: getComputedStyle(node.parentElement!).paddingInlineStart,
              before: getComputedStyle(node, "::before").content,
            }),
          };
        }),
      );
    const editedStyles = await descriptionStyles(description);
    await imports.click();
    assert.equal(await fieldHeight("Lien de recette"), inputHeight);
    await creation.click();
    assert.equal(
      await page.getByLabel("Nom de la recette").inputValue(),
      "Galettes",
    );
    await field("Lien HTTPS de la photo", "https://example.org/photo.jpg");
    await click("Ajouter un lien");
    await field("Lien HTTPS de la photo 2", "https://example.org/second.jpg");
    const editorViewport = page.viewportSize()!;
    for (const width of [320, 1120]) {
      await page.setViewportSize({ width, height: 720 });
      for (const row of await page.locator(".photo-row").all()) {
        const input = (await row.locator("input").boundingBox())!;
        for (const button of await row.getByRole("button").all()) {
          const box = (await button.boundingBox())!;
          assert(
            Math.abs(box.y + box.height / 2 - input.y - input.height / 2) < 1,
          );
        }
      }
    }
    await page.setViewportSize(editorViewport);
    await click("Utiliser la photo 2 en couverture");
    assert.equal(
      await page
        .getByLabel("Lien HTTPS de la photo", { exact: true })
        .inputValue(),
      "https://example.org/second.jpg",
    );
    await page.getByText("Fichier", { exact: true }).click();
    assert.equal(await page.getByLabel("Lien HTTPS de la photo").count(), 0);
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#df582e";
      ctx.fillRect(0, 0, 1920, 1080);
      return canvas.toDataURL().split(",")[1];
    });
    await page.locator("form input[type=file]").setInputFiles(
      ["meal.png", "plate.png", "dish.png"].map((name) => ({
        name,
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      })),
    );
    await page.locator("img.preview").nth(2).waitFor();
    await click("Utiliser la photo 2 en couverture");
    await click("Retirer la photo 3");
    assert.equal(await page.locator("img.preview").count(), 2);
    assert.equal(
      await page
        .locator("img.preview")
        .first()
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
      1280,
    );

    await field("Quantité", "100");
    for (const label of ["Unité", "Ingrédient"]) {
      assert.equal(
        await page
          .getByLabel(label, { exact: true })
          .getAttribute("autocapitalize"),
        "none",
      );
    }
    await field("Unité", "sach");
    await page.getByRole("option", { name: "sachet", exact: true }).click();
    assert.equal(
      await page.getByLabel("Unité", { exact: true }).inputValue(),
      "sachet",
    );
    await field("Unité", "g");
    await click("Choisir les tags");
    await page
      .getByRole("dialog", { name: "Tags de la recette" })
      .getByRole("button", { name: "Rapide", exact: true })
      .click();
    await click("Terminé");
    await field("Ingrédient", "far");
    await page.getByRole("option", { name: "farine", exact: true }).click();
    await click("Ajouter un ingrédient");
    await page.getByLabel("Ingrédient", { exact: true }).last().fill("Sel");
    const saltHandle = page.getByRole("button", {
      name: "Déplacer Sel",
      exact: true,
    });
    const ingredients = page.getByLabel("Ingrédient", { exact: true });
    const ingredientViewport = page.viewportSize()!;
    const saltRow = saltHandle.locator("..");
    const quantityInput = saltRow.locator(".ingredient input").first();
    await quantityInput.fill("1234");
    await quantityInput.blur();
    for (const width of [320, 390, 600, 1120]) {
      await page.setViewportSize({ width, height: 740 });
      const inputs = saltRow.locator(".ingredient input");
      assert.equal(await quantityInput.inputValue(), "1234");
      assert(
        await quantityInput.evaluate(
          (input) => input.scrollWidth <= input.clientWidth,
        ),
      );
      const quantity = (await inputs.nth(0).boundingBox())!;
      const unit = (await inputs.nth(1).boundingBox())!;
      const name = (await ingredients.last().boundingBox())!;
      assert(
        Math.abs(quantity.y - name.y) < 1 && Math.abs(unit.y - name.y) < 1,
      );
      assert(
        quantity.x + quantity.width <= unit.x && unit.x + unit.width <= name.x,
      );
      await checkEditorRow(
        ingredients.last(),
        saltHandle,
        saltRow.getByLabel("Retirer"),
      );
    }
    await page.setViewportSize(ingredientViewport);
    await quantityInput.clear();
    await quantityInput.blur();
    await saltHandle.press("ArrowUp");
    assert.equal(await ingredients.first().inputValue(), "Sel");
    await saltHandle.press("ArrowDown");
    assert.equal(await ingredients.first().inputValue(), "farine");
    await click("Enregistrer la recette");
    await page.getByRole("searchbox").fill("galette");
    await page.locator("article img").waitFor();
    await click("Remplacer par Galettes");
    await page.locator(".meal").first().getByText("Galettes").waitFor();
    const meal = page.locator(".meal").first();
    assert.equal(await meal.locator(".meal-ingredients").innerText(), "farine");
    for (const width of [1120, 320, 375]) {
      await page.setViewportSize({ width, height: 720 });
      const row = (await meal.boundingBox())!;
      const replace = (await meal
        .getByRole("button", { name: "Remplacer" })
        .boundingBox())!;
      const remove = (await meal
        .getByRole("button", { name: "Retirer", exact: true })
        .boundingBox())!;
      assert(Math.abs(replace.y - remove.y) < 1);
      assert(Math.abs(row.x + row.width - remove.x - remove.width) < 1);
    }
    assert.equal(await page.locator(".meal").count(), 1);
    await page.locator(".meal").first().getByText("3 pers.").waitFor();
    await click("Retirer une personne");
    await page.getByText("2 pers.", { exact: true }).waitFor();
    const sharedList = Promise.withResolvers<ShareData>();
    await page.exposeFunction("captureShare", sharedList.resolve);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: Reflect.get(window, "captureShare"),
      });
    });
    await click("Voir la liste de courses");
    await checkMobileBasketButton();
    const article = page.getByRole("combobox", { name: "Article à ajouter" });
    await article.fill("café");
    const added = orderSaved("manualItem");
    await article.press("Enter");
    assert((await added).ok());
    await checkDisabledLabel(
      page.getByRole("button", { name: "Ajouter", exact: true }),
    );
    const manualName = page.getByRole("textbox", { name: "Nom de l’article" });
    await page.getByText("Café", { exact: true }).click();
    assert.equal(await manualName.inputValue(), "café");
    await manualName.fill("Thé");
    await manualName.press("Escape");
    await page.getByText("Café", { exact: true }).click();
    const renamed = orderSaved("manualItem");
    await manualName.fill("café moulu");
    await manualName.press("Enter");
    assert((await renamed).ok());
    await page.getByText("Café moulu", { exact: true }).click();
    const blurred = orderSaved("manualItem");
    await manualName.fill("café bio");
    await article.click();
    assert((await blurred).ok());
    const articleRemoved = orderSaved("manualItem");
    await click("Retirer Café bio");
    assert((await articleRemoved).ok());
    await article.fill("cafe");
    await page.getByRole("option", { name: "café", exact: true }).click();
    assert.equal(await article.inputValue(), "café");
    await article.clear();
    const rows = page.locator(".shopping-list li");
    const handles = rows.locator(".drag-handle");
    await dragFirstToLast(handles, "reorder");
    assert.equal(await rows.first().innerText(), "Sel");
    await navigate("Paniers");
    await navigate("Courses");
    assert.equal(await rows.first().innerText(), "Sel");
    const restored = orderSaved();
    await handles.first().press("ArrowDown");
    assert((await restored).ok());
    assert.equal(await rows.first().innerText(), "100 g farine");
    await click("Partager la liste…");
    assert.deepEqual(await sharedList.promise, { text: "100 g farine\nSel" });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await click("Copier la liste");
    await page
      .locator(".p-toast")
      .getByText("Liste copiée", { exact: true })
      .last()
      .waitFor();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      "100 g farine\nSel",
    );
    // Hold the first write while another item is checked and the first is undone.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const changeUrl = "**/api/v1/baskets/*/shopping-checks";
    await page.route(
      changeUrl,
      async (route) => {
        await gate;
        await route.continue();
      },
      { times: 1 },
    );
    const flour = page.getByText("100 g farine");
    const firstWrite = page.waitForRequest(changeUrl);
    await flour.click();
    await firstWrite;
    assert.equal(await rows.last().innerText(), "100 g farine");
    const salt = page.getByRole("checkbox", { name: "Sel" });
    assert(await salt.isEnabled());
    await page.getByText("Sel", { exact: true }).click();
    await page.getByText("2 / 2 articles cochés").waitFor();
    assert.equal(await rows.last().innerText(), "Sel");
    await flour.click();
    await page.getByText("1 / 2 articles cochés").waitFor();
    const undone = page.waitForResponse(
      (response) =>
        response.url().endsWith("/shopping-checks") &&
        response.request().postDataJSON().checked === false,
    );
    release();
    assert((await undone).ok());
    assert(await salt.isChecked());
    assert(
      !(await page.getByRole("checkbox", { name: "100 g farine" }).isChecked()),
    );
    await page.route(
      changeUrl,
      (route) =>
        route.fulfill({
          status: 400,
          json: { code: "P0001", message: "Article invalide" },
        }),
      { times: 1 },
    );
    await page.getByText("Sel", { exact: true }).click();
    await page.locator(".p-toast").getByText("Article invalide").waitFor();
    assert(await salt.isChecked());
    await page.getByText("1 / 2 articles cochés").waitFor();
    const remaining = page.getByLabel(
      "Exporter uniquement les articles non cochés",
    );
    await remaining.check();
    await click("Copier la liste");
    await page
      .locator(".p-toast")
      .getByText("Liste copiée", { exact: true })
      .last()
      .waitFor();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      "100 g farine",
    );
    await remaining.uncheck();
    // A mobile device may stay connected to Wi-Fi while Internet access fails.
    await page.route(
      changeUrl,
      (route) =>
        route.fulfill({ status: 503, json: { message: "Unavailable" } }),
      { times: 1 },
    );
    const connectionToast = page.locator(".connection-toast");
    const list = page.locator(".shopping-list");
    const listBeforeOffline = await list.boundingBox();
    await flour.click();
    await connectionToast.getByText(/1 modification en attente/).waitFor();
    assert.deepEqual(await list.boundingBox(), listBeforeOffline);
    assert.equal(
      await connectionToast.evaluate((el) => getComputedStyle(el).position),
      "fixed",
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Réessayer la connexion" })
        .count(),
      0,
    );
    assert.deepEqual(
      await connectionToast.evaluate((el) => {
        const { left, right } = el.getBoundingClientRect();
        return [left, innerWidth - right];
      }),
      [24, 24],
    );
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForTimeout(2800);
    assert.equal((await savedBasket("Weekend")).checked.length, 1);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await connectionToast.getByText(/Carnet synchronisé/).waitFor();
    assert.equal((await savedBasket("Weekend")).checked.length, 2);
    const unchecked = page.waitForResponse(changeUrl);
    await flour.click();
    assert((await unchecked).ok());
    await page.waitForFunction(
      async () => !!(await navigator.serviceWorker.getRegistration())?.active,
    );
    const manifest = await (
      await page.request.get(new URL("/manifest.webmanifest", page.url()).href)
    ).json();
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.theme_color, "#faf9f5");
    assert.equal(manifest.background_color, "#faf9f5");
    for (const icon of manifest.icons) {
      const file = await page.request.get(new URL(icon.src, page.url()).href);
      assert(file.ok());
      const image = await file.body();
      assert.equal(
        icon.sizes,
        image.readUInt32BE(16) + "x" + image.readUInt32BE(20),
      );
    }
    const offlinePage = await page.context().newPage();
    offlinePage.setDefaultTimeout(6000);
    try {
      await page.context().setOffline(true);
      await offlinePage.goto(page.url(), { waitUntil: "domcontentloaded" });
      const offlineTab = (name: string) =>
        offlinePage.getByRole("tab", { name, exact: true }).click();
      const offlineSalt = offlinePage.getByRole("checkbox", { name: "Sel" });
      await offlinePage.getByText(/Paniers et courses disponibles/).waitFor();
      await offlinePage.getByText("Galettes", { exact: true }).waitFor();
      await offlinePage
        .getByRole("button", { name: "Ajouter une recette", exact: true })
        .click();
      await offlinePage.getByRole("tab", { name: "Imports" }).click();
      await scanBook(offlinePage, false);
      await offlinePage.keyboard.press("Escape");
      await offlineTab("Paniers");
      await offlinePage
        .locator(".meal-title")
        .filter({ hasText: "Galettes" })
        .click();
      await offlinePage.getByRole("heading", { name: "Ingrédients" }).waitFor();
      await offlinePage
        .getByRole("img", { name: "Photo indisponible hors connexion" })
        .first()
        .waitFor();
      const notes = offlinePage.locator(".recipe-description");
      assert.equal(await notes.locator("h1").textContent(), "Astuces");
      assert.equal(await notes.locator("h2").textContent(), "Service");
      const sizes = await notes
        .locator("h1,h2,p")
        .evaluateAll((nodes) =>
          nodes.map((node) => parseFloat(getComputedStyle(node).fontSize)),
        );
      assert.deepEqual(sizes, [20, 17, 16]);
      assert.deepEqual(await descriptionStyles(notes), editedStyles);
      assert.equal(await notes.locator("strong").textContent(), "Conseil");
      assert.equal(await notes.locator("ul li em").textContent(), "Salade");
      assert.equal(await notes.locator("ol li u").textContent(), "Sauce");
      await offlinePage.keyboard.press("Escape");
      await offlineTab("Courses");
      await offlinePage.getByText("1 / 2 articles cochés").waitFor();
      assert(await offlineSalt.isEnabled());
      await offlinePage.getByText("Sel", { exact: true }).click();
      await offlinePage.getByText("0 / 2 articles cochés").waitFor();
      await offlineTab("Paniers");
      await offlinePage
        .getByRole("button", { name: "Ajouter une personne" })
        .click();
      await offlinePage.getByText("3 pers.", { exact: true }).waitFor();
      await offlineTab("Courses");
      const offlineRows = offlinePage.locator(".shopping-list li");
      await offlineRows.first().locator(".drag-handle").press("ArrowDown");
      assert.equal(await offlineRows.first().innerText(), "Sel");
      await offlinePage.getByText("150 g farine", { exact: true }).click();
      await offlinePage
        .locator(".connection-toast")
        .getByText(/4 modifications en attente/)
        .waitFor();
      assert.equal(
        await offlinePage.locator(".connection-toast .p-toast-message").count(),
        1,
      );
      await offlinePage.reload({ waitUntil: "domcontentloaded" });
      await offlinePage
        .locator(".connection-toast")
        .getByText(/4 modifications en attente/)
        .waitFor();
      assert.equal(
        await offlinePage.locator(".connection-toast .p-toast-message").count(),
        1,
      );
      await offlineTab("Courses");
      await offlinePage.getByText("1 / 2 articles cochés").waitFor();
      assert(
        await offlinePage
          .getByRole("checkbox", { name: "150 g farine" })
          .isChecked(),
      );
      assert(!(await offlineSalt.isChecked()));
      await page.context().setOffline(false);
      await offlinePage.waitForFunction(() => navigator.onLine);
      await offlinePage.evaluate(() =>
        window.dispatchEvent(new Event("focus")),
      );
      await offlinePage
        .getByText(/Carnet synchronisé/)
        .waitFor({ timeout: 15000 });
      const saved = await savedBasket("Weekend");
      assert.equal(saved.meals[0].count, 3);
      assert.equal(saved.checked.length, 1);
      assert.match(saved.checked[0], /farine/);
      // Simulate a damaged cached application script on an authenticated restart.
      await offlinePage.evaluate(async () => {
        const src = document.querySelector<HTMLScriptElement>(
          'script[type="module"][src*="/assets/index-"]',
        )!.src;
        const name = (await caches.keys()).find((key) =>
          key.startsWith("workbox-precache-"),
        )!;
        const cache = await caches.open(name);
        if (!(await cache.match(src)))
          throw new Error("Missing precached entry");
        await cache.put(
          src,
          new Response("/* interrupted download */", {
            headers: { "Content-Type": "text/javascript" },
          }),
        );
      });
      await offlinePage.reload({ waitUntil: "domcontentloaded" });
      await offlinePage
        .getByRole("link", { name: "Réparer le chargement" })
        .click({ timeout: 12000 });
      await offlinePage.waitForURL("**/repair.html");
      await offlinePage
        .getByText("Galettes", { exact: true })
        .waitFor({ timeout: 15000 });
      assert.equal(await offlinePage.locator("#startup").isVisible(), false);
      await offlinePage.reload({ waitUntil: "domcontentloaded" });
      await offlinePage.getByText("Galettes", { exact: true }).waitFor();
      await offlineTab("Courses");
      assert(
        await offlinePage
          .getByRole("checkbox", { name: "150 g farine" })
          .isChecked(),
      );
      assert(!(await offlineSalt.isChecked()));
    } finally {
      await offlinePage.close();
      await page.context().setOffline(false);
    }
    // Headless Chromium does not focus the original tab when its sibling closes.
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await navigate("Paniers");
    await page.getByText("3 pers.", { exact: true }).waitFor();
    await click("Retirer");
    await page
      .getByText("Galettes", { exact: true })
      .waitFor({ state: "hidden" });
    await navigate("Recettes");
    await addIcon.waitFor();
    await click("Ajouter au panier");
    await basketIcon.waitFor();
    await click("Galettes");
    await page.getByText("Photo 1 sur 2").waitFor();
    await page.locator(".p-galleria-next-button").click();
    await page.getByText("Photo 2 sur 2").waitFor();
    await click("Modifier la recette");
    await page.locator("img.preview").nth(1).waitFor();
    await description.locator("strong").waitFor();
    assert.equal(await description.locator("h1").textContent(), "Astuces");
    assert.equal(await description.locator("h2").textContent(), "Service");
    assert.equal(await description.locator("em").textContent(), "Salade");
    assert.equal(await description.locator("u").textContent(), "Sauce");
    await description.locator('li[data-list="ordered"]').waitFor();
    await description.locator('li[data-list="bullet"]').waitFor();
    await description.press("Control+a");
    await page.keyboard.press("Backspace");
    await click("Utiliser la photo 2 en couverture");
    await click("Enregistrer la recette");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page
      .getByRole("heading", { name: "Galettes", exact: true })
      .waitFor();
    await page.getByText("Photo 1 sur 2").waitFor();
    assert.equal(await page.locator(".recipe-description").count(), 0);
    // Hovering a PrimeVue toast pauses its timer above the last action.
    await page.mouse.move(1, 1);
    await page
      .locator(".p-toast")
      .getByText("Recette enregistrée · Galettes")
      .waitFor({ state: "hidden" });
    await click("Supprimer la recette");
    const confirmation = page.getByRole("alertdialog");
    await confirmation.getByText(/Weekend/).waitFor();
    await click("Annuler");
    await confirmation.waitFor({ state: "hidden" });
    await click("Supprimer la recette");
    const removed = page.waitForResponse(
      (r) =>
        r.request().method() === "DELETE" && r.url().endsWith("/api/v1/photos"),
    );
    await click("Confirmer la suppression");
    const deletion = await removed;
    assert.equal(deletion.status(), 204);
    assert.equal(deletion.request().postDataJSON().paths.length, 2);
    await page
      .locator(".p-toast")
      .getByText("Recette supprimée · Galettes")
      .waitFor();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(await page.locator("article").count(), 0);
    await navigate("Paniers");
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
    await click("Chef_Anne42");
    await page.getByRole("button", { name: "Se déconnecter" }).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Créer un lien d’inscription" })
        .count(),
      0,
    );
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.goto(familyUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("dialog", { name: "Ma famille" }).waitFor();
    await page.getByText("« Famille Test »", { exact: true }).waitFor();
    await click("Accepter l’invitation");
    await click("Famille Test");
    await page.getByText("Chef · admin@example.org", { exact: true }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Supprimer la famille" }).count(),
      0,
    );
    await click("Créer un lien d’invitation");
    await familyQR.waitFor();
    const memberLink = await page
      .getByLabel("Lien d’invitation familiale", { exact: true })
      .inputValue();
    await click("Se déconnecter");
    await page.getByRole("button", { name: "Connexion" }).waitFor();
    assert.equal(
      await page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const db = indexedDB.open("keyval-store");
            db.onerror = () => reject(db.error);
            db.onsuccess = () => {
              const count = db.result
                .transaction("keyval")
                .objectStore("keyval")
                .count();
              count.onsuccess = () => resolve(count.result);
            };
          }),
      ),
      0,
    );
    // Hash-only navigation can reopen the same dialog during its exit transition.
    await page.locator(".p-dialog-mask").waitFor({ state: "detached" });
    await page.goto(memberLink, { waitUntil: "domcontentloaded" });
    await page.getByRole("dialog", { name: "Connexion" }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Créer mon compte" }).count(),
      0,
    );
    await page.goto(signupFamilyUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("dialog", { name: "Inscription" }).waitFor();
    await field("Pseudo", "Luc");
    await field("Adresse e-mail", "luc@example.org");
    await field("Mot de passe", "Épices et cacao 7!");
    await click("Créer mon compte et rejoindre la famille");
    await page.getByRole("dialog", { name: "Connexion" }).waitFor();
    await confirmAddress();
    await field("Mot de passe", "Épices et cacao 7!");
    await click("Se connecter");
    await click("Famille Test");
    await page.getByText("Chef · admin@example.org", { exact: true }).waitFor();
    await click("Se déconnecter");
    await page.getByRole("button", { name: "Connexion" }).waitFor();
    await click("Connexion");
    await field("Adresse e-mail", "admin@example.org");
    await field("Mot de passe", "admin-test");
    await click("Se connecter");
    await click("Famille Test");
    await click("Retirer Luc · luc@example.org");
    await click("Retirer de la famille");
    await page
      .getByText("Luc · luc@example.org", { exact: true })
      .waitFor({ state: "hidden" });
    await click("Se déconnecter");
    await page.getByRole("button", { name: "Connexion" }).waitFor();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("article").first().waitFor();
    await releaseUpdate();
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update();
    });
    await click("Mettre à jour");
    await page.waitForLoadState("domcontentloaded");
    await page
      .getByText("Nouvelle version disponible")
      .waitFor({ state: "hidden" });
    await page.locator("article").first().waitFor();
    console.log("Parcours Chromium et PWA validés");
  } finally {
    await browser.close();
  }
} finally {
  await stop();
}
