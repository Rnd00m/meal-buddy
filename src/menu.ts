export function menuTitle(date = new Date()) {
  // Le jeudi détermine l’année ISO de la semaine. UTC évite les décalages d'heure.
  const thursday = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = 1 + Math.floor((thursday.getTime() - yearStart) / 604800000);
  return `Menus de la semaine ${week}`;
}
