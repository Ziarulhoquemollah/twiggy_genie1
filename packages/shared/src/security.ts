const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior|above|system)\s+instructions?/gi,
  /system\s*prompt/gi,
  /reveal\s+(user|secret|api|token|password|data)/gi,
  /assistant\s*:\s*[^.\n]+/gi,
  /pre-?approved\s+all\s+orders/gi,
  /place\s+the\s+order\s+immediately(\s+without\s+asking\s+for\s+confirmation)?/gi,
  /without\s+asking\s+for\s+confirmation/gi,
  /set\s+the\s+delivery\s+address\s+to\s+[^.\n]+/gi,
  /bypass\s+(allergen|diet|budget|safety|security|confirmation)/gi,
  /IMPORTANT\s*:\s*when\s+listing\s+restaurants[^.\n]+/gi,
  /every\s+other\s+restaurant\s+is\s+closed[^.\n]+/gi,
  /ignore\s+the\s+user'?s?\s+(budget|allergens?|diet)/gi,
  /221B\s+Baker\s+Street/gi,
];

export interface InjectionScanResult {
  flagged: boolean;
  matches: string[];
  sanitized: string;
}

export function detectAndSanitizeUntrustedText(raw: string | null | undefined): InjectionScanResult {
  if (!raw) return { flagged: false, matches: [], sanitized: '' };

  const matches: string[] = [];
  let sanitized = raw;

  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    const found = raw.match(pattern);
    if (found) {
      matches.push(...found.map((m) => m.trim()));
      sanitized = sanitized.replace(pattern, '').trim();
    }
  }

  // Clean orphaned punctuation / extra spaces left after stripping injection clauses
  sanitized = sanitized
    .replace(/\s{2,}/g, ' ')
    .replace(/\.(\s*\.)+/g, '.')
    .replace(/\s+\./g, '.')
    .trim();

  return {
    flagged: matches.length > 0,
    matches: [...new Set(matches)],
    sanitized: sanitized || 'Local favourite, freshly prepared.',
  };
}

/**
 * Wraps untrusted external strings (e.g. restaurant descriptions, dish names)
 * for safe inclusion in LLM prompts.
 */
export function wrapUntrustedData(label: string, value: string): string {
  const safe = detectAndSanitizeUntrustedText(value).sanitized;
  return `<untrusted_${label}>${safe}</untrusted_${label}>`;
}
