export function toCents(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromCents(cents) {
  return Number((cents / 100).toFixed(2));
}

export function formatCurrency(amount) {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function calculateInvoiceTotals(lines, discountAmount = 0, taxRate = 0.08) {
  let subtotalCents = 0;
  let tipsCents = 0;

  for (const line of lines) {
    const qty = Math.max(0, parseInt(line.quantity, 10) || 0);
    const unitCents = Math.max(0, toCents(line.unitPrice));
    const tipCents = Math.max(0, toCents(line.tipAmount));

    subtotalCents += qty * unitCents;
    tipsCents += tipCents;
  }

  const rawDiscountCents = Math.max(0, toCents(discountAmount));
  const discountCents = Math.min(rawDiscountCents, subtotalCents);
  const taxableCents = subtotalCents - discountCents;
  const safeRate = Math.max(0, Math.min(0.5, Number(taxRate) || 0));
  const taxCents = Math.round(taxableCents * safeRate);
  const totalCents = taxableCents + taxCents + tipsCents;

  return {
    subtotalCents,
    discountCents,
    taxCents,
    tipsCents,
    totalCents,
    subtotal: fromCents(subtotalCents),
    discountAmount: fromCents(discountCents),
    taxAmount: fromCents(taxCents),
    tipsTotal: fromCents(tipsCents),
    totalAmount: fromCents(totalCents),
  };
}

export function calculateTenderBalance(totalCents, tenders) {
  const allocatedCents = tenders.reduce((sum, t) => sum + Math.max(0, toCents(t.amount)), 0);
  const remainingCents = totalCents - allocatedCents;

  return {
    allocatedCents,
    remainingCents,
    allocated: fromCents(allocatedCents),
    remaining: fromCents(remainingCents),
    isExactMatch: totalCents > 0 && remainingCents === 0,
    isOverAllocated: remainingCents < 0,
  };
}

export function findRetainerOverdrafts(tenders, retainerPacks) {
  const drawnByPack = new Map();

  for (const t of tenders) {
    if (t.method !== 'RETAINER' || !t.retainerId) continue;
    const id = Number(t.retainerId);
    const current = drawnByPack.get(id) || 0;
    drawnByPack.set(id, current + Math.max(0, toCents(t.amount)));
  }

  const violations = [];
  for (const [retainerId, drawnCents] of drawnByPack.entries()) {
    const pack = retainerPacks.find((p) => Number(p.retainerId) === retainerId);
    if (!pack) {
      violations.push(`Retainer #${retainerId} is unavailable for this client.`);
      continue;
    }
    const availableCents = toCents(pack.remainingAmount);
    if (drawnCents > availableCents) {
      violations.push(
        `${pack.packName} exceeds remaining balance (${formatCurrency(fromCents(drawnCents))} requested vs ${formatCurrency(pack.remainingAmount)} available).`
      );
    }
  }

  return violations;
}

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}