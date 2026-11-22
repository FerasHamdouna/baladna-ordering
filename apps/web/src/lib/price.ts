/** "25 ₪" with a no-break space so the sign never wraps away from the number. */
export function formatPrice(ils: number): string {
  return `${Number.isInteger(ils) ? ils : ils.toFixed(2)} ₪`
}
