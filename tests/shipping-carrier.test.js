import test from "node:test";
import assert from "node:assert/strict";
import { formatShippingCarrier, formatShippingMessage } from "../src/utils/shippingCarrier.js";

test("historical and current Blue Express values use the official name", () => {
  for (const carrier of ["bluexpress", "BLUEXPRESS", "Bluexpress", "Blue Express", "BLUE EXPRESS", "blueexpress", " blue express "]) {
    assert.equal(formatShippingCarrier(carrier), "Blue Express");
  }
});

test("other carrier values and empty states remain unchanged", () => {
  for (const carrier of ["PAKET", "starken", "STARKEN", "-", "", null, undefined]) {
    assert.equal(formatShippingCarrier(carrier), carrier);
  }
});

test("legacy validation errors show the official name", () => {
  assert.equal(formatShippingMessage("Seleccione STARKEN o BLUEXPRESS."), "Seleccione STARKEN o Blue Express.");
  assert.equal(formatShippingMessage("Stock insuficiente"), "Stock insuficiente");
  assert.equal(formatShippingMessage(undefined), undefined);
});
