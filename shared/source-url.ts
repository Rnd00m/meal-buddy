export function normalizeSourceUrl(value: string) {
  const url = new URL(value);
  url.hash = "";
  if (
    /^(www\.)?jow\.fr$/i.test(url.hostname) &&
    url.pathname.startsWith("/recipes/")
  ) {
    url.hostname = "jow.fr";
    url.protocol = "https:";
    url.search = "";
  } else {
    const keys = Array.from(url.searchParams.keys());
    for (const key of keys) {
      if (
        /^(utm_.*|fbclid|gclid|access_token|token|password|signature|api_key|x-amz-.*)$/i.test(
          key,
        )
      )
        url.searchParams.delete(key);
    }
    url.searchParams.sort();
  }
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url.href;
}
