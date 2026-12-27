export const HIGH_VALUE_CONFIRMATION_THRESHOLD = 2000;
export const FREE_DELIVERY_THRESHOLD = 499;
export const MIN_ORDER_CONFIRMATION_TTL_SECONDS = 60;

/**
 * Documented delivery fee rule:
 * - Empty cart: ₹0
 * - Subtotal >= ₹499: ₹0 (Free delivery)
 * - Otherwise: ₹29 base + ₹5 per km (rounded), capped at ₹79
 */
export function calculateDeliveryFee(subtotal: number, distanceKm: number): number {
  if (subtotal <= 0) return 0;
  if (subtotal >= FREE_DELIVERY_THRESHOLD) return 0;
  const variable = Math.round(Math.max(0, distanceKm) * 5);
  return Math.min(79, 29 + variable);
}

export function calculateCartTotals(
  items: Array<{ unitPrice: number; quantity: number }>,
  distanceKm: number,
  userBudget?: number | null,
): {
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  itemCount: number;
  exceedsBudget: boolean;
  requiresHighValueConfirmation: boolean;
  freeDeliveryShortfall: number;
} {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const deliveryFee = calculateDeliveryFee(subtotal, distanceKm);
  const totalAmount = subtotal + deliveryFee;
  const exceedsBudget = typeof userBudget === 'number' && userBudget > 0 ? totalAmount > userBudget : false;
  const requiresHighValueConfirmation = totalAmount > HIGH_VALUE_CONFIRMATION_THRESHOLD;
  const freeDeliveryShortfall = subtotal > 0 && subtotal < FREE_DELIVERY_THRESHOLD ? FREE_DELIVERY_THRESHOLD - subtotal : 0;

  return {
    subtotal,
    deliveryFee,
    totalAmount,
    itemCount,
    exceedsBudget,
    requiresHighValueConfirmation,
    freeDeliveryShortfall,
  };
}
