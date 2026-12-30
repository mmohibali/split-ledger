// backend/tests/SplitLedger.Tests/MoneyCalculatorTests.cs
using SplitLedger.Api.Models;
using SplitLedger.Api.Services;

namespace SplitLedger.Tests;

public sealed class MoneyCalculatorTests
{
    [Fact]
    public void CalculateTotals_RoundsHalfAwayFromZero_AndIncludesTipsAfterTax()
    {
        var lines = new List<SettlementLineRequest>
        {
            new(1, "SERVICE", "Brand Sprint", 1, 333.33m, 25.00m),
            new(2, "PRODUCT", "Asset Pack",   2,  50.00m,  0.00m)
        };

        // Subtotal = 433.33, Discount = 33.33 => Taxable = 400.00, Tax (8.25%) = 33.00, Tips = 25.00 => Total = 458.00
        var totals = MoneyCalculator.CalculateTotals(lines, discountAmount: 33.33m, taxRate: 0.0825m);

        Assert.Equal(433.33m, totals.Subtotal);
        Assert.Equal(33.00m, totals.TaxAmount);
        Assert.Equal(25.00m, totals.TipsTotal);
        Assert.Equal(458.00m, totals.TotalAmount);
    }

    [Fact]
    public void IsTenderExactMatch_RejectsOneCentDrift()
    {
        var tenders = new List<TenderSplitRequest>
        {
            new("CARD", null, 33.33m, null),
            new("BANK_TRANSFER", null, 33.33m, null),
            new("CREDIT_NOTE", null, 33.33m, null)
        };

        Assert.False(MoneyCalculator.IsTenderExactMatch(100.00m, tenders));
    }

    [Fact]
    public void CalculateTotals_ThrowsWhenDiscountExceedsSubtotal()
    {
        var lines = new List<SettlementLineRequest>
        {
            new(1, "SERVICE", "Audit", 1, 100.00m, 0m)
        };

        Assert.Throws<ArgumentOutOfRangeException>(() =>
            MoneyCalculator.CalculateTotals(lines, discountAmount: 100.01m, taxRate: 0.08m));
    }
}