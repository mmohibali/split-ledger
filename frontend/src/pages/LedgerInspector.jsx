import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Group,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconBan, IconEye, IconRefresh, IconSearch } from '@tabler/icons-react';
import { api } from '../api/client';
import ReceiptDrawer from '../components/ReceiptDrawer';
import VoidSettlementModal from '../components/VoidSettlementModal';
import { formatCurrency } from '../utils/money';

export default function LedgerInspector({ refreshToken, onLedgerChanged }) {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const [voidTarget, setVoidTarget] = useState(null);
  const [voidLoading, setVoidLoading] = useState(false);

  const loadSettlements = async () => {
    setLoading(true);
    try {
      const data = await api.getSettlements({
        status: statusFilter,
        search: search.trim() || undefined,
      });
      setRows(data);
    } catch (err) {
      notifications.show({ color: 'red', title: 'Failed to load ledger', message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettlements();
  }, [statusFilter, refreshToken]);

  const handleInspect = async (settlementId) => {
    try {
      const detail = await api.getSettlementById(settlementId);
      setSelectedReceipt(detail);
      setReceiptOpen(true);
    } catch (err) {
      notifications.show({ color: 'red', title: 'Error', message: err.message });
    }
  };

  const handleConfirmVoid = async (settlementId, reason) => {
    setVoidLoading(true);
    try {
      const updated = await api.voidSettlement(settlementId, reason);
      setVoidTarget(null);
      setSelectedReceipt(updated);
      setReceiptOpen(true);
      await loadSettlements();
      onLedgerChanged?.();
      notifications.show({
        color: 'orange',
        title: `Voided ${updated.header.invoiceNumber}`,
        message: 'Retainer balance restored and reversal entry logged.',
      });
    } catch (err) {
      notifications.show({ color: 'red', title: 'Void Failed', message: err.message });
    } finally {
      setVoidLoading(false);
    }
  };

  const postedRows = rows.filter((r) => r.status === 'POSTED');
  const voidedRows = rows.filter((r) => r.status === 'VOIDED');
  const postedVolume = postedRows.reduce((s, r) => s + Number(r.totalAmount), 0);

  return (
    <Stack gap={22}>
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <div>
          <Title order={2} fz={24} style={{ letterSpacing: '-0.03em' }}>
            Settlement Ledger
          </Title>
          <Text size="sm" c="dimmed" mt={2}>
            Append-only settlement journal with audited void reversals.
          </Text>
        </div>

        <Group gap={8}>
          <TextInput
            size="xs"
            placeholder="Search invoice or client…"
            leftSection={<IconSearch size={14} />}
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadSettlements()}
          />
          <SegmentedControl
            size="xs"
            value={statusFilter}
            onChange={setStatusFilter}
            data={[
              { label: 'All', value: 'ALL' },
              { label: 'Posted', value: 'POSTED' },
              { label: 'Voided', value: 'VOIDED' },
            ]}
          />
          <Button
            size="xs"
            variant="default"
            leftSection={<IconRefresh size={13} />}
            onClick={loadSettlements}
            loading={loading}
          >
            Refresh
          </Button>
        </Group>
      </Group>

      <div className="sl-metric-strip">
        <div className="sl-metric-cell">
          <Text className="sl-label">Settled Volume</Text>
          <Text fz={26} fw={700} mt={4} className="sl-mono" style={{ color: 'var(--sl-positive)' }}>
            {formatCurrency(postedVolume)}
          </Text>
        </div>
        <div className="sl-metric-cell">
          <Text className="sl-label">Posted Invoices</Text>
          <Text fz={26} fw={700} mt={4} className="sl-mono">
            {postedRows.length}
          </Text>
        </div>
        <div className="sl-metric-cell">
          <Text className="sl-label">Voided &amp; Reversed</Text>
          <Text fz={26} fw={700} mt={4} className="sl-mono">
            {voidedRows.length}
          </Text>
        </div>
      </div>

      <Box className="sl-sheet" style={{ overflowX: 'auto' }}>
        <table className="sl-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Invoice</th>
              <th style={{ textAlign: 'left' }}>Account</th>
              <th style={{ textAlign: 'left' }}>Posted (UTC)</th>
              <th style={{ textAlign: 'center' }}>Tenders</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'left' }}>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isPosted = row.status === 'POSTED';
              return (
                <tr key={row.settlementId} data-testid={`ledger-row-${row.invoiceNumber}`}>
                  <td className="sl-mono" style={{ fontWeight: 600 }}>
                    {row.invoiceNumber}
                  </td>
                  <td style={{ fontWeight: 500 }}>{row.clientName}</td>
                  <td className="sl-mono" style={{ fontSize: 12.5, color: 'var(--sl-ink-muted)' }}>
                    {new Date(row.createdAtUtc).toISOString().replace('T', ' ').slice(0, 19)}Z
                  </td>
                  <td className="sl-mono" style={{ textAlign: 'center', color: 'var(--sl-ink-muted)' }}>
                    {row.tenderCount}
                  </td>
                  <td
                    className="sl-mono"
                    style={{
                      textAlign: 'right',
                      fontWeight: 600,
                      textDecoration: isPosted ? 'none' : 'line-through',
                      color: isPosted ? 'var(--sl-ink)' : 'var(--sl-ink-faint)',
                    }}
                  >
                    {formatCurrency(row.totalAmount)}
                  </td>
                  <td>
                    <span
                      className="sl-status-pill sl-mono"
                      style={{
                        backgroundColor: isPosted ? 'var(--sl-positive-bg)' : 'var(--sl-danger-bg)',
                        color: isPosted ? 'var(--sl-positive)' : 'var(--sl-danger)',
                        fontSize: 11,
                      }}
                    >
                      <span
                        className="sl-status-dot"
                        style={{
                          backgroundColor: isPosted ? 'var(--sl-positive)' : 'var(--sl-danger)',
                        }}
                      />
                      {row.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <Group gap={6} justify="flex-end">
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconEye size={13} />}
                        onClick={() => handleInspect(row.settlementId)}
                      >
                        Receipt
                      </Button>
                      {isPosted && (
                        <Button
                          data-testid={`void-btn-${row.invoiceNumber}`}
                          size="xs"
                          variant="subtle"
                          color="red"
                          leftSection={<IconBan size={13} />}
                          onClick={() => setVoidTarget(row)}
                        >
                          Void
                        </Button>
                      )}
                    </Group>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--sl-ink-faint)' }}>
                  No settlements match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Box>

      <ReceiptDrawer
        receipt={selectedReceipt}
        opened={receiptOpen}
        onClose={() => setReceiptOpen(false)}
      />

      <VoidSettlementModal
        settlement={voidTarget}
        opened={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        onConfirm={handleConfirmVoid}
        loading={voidLoading}
      />
    </Stack>
  );
}