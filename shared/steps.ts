// Keep the existing text format so previously saved recipes remain readable.
export const splitSteps = (text: string) =>
  text
    .split(/\r?\n\s*\r?\n/)
    .map((step) => step.trim())
    .filter(Boolean);

export const joinSteps = (steps: string[]) =>
  steps
    .map((step) => step.trim().replace(/\n\s*\n/g, "\n"))
    .filter(Boolean)
    .join("\n\n");
