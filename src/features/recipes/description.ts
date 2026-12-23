import DOMPurify from "dompurify";

// Only admit the semantic elements produced by the toolbar actions.
export function cleanDescription(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p",
      "br",
      "h1",
      "h2",
      "strong",
      "em",
      "u",
      "ul",
      "ol",
      "li",
    ],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  }).replaceAll("&nbsp;", " ");
}
