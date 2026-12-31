import { expect, test } from '@playwright/test';

function parseDollars(text) {
  const match = text.match(/\$([\d,]+\.\d{2})/);
  if (!match) throw new Error(`Could not parse currency from: ${text}`);
  return Number(match[1].replace(/,/g, ''));
}

test.describe('SplitLedger Full-Stack Financial Lifecycle', () => {
  test('posts split retainer+card settlement, verifies idempotent replay, and restores balance on void', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Wait for live API + default client (Kestrel Commerce) retainer balance to load
    await expect(page.getByTestId('api-health-badge')).toContainText('SQL API Online');
    const retainerBadge = page.getByTestId('client-retainer-badge');
    await expect(retainerBadge).not.toContainText('$0.00');

    const startingRetainer = parseDollars(await retainerBadge.textContent());
    expect(startingRetainer).toBeGreaterThanOrEqual(500);

    // 2. Load the Split Preset ($500 Retainer + $620 Card = $1,120.00 exact match)
    await page.getByRole('button', { name: 'Split Preset' }).click();
    await expect(page.getByTestId('checkout-total-due')).toHaveText('$1,120.00');
    await expect(page.getByTestId('remaining-badge')).toContainText('Balanced ($0.00 remaining)');

    const postBtn = page.getByTestId('post-settlement-btn');
    await expect(postBtn).toBeEnabled();
    await postBtn.click();

    // 3. Assert Receipt Drawer opens with generated invoice number & settled total
    const receiptTotal = page.getByTestId('receipt-total');
    await expect(receiptTotal).toHaveText('$1,120.00');

    const drawerHeader = page.locator('.mantine-Drawer-header');
    const headerText = await drawerHeader.textContent();
    const invoiceMatch = headerText?.match(/INV-\d{4}-\d+/);
    expect(invoiceMatch).not.toBeNull();
    const invoiceNumber = invoiceMatch[0];

    await page.getByRole('button', { name: 'Done' }).click();

    // 4. Verify client retainer dropped by exactly $500.00
    const expectedAfterDraw = startingRetainer - 500;
    await expect(retainerBadge).toContainText(
      `$${expectedAfterDraw.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
    );

    // 5. Trigger duplicate submission with identical Idempotency-Key and assert replay banner
    await page.getByTestId('replay-last-btn').click();
    await expect(page.getByTestId('idempotent-replay-alert')).toBeVisible();
    await expect(page.getByTestId('receipt-total')).toHaveText('$1,120.00');
    await page.getByRole('button', { name: 'Done' }).click();

    // Balance must remain unchanged after replay (no double deduction)
    await expect(retainerBadge).toContainText(
      `$${expectedAfterDraw.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
    );

    // 6. Navigate to Retainers tab and verify DRAWDOWN ledger entry exists for this invoice
    await page.getByTestId('nav-retainers').click();
    await expect(page.getByRole('cell', { name: invoiceNumber }).first()).toBeVisible();
    await expect(page.getByText(`Settlement drawdown for ${invoiceNumber}`)).toBeVisible();

    // 7. Navigate to Ledger tab, confirm single row (no duplicate), and Void with audit reason
    await page.getByTestId('nav-ledger').click();
    const ledgerRow = page.getByTestId(`ledger-row-${invoiceNumber}`);
    await expect(ledgerRow).toHaveCount(1);
    await expect(ledgerRow).toContainText('POSTED');

    await page.getByTestId(`void-btn-${invoiceNumber}`).click();
    await page.getByTestId('void-reason-input').fill('E2E lifecycle verification reversal');
    await page.getByTestId('confirm-void-btn').click();

    // Receipt drawer opens showing VOIDED status
    await expect(page.locator('.mantine-Drawer-header')).toContainText('VOIDED');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(ledgerRow).toContainText('VOIDED');

    // 8. Navigate back to Retainers tab and confirm REVERSAL entry & full balance restoration
    await page.getByTestId('nav-retainers').click();
    await expect(page.getByText(`Void reversal for ${invoiceNumber}`)).toBeVisible();

    await page.getByTestId('nav-checkout').click();
    await expect(retainerBadge).toContainText(
      `$${startingRetainer.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
    );
  });

  test('enforces cent-exact validation on 3-way split and renders staff payout report', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('api-health-badge')).toContainText('SQL API Online');

    // Load 3-Way $100 split ($33.33 + $33.33 + $33.34)
    await page.getByRole('button', { name: '3-Way $100' }).click();
    await expect(page.getByTestId('checkout-total-due')).toHaveText('$100.00');
    await expect(page.getByTestId('remaining-badge')).toContainText('Balanced ($0.00 remaining)');
    await expect(page.getByTestId('post-settlement-btn')).toBeEnabled();

    // Introduce a 1-cent mismatch ($33.33 instead of $33.34 on tender #3) -> Post must lock
    const thirdTenderAmount = page.getByLabel('Tender amount 3');
    await thirdTenderAmount.fill('33.33');
    await expect(page.getByTestId('remaining-badge')).toContainText('Remaining: $0.01');
    await expect(page.getByTestId('post-settlement-btn')).toBeDisabled();

    // Navigate to Staff Payouts and verify SQL window-function rows render
    await page.getByTestId('nav-payouts').click();
    await expect(page.getByText('Amina Tariq')).toBeVisible();
    await expect(page.getByText('Hana Sato')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
  });
});