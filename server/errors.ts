export class Fault extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function ensure(
  value: unknown,
  message = "Ressource inaccessible.",
  status = 403,
): asserts value {
  if (!value) throw new Fault(status, message);
}
export function required<T>(rows: T[]): T {
  ensure(rows.length === 1, "Ressource absente ou ambiguë.", 404);
  return rows[0];
}
