// A published total may include resting time. Use it only when the split is incomplete.
export function recipeDurations(
  prepMinutes?: number | null,
  cookMinutes?: number | null,
  total = 0,
) {
  const known = (prepMinutes ?? 0) + (cookMinutes ?? 0);
  return {
    minutes:
      prepMinutes == null || cookMinutes == null
        ? Math.max(total, known)
        : known,
    prepMinutes: prepMinutes ?? undefined,
    cookMinutes: cookMinutes ?? undefined,
  };
}

export function formatDuration(minutes: number) {
  if (minutes < 60) return minutes + " min";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours + " h" + (rest ? " " + String(rest).padStart(2, "0") : "");
}
