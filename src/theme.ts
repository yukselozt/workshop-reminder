/** Every text/background pair used in the app has a contrast of at least 4.5:1. */
export const colors = {
  background: '#F1F3F6',
  surface: '#FFFFFF',
  text: '#111827',
  textMuted: '#4B5563',
  border: '#CBD2DC',
  primary: '#0B5CAD',
  primarySoft: '#E3EEF9',
  onPrimary: '#FFFFFF',
  success: '#146C43',
  onSuccess: '#FFFFFF',
  danger: '#B42318',
  dangerSoft: '#FDECEA',
  warning: '#6B4200',
  warningSoft: '#FFF3D6',
  scrim: 'rgba(17, 24, 39, 0.55)',
  linkOnDark: '#9CCBFA',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const radius = { md: 12, lg: 16 } as const;

export const fontSize = { small: 15, body: 17, title: 20 } as const;

/** Larger than Apple's 44 pt minimum: the owner taps with work gloves or oily hands. */
export const touchTarget = { regular: 48, large: 56 } as const;
