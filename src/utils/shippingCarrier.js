// The persisted bluexpress identifier is retained for existing orders and RPC validation.
export const BLUE_EXPRESS_NAME = "Blue Express";

export function formatShippingCarrier(value) {
  if (typeof value === "string" && /^(?:bluexpress|blue\s*express)$/i.test(value.trim())) {
    return BLUE_EXPRESS_NAME;
  }
  return value;
}

// SQL validation uses the historical identifier; present only the official brand.
export function formatShippingMessage(value) {
  return typeof value === "string"
    ? value.replace(/\bbluexpress\b/gi, BLUE_EXPRESS_NAME)
    : value;
}
