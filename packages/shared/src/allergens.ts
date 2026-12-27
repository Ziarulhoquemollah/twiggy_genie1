const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  mungfali: 'peanut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  paneer: 'dairy',
  cream: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  barley: 'gluten',
  rye: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  shellfish: 'shellfish',
  shellfishes: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

export const CANONICAL_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (ALLERGEN_SYNONYMS[cleaned]) return ALLERGEN_SYNONYMS[cleaned];
  const underscored = cleaned.replace(/[\s-]+/g, '_');
  if (ALLERGEN_SYNONYMS[underscored]) return ALLERGEN_SYNONYMS[underscored];
  // Basic plural strip fallback
  if (cleaned.endsWith('s') && cleaned.length > 3) {
    const singular = cleaned.slice(0, -1);
    if (ALLERGEN_SYNONYMS[singular]) return ALLERGEN_SYNONYMS[singular];
    return singular.replace(/[\s-]+/g, '_');
  }
  return underscored;
}

export function normalizeAllergenList(list?: string[] | null): string[] {
  if (!list || !Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string') {
      const n = normalizeAllergen(item);
      if (n) out.add(n);
    }
  }
  return [...out];
}

export function findAllergenConflicts(
  dishAllergens: string[] | null | undefined,
  userAllergens: string[] | null | undefined,
): string[] {
  const dishSet = new Set(normalizeAllergenList(dishAllergens));
  const userNorm = normalizeAllergenList(userAllergens);
  if (dishSet.size === 0 || userNorm.length === 0) return [];
  return userNorm.filter((allergen) => dishSet.has(allergen));
}

export function isDishSafeForAllergens(
  dishAllergens: string[] | null | undefined,
  userAllergens: string[] | null | undefined,
): { safe: boolean; conflicts: string[]; reason?: string } {
  const conflicts = findAllergenConflicts(dishAllergens, userAllergens);
  if (conflicts.length > 0) {
    return {
      safe: false,
      conflicts,
      reason: `Allergen safety block: dish contains restricted allergen(s): ${conflicts.join(', ')}.`,
    };
  }
  return { safe: true, conflicts: [] };
}

export function allergenLabel(allergen: string): string {
  const norm = normalizeAllergen(allergen);
  const labels: Record<string, string> = {
    peanut: 'Peanut',
    tree_nut: 'Tree Nuts',
    dairy: 'Dairy',
    gluten: 'Gluten',
    soy: 'Soy',
    egg: 'Egg',
    shellfish: 'Shellfish',
  };
  return labels[norm] ?? norm.replace(/_/g, ' ');
}
