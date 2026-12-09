import { pick, type L, type Lang } from "../i18n";

// Local businesses we recommend to guests, shown on the "Things to do" page with a link to their site.
// Only add a business once it has agreed to it (see outreach replies). The section stays hidden while
// this list is empty. Keep `note` to one short sentence in both languages, written by us, not copied
// from their website.
//
// Example:
//   { name: "Kayak La Herradura", url: "https://kayaklaherradura.com/", town: "La Herradura", category: "sea",
//     note: { en: "Guided kayak and snorkel trips along the cliffs.", es: "Rutas guiadas en kayak y snorkel junto a los acantilados." } },

type Category = "sea" | "outdoors" | "culture" | "food" | "events" | "getting-around";

interface Partner { name: string; url: string; town: string; category: Category; note: L }

export const partners: Partner[] = [];

const categories: { id: Category; label: L }[] = [
  { id: "sea", label: { en: "On the water", es: "En el mar" } },
  { id: "outdoors", label: { en: "Outdoors and adventure", es: "Naturaleza y aventura" } },
  { id: "culture", label: { en: "Granada and culture", es: "Granada y cultura" } },
  { id: "food", label: { en: "Food and wine", es: "Gastronomía y vino" } },
  { id: "events", label: { en: "Celebrations and events", es: "Celebraciones y eventos" } },
  { id: "getting-around", label: { en: "Getting around", es: "Transporte" } },
];

export const getPartnerGroups = (lang: Lang) =>
  pick(categories, lang)
    .map((c) => ({
      label: c.label,
      items: pick(partners.filter((p) => p.category === c.id), lang).sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.items.length > 0);
