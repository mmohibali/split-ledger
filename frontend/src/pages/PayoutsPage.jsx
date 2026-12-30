import { useEffect, useState } from 'react';
import { Box, Button, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconDownload, IconRefresh } from '@tabler/icons-react';
import { api } from '../api/client';
import { formatCurrency } from '../utils/money';

function isoDateOffset(daysDelta) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysDelta);
  return d.toISOString().slice(0, 10);
}

export default function PayoutsPage({ refreshToken }) {
  const [fromDate, setFromDate] = useState(() => isoDateOffset(-30));
  const [toDate, setToDate] = useState(() => isoDateOffset(1));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadReport = async () => {
    setLoading(true);
    try {
      const fromUtc = `${fromDate}T00:00:00.000Z`;
      const nextDay = new Date(`${toDate}T00:00:00.000Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      const toUtc = nextDay.toISOString();
      const data = await api.getPayoutReport(fromUtc, toUtc);
      setRows(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [refreshToken]);

  const totalRevenue = rows.reduce((s, r) => s + Number(r.netTotalRevenue), 0);
  const totalPayout = rows.reduce((s, r) => s + Number(r.totalPayout), 0);
  const totalTips = rows.reduce((s, r) => s + Number(r.tipsTotal), 0);

  const handleExportCsv = () => {
    const headers = [
      'Staff',
      'Role',
      'ServiceRevenue',
      'ProductRevenue',
      'BaseCommission',
      'TierBonus',
      'Tips',
      'TotalPayout',
      'RevenueSharePct',
    ];
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          `"${r.fullName}"`,
          `"${r.role}"`,
          r.serviceRevenue,
          r.productRevenue,
          r.baseCommission,
          r.tierBonus,
          r.tipsTotal,
          r.totalPayout,
          r.studioRevenueSharePct,
        ].join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `splitledger-payouts-${fromDate}-to-${toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Stack gap={22}>
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <div>
          <Title order={2} fz={24} style={{ letterSpacing: '-0.03em' }}>
            Staff Payouts
          </Title>
          <Text size="sm" c="dimmed" mt={2}>
            Tiered service and product commissions on net posted revenue.
          </Text>
        </div>

        <Group align="flex-end" gap={8}>
          <TextInput
            size="xs"
            label="From (UTC)"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.currentTarget.value)}
          />
          <TextInput
            size="xs"
            label="To (UTC)"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.currentTarget.value)}
          />
          <Button
            size="xs"
            variant="default"
            leftSection={<IconRefresh size={13} />}
            onClick={loadReport}
            loading={loading}
          >
            Run
          </Button>
          <Button
            size="xs"
            className="sl-primary-btn"
            leftSection={<IconDownload size={13} />}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
        </Group>
      </Group>

      <div className="sl-metric-strip">
        <div className="sl-metric-cell">
          <Text className="sl-label">Net Studio Revenue</Text>
          <Text fz={26} fw={700} mt={4} className="sl-mono">
            {formatCurrency(totalRevenue)}
          </Text>
        </div>
        <div className="sl-metric-cell">
          <Text className="sl-label">Total Staff Payouts</Text>
          <Text fz={26} fw={700} mt={4} className="sl-mono" style={{ color: 'var(--sl-positive)' }}>
            {formatCurrency(totalPayout)}
          </Text>
        </div>
        <div className="sl-metric-cell">
          <Text className="sl-label">Gratuities</Text>
          <Text fz={26} fw={700} mt={4} className="sl-mono">
            {formatCurrency(totalTips)}
          </Text>
        </div>
      </div>

      <Box className="sl-sheet" style={{ overflowX: 'auto' }}>
        <table className="sl-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Staff Member</th>
              <th style={{ textAlign: 'right' }}>Service Rev</th>
              <th style={{ textAlign: 'right' }}>Product Rev</th>
              <th style={{ textAlign: 'right' }}>Base Comm</th>
              <th style={{ textAlign: 'right' }}>Tier Bonus</th>
              <th style={{ textAlign: 'right' }}>Tips</th>
              <th style={{ textAlign: 'right' }}>Total Payout</th>
              <th style={{ textAlign: 'left', width: 150 }}>Rev Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.staffId}>
                <td>
                  <Text fw={600} fz={13.5}>
                    {row.fullName}
                  </Text>
                  <Text fz={12} c="dimmed">
                    {row.role}
                  </Text>
                </td>
                <td className="sl-mono" style={{ textAlign: 'right' }}>
                  {formatCurrency(row.serviceRevenue)}
                </td>
                <td className="sl-mono" style={{ textAlign: 'right' }}>
                  {formatCurrency(row.productRevenue)}
                </td>
                <td className="sl-mono" style={{ textAlign: 'right' }}>
                  {formatCurrency(row.baseCommission)}
                </td>
                <td
                  className="sl-mono"
                  style={{
                    textAlign: 'right',
                    color: Number(row.tierBonus) > 0 ? 'var(--sl-positive)' : 'var(--sl-ink-faint)',
                    fontWeight: Number(row.tierBonus) > 0 ? 600 : 400,
                  }}
                >
                  {Number(row.tierBonus) > 0
                    ? `+${formatCurrency(row.tierBonus)}`
                    : formatCurrency(0)}
                </td>
                <td className="sl-mono" style={{ textAlign: 'right' }}>
                  {formatCurrency(row.tipsTotal)}
                </td>
                <td
                  className="sl-mono"
                  style={{ textAlign: 'right', fontWeight: 700, color: 'var(--sl-positive)' }}
                >
                  {formatCurrency(row.totalPayout)}
                </td>
                <td>
                  <Group gap={8} wrap="nowrap">
                    <Box
                      h={5}
                      style={{
                        flex: 1,
                        backgroundColor: 'var(--sl-border)',
                        borderRadius: 999,
                        overflow: 'hidden',
                      }}
                    >
                      <Box
                        h="100%"
                        style={{
                          width: `${Math.min(100, Number(row.studioRevenueSharePct))}%`,
                          backgroundColor: 'var(--sl-ink)',
                        }}
                      />
                    </Box>
                    <Text fz={12} w={38} ta="right" className="sl-mono" c="dimmed">
                      {row.studioRevenueSharePct}%
                    </Text>
                  </Group>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Box>
    </Stack>
  );
}