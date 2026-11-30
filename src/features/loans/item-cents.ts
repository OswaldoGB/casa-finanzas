// Centavos de una porción de ítem: igual que la base (round(cantidad × centavos)).
// La cantidad admite hasta 3 decimales; se pasa a milésimas enteras para evitar
// errores de coma flotante (0.1 + 0.2…).
export const QUANTITY_STEP = 0.001;

export function itemCents(quantity: number, unitCents: number) {
  return Math.round((Math.round(quantity * 1000) * unitCents) / 1000);
}

/** Cantidad redondeada a milésimas (para restas como 1 − 0.3 − 0.3 − 0.3). */
export function roundQuantity(quantity: number) {
  return Math.round(quantity * 1000) / 1000;
}

export function isValidQuantity(quantity: number) {
  return quantity > 0 && Math.abs(quantity * 1000 - Math.round(quantity * 1000)) < 1e-6;
}
