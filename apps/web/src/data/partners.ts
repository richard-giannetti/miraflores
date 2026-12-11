import { pick, type L, type Lang } from "../i18n";

// Local businesses we recommend to guests, shown on the "Things to do" page with a link to their site.
// Only add a business once it has agreed to it (see outreach replies). The section stays hidden while
// this list is empty. Keep `note` to one short sentence in both languages, written by us, not copied
// from their website.
//
// Example:
//   { name: "Kayak La Herradura", url: "https://kayaklaherradura.com/", town: "La Herradura", category: "sea",
//     note: { en: "Guided kayak and snorkel trips along the cliffs.", es: "Rutas guiadas en kayak y snorkel junto a los acantilados." } },

type Category = "sea" | "outdoors" | "culture" | "food" | "events" | "getting-around" | "living";

interface Partner { name: string; url: string; town: string; category: Category; note: L }

export const partners: Partner[] = [
  { name: "AWA Watersports", url: "https://awa-watersports.com/granada/", town: "Playa Granada, Motril", category: "sea",
    note: { en: "Surf, paddleboard, kayak, wingfoil and snorkel on Playa Granada, with a beach restaurant.",
            es: "Surf, paddle surf, kayak, wingfoil y snorkel en Playa Granada, con restaurante a pie de playa." } },
  { name: "ExpatAndalucia", url: "https://expatandalucia.com/en/", town: "Andalusia", category: "living",
    note: { en: "Practical guides to moving to, living in and travelling around Andalusia, in English and German.",
            es: "Guías prácticas para mudarse, vivir y viajar por Andalucía, en inglés y alemán." } },
];

const categories: { id: Category; label: L }[] = [
  { id: "sea", label: { en: "On the water", es: "En el mar" } },
  { id: "outdoors", label: { en: "Outdoors and adventure", es: "Naturaleza y aventura" } },
  { id: "culture", label: { en: "Granada and culture", es: "Granada y cultura" } },
  { id: "food", label: { en: "Food and wine", es: "Gastronomía y vino" } },
  { id: "events", label: { en: "Celebrations and events", es: "Celebraciones y eventos" } },
  { id: "getting-around", label: { en: "Getting around", es: "Transporte" } },
  { id: "living", label: { en: "Living in Andalusia", es: "Vivir en Andalucía" } },
];

export const getPartnerGroups = (lang: Lang) =>
  pick(categories, lang)
    .map((c) => ({
      label: c.label,
      items: pick(partners.filter((p) => p.category === c.id), lang).sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.items.length > 0);
