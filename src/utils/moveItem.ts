/** Move an element without mutating the source array. */
export function moveItem<T>(items: readonly T[], from: number, to: number) {
  const result = [...items];
  if (
    from === to ||
    from < 0 ||
    from >= items.length ||
    to < 0 ||
    to >= items.length
  )
    return result;
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}
