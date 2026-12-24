// This page must still run when the main Vue bundle cannot be evaluated.
async function repair() {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration?.active) return;

  // A new release may already be waiting for the broken app to accept it.
  await registration.update();
  const worker = registration.installing ?? registration.waiting;
  if (worker) {
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (worker.state === "installed")
          worker.postMessage({ type: "SKIP_WAITING" });
        if (worker.state === "activated" || worker.state === "redundant") {
          worker.removeEventListener("statechange", check);
          if (worker.state === "activated") resolve();
          else reject(new Error("Update failed"));
        }
      };
      worker.addEventListener("statechange", check);
      check();
    });
    return;
  }

  // Bypass Workbox with a query string. Only replace hashed app files
  // after downloading the complete set. Never touch IndexedDB or Auth.
  const cacheName = (await caches.keys()).find(
    (name) =>
      name.startsWith("workbox-precache-") && name.endsWith(registration.scope),
  );
  if (!cacheName) return;
  const cache = await caches.open(cacheName);
  const keys = (await cache.keys()).filter((key) => {
    const url = new URL(key.url);
    return (
      url.origin === location.origin &&
      /^\/assets\/.+\.(js|css)$/.test(url.pathname)
    );
  });
  const files = await Promise.all(
    keys.map(async (key) => {
      const url = new URL(key.url);
      url.searchParams.set("repair", "1");
      const response = await fetch(url, { cache: "no-store" });
      const type = response.headers.get("content-type") ?? "";
      if (
        !response.ok ||
        !(url.pathname.endsWith(".js") ? /javascript/ : /text\/css/).test(type)
      )
        throw new Error("Missing file");
      return response;
    }),
  );
  await Promise.all(files.map((file, i) => cache.put(keys[i], file)));
}

repair()
  .then(() => location.replace("/"))
  .catch(() => {
    document.querySelector('[role="status"]')!.textContent =
      "Réparation impossible. Vérifiez votre connexion puis actualisez cette page.";
  });
