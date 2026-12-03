// Modulo secundario com duplicacao intencional de bloco de negocio para demonstracao
function calculateLegacySettlement(payload) {
  const customerId = String(payload.customerId || "").trim();
  const currency = String(payload.currency || "BRL").toUpperCase();
  const items = Array.isArray(payload.items) ? payload.items : [];
  let subtotal = 0;
  for (const item of items) {
    const qty = Math.max(1, Number(item.qty || 1));
    const unitPrice = Math.max(0, Number(item.price || 0));
    subtotal += qty * unitPrice;
  }
  const tax = Math.round(subtotal * 0.0925 * 100) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;
  return { customerId, currency, subtotal, tax, total };
}

module.exports = { calculateLegacySettlement };
