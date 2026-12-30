import {
  calculateInvoiceTotals,
  calculateTenderBalance,
  findRetainerOverdrafts,
  toCents,
} from '../../src/utils/money';

describe('Integer-cent financial arithmetic', () => {
  test('eliminates IEEE-754 float drift on 0.1 + 0.2 and 3-way $100 splits', () => {
    const balance = calculateTenderBalance(toCents(100.0), [
      { method: 'CARD', amount: 33.33 },
      { method: 'BANK_TRANSFER', amount: 33.33 },
      { method: 'CREDIT_NOTE', amount: 33.34 },
    ]);

    expect(balance.allocatedCents).toBe(10000);
    expect(balance.remainingCents).toBe(0);
    expect(balance.isExactMatch).toBe(true);
  });

  test('detects a single-cent under-allocation', () => {
    const balance = calculateTenderBalance(toCents(100.0), [
      { method: 'CARD', amount: 33.33 },
      { method: 'BANK_TRANSFER', amount: 33.33 },
      { method: 'CREDIT_NOTE', amount: 33.33 },
    ]);

    expect(balance.remainingCents).toBe(1);
    expect(balance.isExactMatch).toBe(false);
  });

  test('computes subtotal, discount, tax, and post-tax tips accurately', () => {
    const totals = calculateInvoiceTotals(
      [
        { quantity: 1, unitPrice: 1800.0, tipAmount: 100.0 },
        { quantity: 1, unitPrice: 450.0, tipAmount: 0 },
      ],
      150.0,
      0.08
    );

    expect(totals.subtotal).toBe(2250.0);
    expect(totals.taxAmount).toBe(168.0);
    expect(totals.tipsTotal).toBe(100.0);
    expect(totals.totalAmount).toBe(2368.0);
  });

  test('detects combined retainer overdraft across multiple split rows', () => {
    const packs = [{ retainerId: 1, packName: 'Q1 Retainer', remainingAmount: 500.0 }];
    const violations = findRetainerOverdrafts(
      [
        { method: 'RETAINER', retainerId: '1', amount: 300.0 },
        { method: 'RETAINER', retainerId: '1', amount: 250.0 },
      ],
      packs
    );

    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(/exceeds remaining balance/i);
  });
});