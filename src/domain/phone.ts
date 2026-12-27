const TURKISH_NATIONAL_NUMBER = /^[2-58]\d{9}$/;

/** Returns the number as +905321234567, or null while it is not a complete phone number. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  let digits = trimmed.replace(/\D/g, '');
  let international = trimmed.startsWith('+');
  if (!international && digits.startsWith('00')) {
    international = true;
    digits = digits.slice(2);
  }

  if (international && !digits.startsWith('90')) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (international || (digits.length === 12 && digits.startsWith('90'))) {
    digits = digits.slice(2);
  }
  const national = digits.replace(/^0/, '');
  return TURKISH_NATIONAL_NUMBER.test(national) ? `+90${national}` : null;
}

/** +905321234567 becomes 0532 123 45 67. Foreign numbers are shown unchanged. */
export function formatPhone(phone: string): string {
  const match = /^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return match ? `0${match[1]} ${match[2]} ${match[3]} ${match[4]}` : phone;
}
