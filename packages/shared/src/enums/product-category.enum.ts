export const PRODUCT_CATEGORIES = [
  'Adaptógenos',
  'Infusiones & Té',
  'Minerales',
  'Aceites & Extractos',
  'Despensa Viva',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
