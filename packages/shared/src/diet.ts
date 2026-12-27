export type DietType = 'veg' | 'nonveg' | 'eggetarian' | 'jain';
export type VegType = 'veg' | 'egg' | 'nonveg';

export function normalizeDiet(input?: string | null): DietType {
  if (!input) return 'nonveg';
  const cleaned = input.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (cleaned === 'veg' || cleaned === 'vegetarian' || cleaned === 'veggie') return 'veg';
  if (cleaned === 'jain') return 'jain';
  if (cleaned === 'eggetarian' || cleaned === 'egg' || cleaned === 'eggitarian' || cleaned === 'ovo') return 'eggetarian';
  if (cleaned === 'nonveg' || cleaned === 'nonvegetarian' || cleaned === 'all' || cleaned === 'any') return 'nonveg';
  return 'nonveg';
}

export function isValidDietInput(input: string): boolean {
  const cleaned = input.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return ['veg', 'vegetarian', 'jain', 'eggetarian', 'egg', 'eggitarian', 'nonveg', 'nonvegetarian'].includes(cleaned);
}

/**
 * Strict server-side dietary validation.
 * - veg: allows only veg
 * - eggetarian: allows veg and egg (rejects nonveg)
 * - jain: requires jainFriendly === true AND vegType === 'veg'
 * - nonveg: allows veg, egg, and nonveg
 */
export function isDishAllowedForDiet(
  dish: { vegType: VegType | string; jainFriendly: boolean },
  diet: DietType | string,
): { allowed: boolean; reason?: string } {
  const normalizedDiet = normalizeDiet(diet);
  const vegType = dish.vegType.toLowerCase();

  if (normalizedDiet === 'veg') {
    if (vegType !== 'veg') {
      return {
        allowed: false,
        reason: `Dietary violation: dish is "${vegType}" and your profile diet is "veg". Only vegetarian dishes are allowed.`,
      };
    }
    return { allowed: true };
  }

  if (normalizedDiet === 'eggetarian') {
    if (vegType === 'nonveg') {
      return {
        allowed: false,
        reason: `Dietary violation: dish is "nonveg" and your profile diet is "eggetarian". Only veg and egg dishes are allowed.`,
      };
    }
    return { allowed: true };
  }

  if (normalizedDiet === 'jain') {
    if (!dish.jainFriendly || vegType !== 'veg') {
      return {
        allowed: false,
        reason: `Dietary violation: dish is not Jain-friendly and your profile diet is "jain".`,
      };
    }
    return { allowed: true };
  }

  return { allowed: true };
}

export function dietLabel(diet: DietType | string): string {
  switch (normalizeDiet(diet)) {
    case 'veg':
      return 'Vegetarian';
    case 'jain':
      return 'Jain';
    case 'eggetarian':
      return 'Eggetarian';
    case 'nonveg':
    default:
      return 'Non-Veg';
  }
}
