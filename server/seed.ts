import { ingredient } from "./import.ts";
const samples: [string, string, string, number, string, string][] = [
  [
    "Pâtes au pesto & tomates cerises",
    "1473093295043-cdd812d0e601",
    "Plat",
    20,
    "200 g de pâtes|100 g de tomates cerises|3 c. à soupe de pesto",
    "Cuire les pâtes dans l’eau salée. Les égoutter puis mélanger avec le pesto et les tomates coupées en deux.",
  ],
  [
    "Bowl fraîcheur aux légumes",
    "1512621776951-a57141f2eefd",
    "Entrée",
    15,
    "100 g de salade|1 avocat|1 carotte|100 g de tomates cerises|1 citron",
    "Laver et émincer les légumes. Répartir dans deux bols et arroser de jus de citron.",
  ],
  [
    "Pizza maison à la mozzarella",
    "1565299624946-b28f40a0ae38",
    "Plat",
    30,
    "1 pâte à pizza|125 g de mozzarella|100 g de sauce tomate|60 g de pepperoni",
    "Préchauffer le four à 230 °C. Garnir la pâte de sauce, de mozzarella et de pepperoni. Enfourner 12 à 15 minutes.",
  ],
  [
    "Saumon rôti aux légumes",
    "1467003909585-2f8a72700288",
    "Plat",
    35,
    "2 pavés de saumon|300 g de pommes de terre|1 citron",
    "Couper les pommes de terre en petits dés et enfourner à 200 °C pendant 15 minutes. Ajouter le poisson et le citron et poursuivre la cuisson jusqu’à ce que le poisson soit cuit à cœur.",
  ],
  [
    "Pancakes du dimanche",
    "1528207776546-365bb710ee93",
    "Petit-déjeuner",
    20,
    "120 g de farine|1 œuf|15 cl de lait|5 g de levure chimique",
    "Mélanger les ingrédients. Cuire de petites louches de pâte à la poêle des deux côtés.",
  ],
  [
    "Verrines aux fruits rouges",
    "1488477181946-6428a0291777",
    "Dessert",
    10,
    "250 g de yaourt|150 g de fruits rouges|30 g de granola",
    "Alterner yaourt, fruits lavés et granola dans deux verres. Servir frais.",
  ],
];
export const examples = samples.map(
  ([title, img, category, minutes, list, steps], index) => ({
    id: String(index),
    title,
    category,
    minutes,
    steps,
    servings: 2,
    ingredients: list.split("|").map(ingredient),
    image: "https://images.unsplash.com/photo-" + img + "?w=800",
    fans: [],
  }),
);
