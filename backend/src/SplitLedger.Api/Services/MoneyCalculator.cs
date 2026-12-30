using SplitLedger.Api.Models;

namespace SplitLedger.Api.Services;

public sealed record SettlementTotals(
    decimal Subtotal,
    decimal DiscountAmount,
    decimal TaxAmount,
    decimal TipsTotal,
    decimal TotalAmount);

public static class MoneyCalculator
{
    public static SettlementTotals CalculateTotals(
        IEnumerable<SettlementLineRequest> lines,
        decimal discountAmount,
        decimal taxRate)
    {
        var lineList = lines.ToList();
        if (lineList.Count == 0)
            throw new ArgumentException("At least one line item is required.", nameof(lines));

        if (taxRate < 0 || taxRate > 0.5m)
            throw new ArgumentOutOfRangeException(nameof(taxRate), "Tax rate must be between 0% and 50%.");

        decimal subtotal = 0m;
        decimal tipsTotal = 0m;

        foreach (var line in lineList)
        {
            if (line.Quantity <= 0)
                throw new ArgumentOutOfRangeException(nameof(lines), "Line quantity must be positive.");
            if (line.UnitPrice < 0 || line.TipAmount < 0)
                throw new ArgumentOutOfRangeException(nameof(lines), "Prices and tips cannot be negative.");

            subtotal += Math.Round(line.Quantity * line.UnitPrice, 2, MidpointRounding.AwayFromZero);
            tipsTotal += Math.Round(line.TipAmount, 2, MidpointRounding.AwayFromZero);
        }

        if (discountAmount < 0 || discountAmount > subtotal)
            throw new ArgumentOutOfRangeException(nameof(discountAmount), "Discount must be between 0 and subtotal.");

        var taxableBase = subtotal - discountAmount;
        var taxAmount = Math.Round(taxableBase * taxRate, 2, MidpointRounding.AwayFromZero);
        var total = taxableBase + taxAmount + tipsTotal;

        return new SettlementTotals(subtotal, discountAmount, taxAmount, tipsTotal, total);
    }

    public static bool IsTenderExactMatch(decimal expectedTotal, IEnumerable<TenderSplitRequest> tenders)
    {
        var tenderSum = tenders.Sum(t => Math.Round(t.Amount, 2, MidpointRounding.AwayFromZero));
        return tenderSum == Math.Round(expectedTotal, 2, MidpointRounding.AwayFromZero);
    }
}