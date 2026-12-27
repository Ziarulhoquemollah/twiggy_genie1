import { normalizeAllergenList, normalizeCity } from '@twiggy/shared';

export interface ParsedIntent {
  raw: string;
  isAmbiguous: boolean;
  clarifyingQuestion?: string;
  isConfirmation: boolean;
  isHighValueConfirmation: boolean;
  isCancellation: boolean;
  isTrackRequest: boolean;
  isViewCart: boolean;
  isUsualOrder: boolean;
  isQuantityUpdate: boolean;
  isSwapRequest: boolean;
  quantity?: number;
  city?: string;
  cuisine?: string;
  query?: string;
  restaurantId?: string;
  maxPrice?: number;
  maxEta?: number;
  spiceLevel?: number;
  maxSpiceLevel?: number;
  mentionedAllergens: string[];
  requestedItem?: string;
  wantsLessSpicy: boolean;
}

const CITY_PATTERNS: Array<[RegExp, string]> = [
  [/\b(bengaluru|bangalore|blr)\b/i, 'Bengaluru'],
  [/\b(mumbai|bombay)\b/i, 'Mumbai'],
  [/\b(new\s+delhi|delhi)\b/i, 'Delhi'],
  [/\b(hyderabad|hyd)\b/i, 'Hyderabad'],
  [/\b(chennai|madras)\b/i, 'Chennai'],
  [/\b(pune)\b/i, 'Pune'],
];

const CUISINE_PATTERNS: Array<[RegExp, string]> = [
  [/\b(biryani|pulao)\b/i, 'Biryani'],
  [/\b(south\s*indian|dosa|idli|uttapam|vada)\b/i, 'South Indian'],
  [/\b(chinese|noodle|fried\s*rice|manchurian|momos|hakka|chilli)\b/i, 'Chinese'],
  [/\b(north\s*indian|butter\s*chicken|naan|roti|dal\s*makhani|paneer)\b/i, 'North Indian'],
  [/\b(street\s*food|chaat|samosa|pani\s*puri|pav\s*bhaji|vada\s*pav)\b/i, 'Street Food'],
  [/\b(healthy|light|salad|bowl|low\s*cal|diet|khichdi)\b/i, 'Healthy'],
  [/\b(dessert|sweet|gulab\s*jamun|ice\s*cream|cake|halwa|kheer|rasmalai|brownie)\b/i, 'Desserts'],
  [/\b(seafood|fish|prawn|shrimp|crab)\b/i, 'Seafood'],
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1, ek: 1, a: 1,
  two: 2, do: 2, couple: 2,
  three: 3, teen: 3,
  four: 4, char: 4,
  five: 5, paanch: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, das: 10,
};

const ALLERGEN_KEYWORDS: Array<[RegExp, string]> = [
  [/\b(peanuts?|groundnuts?|mungfali)\b/i, 'peanut'],
  [/\b(tree\s*nuts?|almonds?|cashews?|walnuts?|nuts?)\b/i, 'tree_nut'],
  [/\b(dairy|milk|lactose|cheese|cream)\b/i, 'dairy'],
  [/\b(gluten|wheat)\b/i, 'gluten'],
  [/\b(soy|soya|soybean)\b/i, 'soy'],
  [/\b(eggs?|anda)\b/i, 'egg'],
  [/\b(shellfish|prawns?|shrimp|crab|lobster)\b/i, 'shellfish'],
];

const DISH_KEYWORDS = [
  'prawn curry', 'prawn', 'egg fried rice', 'fried rice', 'chicken biryani', 'paneer biryani',
  'biryani', 'masala dosa', 'dosa', 'idli', 'paneer', 'noodles', 'manchurian', 'samosa',
  'chaat', 'gulab jamun', 'dessert', 'salad', 'dal', 'butter chicken', 'curry', 'kheer',
  'rasmalai', 'halwa', 'khichdi', 'pulao', 'naan', 'roti',
];

export function parseUserIntent(text: string, defaultCity: string, hasCartItems: boolean): ParsedIntent {
  const raw = text.trim();
  const lower = raw.toLowerCase();

  // Explicit order confirmation check (never triggered by "find", "add", "suggest", "show")
  const hasOrderAction = /\b(place|confirm|proceed|complete|finalize|book)\b/i.test(lower);
  const isYes = /^(yes|yeah|yep|yup|sure|ok|okay|confirm|haan|ha|ji|go ahead|place it|order it)\b/i.test(lower);
  const isBrowseOnly = /\b(find|search|show|suggest|recommend|browse|menu|what|list|looking for)\b/i.test(lower);
  const isHighValueConfirmation =
    /\b(yes.*(2000|2,000|high[- ]value|confirm|above|total)|i confirm.*(2000|2,000|order|high)|confirm_high_value|yes,?\s*place\s*the\s*order\s*anyway|yes,?\s*go\s*ahead)\b/i.test(
      lower,
    );
  const isConfirmation =
    !isBrowseOnly &&
    (isHighValueConfirmation ||
      (isYes && /\b(order|place|confirm|yes|go ahead|kar do|kardo)\b/i.test(lower)) ||
      (hasOrderAction && /\b(order|it|now|cart)\b/i.test(lower) && !/\b\d+\s+(paneer|chicken|biryani|dosa)/i.test(lower)));

  const isCancellation = /\b(cancel|stop)\b.*\b(order)\b|\bcancel\s+it\b/i.test(lower);
  const isTrackRequest = /\b(track|where is|status of)\b.*\b(order)\b|\border\s+status\b/i.test(lower);
  const isViewCart = /\b(view|show|check|open|what'?s in)\b.*\bcart\b/i.test(lower);
  const isUsualOrder = /\b(my usual|usual order|mera usual|same as last|reorder)\b/i.test(lower);
  const isSwapRequest = /\b(swap|replace|change)\b/i.test(lower);
  const wantsLessSpicy = /\b(less spicy|mild|not spicy|low spice|kam mirchi|kam tikha|light spice)\b/i.test(lower);

  // Extract quantity
  let quantity: number | undefined;
  const qtyForMatch = lower.match(/\bfor\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/);
  const qtyMakeMatch = lower.match(/\b(?:make it|do it|qty|quantity)\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/);
  const qtyLeadingMatch = lower.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|do|teen|ek)\s+(?:plates?\s+of\s+|bowls?\s+of\s+)?(?:paneer|chicken|egg|veg|jain|prawn|biryani|dosa|idli|fried|noodle|rice|curry|samosa|chaat|dessert)/);

  const rawQty = qtyMakeMatch?.[1] ?? qtyLeadingMatch?.[1] ?? qtyForMatch?.[1];
  if (rawQty) {
    quantity = Number(rawQty) || NUMBER_WORDS[rawQty];
  }
  const isQuantityUpdate = Boolean(qtyMakeMatch) && !raw.match(/\b(biryani|dosa|paneer|chicken|curry|rice)\b/i);

  // Extract city
  let city: string | undefined;
  for (const [pattern, name] of CITY_PATTERNS) {
    if (pattern.test(raw)) {
      city = normalizeCity(name);
      break;
    }
  }
  if (!city) city = normalizeCity(defaultCity);

  // Extract cuisine
  let cuisine: string | undefined;
  for (const [pattern, name] of CUISINE_PATTERNS) {
    if (pattern.test(raw)) {
      cuisine = name;
      break;
    }
  }

  // Extract restaurant ID (e.g. R001) or restaurant name mention ("from Spice House 7")
  const restIdMatch = raw.match(/\b(R\d{3})\b/i);
  const restaurantId = restIdMatch ? restIdMatch[1].toUpperCase() : undefined;
  const fromRestMatch = raw.match(/\bfrom\s+([A-Za-z][A-Za-z0-9\s]{2,28}?)(?:[,.;]|$|\s+(?:whatever|please|and|under))/i);

  // Extract budget / max price
  let maxPrice: number | undefined;
  const priceMatch = raw.match(/\b(?:under|below|within|max|less than|budget(?: of)?|upto|up to)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\b/i);
  if (priceMatch) {
    maxPrice = Number(priceMatch[1]);
  }

  // Extract ETA
  let maxEta: number | undefined;
  const etaMatch = raw.match(/\b(?:in|within|under|arrives? in)\s*(\d{1,3})\s*(?:min|mins|minutes)\b/i);
  if (etaMatch) {
    maxEta = Number(etaMatch[1]);
  } else if (/\b(fast|quick|jaldi|asap|urgent)\b/i.test(lower)) {
    maxEta = 30;
  }

  // Extract spice level
  let spiceLevel: number | undefined;
  let maxSpiceLevel: number | undefined;
  if (wantsLessSpicy) {
    maxSpiceLevel = 2;
  } else if (/\b(extra spicy|very spicy|bahut tikha|super spicy|fiery)\b/i.test(lower)) {
    spiceLevel = 4;
  } else if (/\b(spicy|tikha|teekha|hot|masaledar)\b/i.test(lower)) {
    spiceLevel = 3;
  } else if (/\b(light|mild|sweet)\b/i.test(lower)) {
    maxSpiceLevel = 2;
  }

  // Extract mentioned allergens
  const mentionedAllergens: string[] = [];
  for (const [pattern, name] of ALLERGEN_KEYWORDS) {
    if (pattern.test(raw)) {
      mentionedAllergens.push(name);
    }
  }

  // Extract requested dish keyword
  let requestedItem = DISH_KEYWORDS.find((kw) => lower.includes(kw));
  if (requestedItem === 'paneer biryani') {
    requestedItem = 'biryani';
  }

  let query = fromRestMatch?.[1]?.trim() ?? requestedItem;
  if (query && ['dessert', 'salad'].includes(query)) {
    query = undefined;
  }

  // Ambiguity detection
  let isAmbiguous = false;
  let clarifyingQuestion: string | undefined;

  if (isQuantityUpdate && !hasCartItems) {
    isAmbiguous = true;
    clarifyingQuestion = 'Your cart is currently empty — which dish would you like me to add two of?';
  } else if (
    !isConfirmation &&
    !isCancellation &&
    !isTrackRequest &&
    !isViewCart &&
    !isUsualOrder &&
    !isSwapRequest &&
    !isQuantityUpdate &&
    !cuisine &&
    !requestedItem &&
    !restaurantId &&
    !fromRestMatch &&
    !maxPrice &&
    !spiceLevel &&
    !maxSpiceLevel &&
    (/\b(something nice|anything|surprise me|what should i eat|idk|food|hungry|kuch acha|kuch bhi)\b/i.test(lower) ||
      raw.split(/\s+/).length <= 3)
  ) {
    isAmbiguous = true;
    clarifyingQuestion = `I'd love to help! What cuisine, spice level, and budget are you in the mood for in ${city ?? defaultCity}? (e.g., spicy South Indian under ₹300, or a light Jain lunch)`;
  }

  return {
    raw,
    isAmbiguous,
    clarifyingQuestion,
    isConfirmation,
    isHighValueConfirmation,
    isCancellation,
    isTrackRequest,
    isViewCart,
    isUsualOrder,
    isQuantityUpdate,
    isSwapRequest,
    quantity,
    city,
    cuisine,
    query,
    restaurantId,
    maxPrice,
    maxEta,
    spiceLevel,
    maxSpiceLevel,
    mentionedAllergens: normalizeAllergenList(mentionedAllergens),
    requestedItem,
    wantsLessSpicy,
  };
}
