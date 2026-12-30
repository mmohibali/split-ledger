import { useEffect, useState } from 'react';
import { Box, Grid, Group, Select, Stack, Text, Title } from '@mantine/core';
import { api } from '../api/client';
import { formatCurrency } from '../utils/money';

export default function RetainersPage({ meta, refreshToken }) {
  const [clientFilter, setClientFilter] = useState('ALL');
  const [data, setData] = useState({ packs: [], ledger: [] });

  useEffect(() => {
    const cid = clientFilter === 'ALL' ? null : Number(clientFilter);
    api.getRetainers(cid).then(setData).catch(() => {});
  }, [clientFilter, refreshToken]);

  const entryTone = (type) => {
    if (type === 'DRAWDOWN') return { bg: 'var(--sl-warn-bg)', fg: 'var(--sl-warn)' };
    if (type === 'REVERSAL') return { bg: 'var(--sl-positive-bg)', fg: 'var(--sl-positive)' };
    return { bg: 'var(--sl-surface-subtle)', fg: 'var(--sl-ink-muted)' };
  };

  return (
    <Stack gap={22}>
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <div>
          <Title order={2} fz={24} style={{ letterSpacing: '-0.03em' }}>
            Prepaid Retainers
          </Title>
          <Text size="sm" c="dimmed" mt={2}>
            Locked client credit pools with double-entry drawdown and reversal history.
          </Text>
        </div>

        <Select
          size="xs"
          style={{ width: 240 }}
          value={clientFilter}
          onChange={(val) => setClientFilter(val || 'ALL')}
          data={[
            { value: 'ALL', label: 'All Accounts' },
            ...meta.clients.map((c) => ({ value: String(c.clientId), label: c.name })),
          ]}
          allowDeselect={false}
        />
      </Group>

      <Grid gutter={16}>
        {data.packs.map((pack) => {
          const usedPct = Math.min(100, Math.max(0, Number(pack.utilizationPct) || 0));
          return (
            <Grid.Col key={pack.retainerId} span={{ base: 12, md: 4 }}>
              <Box
                className="sl-sheet"
                p={20}
                data-testid={`retainer-card-${pack.retainerId}`}
              >
                <Group justify="space-between" align="center">
                  <Text className="sl-label">{pack.clientName}</Text>
                  <Text fz={11.5} className="sl-mono" c="dimmed">
                    {usedPct.toFixed(0)}% drawn
                  </Text>
                </Group>

                <Text fw={600} fz={15} mt={4}>
                  {pack.packName}
                </Text>

                <Group justify="space-between" align="baseline" mt={18}>
                  <div>
                    <Text className="sl-label">Available</Text>
                    <Text
                      fz={24}
                      fw={700}
                      className="sl-mono"
                      data-testid={`retainer-remaining-${pack.retainerId}`}
                    >
                      {formatCurrency(pack.remainingAmount)}
                    </Text>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <Text className="sl-label">Funded</Text>
                    <Text fz={13.5} className="sl-mono" c="dimmed">
                      {formatCurrency(pack.initialAmount)}
                    </Text>
                  </div>
                </Group>

                <Box
                  mt={14}
                  h={5}
                  style={{
                    backgroundColor: 'var(--sl-border)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <Box
                    h="100%"
                    style={{
                      width: `${usedPct}%`,
                      backgroundColor: usedPct >= 85 ? 'var(--sl-warn)' : 'var(--sl-ink)',
                      transition: 'width 200ms ease',
                    }}
                  />
                </Box>

                <Text fz={11.5} c="dimmed" className="sl-mono" mt={10}>
                  Expires {new Date(pack.expiresAtUtc).toISOString().slice(0, 10)}
                </Text>
              </Box>
            </Grid.Col>
          );
        })}
      </Grid>

      <Box className="sl-sheet" style={{ overflowX: 'auto' }}>
        <Group
          justify="space-between"
          px={18}
          py={14}
          style={{ borderBottom: '1px solid var(--sl-border)' }}
        >
          <Text fw={600} fz={14}>
            Retainer General Ledger
          </Text>
          <Text fz={12} c="dimmed" className="sl-mono">
            {data.ledger.length} entries
          </Text>
        </Group>

        <table className="sl-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Timestamp (UTC)</th>
              <th style={{ textAlign: 'left' }}>Entry</th>
              <th style={{ textAlign: 'left' }}>Reference</th>
              <th style={{ textAlign: 'left' }}>Description</th>
              <th style={{ textAlign: 'right' }}>Debit</th>
              <th style={{ textAlign: 'right' }}>Credit</th>
              <th style={{ textAlign: 'right' }}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {data.ledger.map((entry) => {
              const delta = Number(entry.deltaAmount);
              const isDebit = delta < 0;
              const tone = entryTone(entry.entryType);
              return (
                <tr key={entry.ledgerEntryId}>
                  <td className="sl-mono" style={{ fontSize: 12, color: 'var(--sl-ink-muted)', whiteSpace: 'nowrap' }}>
                    {new Date(entry.createdAtUtc).toISOString().replace('T', ' ').slice(0, 19)}Z
                  </td>
                  <td>
                    <span
                      className="sl-status-pill sl-mono"
                      style={{ backgroundColor: tone.bg, color: tone.fg, fontSize: 10.5 }}
                    >
                      {entry.entryType}
                    </span>
                  </td>
                  <td className="sl-mono" style={{ fontSize: 12.5, fontWeight: 500 }}>
                    {entry.invoiceNumber || '—'}
                  </td>
                  <td style={{ color: 'var(--sl-ink-muted)', fontSize: 13 }}>
                    {entry.notes}
                  </td>
                  <td
                    className="sl-mono"
                    style={{ textAlign: 'right', color: isDebit ? 'var(--sl-warn)' : 'var(--sl-ink-faint)' }}
                  >
                    {isDebit ? formatCurrency(Math.abs(delta)) : '—'}
                  </td>
                  <td
                    className="sl-mono"
                    style={{ textAlign: 'right', color: !isDebit ? 'var(--sl-positive)' : 'var(--sl-ink-faint)' }}
                  >
                    {!isDebit ? formatCurrency(delta) : '—'}
                  </td>
                  <td className="sl-mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                    {formatCurrency(entry.balanceAfter)}
                  </td>
                </tr>
              );
            })}
            {data.ledger.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--sl-ink-faint)' }}>
                  No ledger entries found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Box>
    </Stack>
  );
}