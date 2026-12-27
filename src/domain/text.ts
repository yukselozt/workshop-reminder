const FOLDED_LETTERS: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u',
};

/** Lower-cases and strips Turkish accents, so "ŞAHİN", "Şahin" and "sahin" all match. */
export function foldText(value: string): string {
  return value
    .replace(/[İI]/g, 'i')
    .toLowerCase()
    .replace(/[çğıöşüâîû]/g, (letter) => FOLDED_LETTERS[letter]);
}
