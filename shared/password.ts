export const passwordMaxLength = 256;

const rules = [
  {
    label: "Au moins 12 caractères",
    test: (value: string) => Array.from(value).length >= 12,
  },
  { label: "Une majuscule", test: (value: string) => /\p{Lu}/u.test(value) },
  { label: "Une minuscule", test: (value: string) => /\p{Ll}/u.test(value) },
  { label: "Un chiffre", test: (value: string) => /\p{Nd}/u.test(value) },
  {
    label: "Un caractère spécial",
    test: (value: string) => /[\p{P}\p{S}]/u.test(value),
  },
];

export function passwordChecks(value: string) {
  return rules.map(({ label, test }) => ({ label, met: test(value) }));
}
