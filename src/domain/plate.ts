import { foldText } from './text';

/** Upper case without spaces or punctuation: "34 abc 123" becomes "34ABC123". */
export function normalizePlate(input: string): string {
  return foldText(input)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** Loose on purpose: foreign and special plates must be accepted too. */
export function isValidPlate(normalized: string): boolean {
  return normalized.length >= 4 && normalized.length <= 12 && /\d/.test(normalized);
}

/** 34ABC123 becomes 34 ABC 123. Anything that is not a Turkish plate is shown unchanged. */
export function formatPlate(normalized: string): string {
  const match = /^(\d{2})([A-Z]{1,3})(\d{2,5})$/.exec(normalized);
  return match ? `${match[1]} ${match[2]} ${match[3]}` : normalized;
}
