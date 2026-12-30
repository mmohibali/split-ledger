import {
  Alert,
  Box,
  Button,
  Divider,
  Drawer,
  Group,
  Stack,
  Text,
} from '@mantine/core';
import { IconCheck, IconPrinter, IconRepeat } from '@tabler/icons-react';
import { formatCurrency } from '../utils/money';

export default function ReceiptDrawer({ receipt, opened, onClose }) {
  if (!receipt) return null;

  const { header, lines, tenders } = receipt;
  const isPosted = header.status === 'POSTED';

  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size="lg"
      padding="xl"
      title={
        <Group gap="sm">
          <Text fw={700} className="sl-mono" fz={16}>
            {header.invoiceNumber}
          </Text>
          <span
            className="sl-status-pill sl-mono"
            style={{
              backgroundColor: isPosted ? 'var(--sl-positive-bg)' : 'var(--sl-danger-bg)',
              color: isPosted ? 'var(--sl-positive)' : 'var(--sl-danger)',
              fontSize: 11,
            }}
          >
            {header.status}
          </span>
        </Group>
      }
    >
      <Stack id="printable-receipt" gap="lg">
        {header.isReplay && (
          <Alert
            data-testid="idempotent-replay-alert"
            icon={<IconRepeat size={15} />}
            color="blue"
            variant="light"
            title="Idempotent Replay — No Duplicate Charge"
          >
            <Text size="xs">
              Duplicate request matched key{' '}
              <Text span className="sl-mono" fw={600}>
                {header.idempotencyKey}
              </Text>
              . Returned the original immutable statement.
            </Text>
          </Alert>
        )}

        {!isPosted && (
          <Alert color="red" variant="light" title="Voided & Reversed">
            <Text size="xs">{header.voidReason}</Text>
          </Alert>
        )}

        <Group justify="space-between" align="flex-start">
          <div>
            <Text className="sl-label">Account</Text>
            <Text fw={600} fz={15} mt={2}>
              {header.clientName}
            </Text>
          </div>
          <div style={{ textAlign: 'right' }}>
            <Text className="sl-label">Settled (UTC)</Text>
            <Text fz={13} className="sl-mono" mt={2}>
              {new Date(header.createdAtUtc).toISOString().replace('T', ' ').slice(0, 19)}Z
            </Text>
          </div>
        </Group>

        <Box
          px="sm"
          py="xs"
          style={{
            backgroundColor: 'var(--sl-surface-subtle)',
            border: '1px solid var(--sl-border)',
            borderRadius: 6,
          }}
        >
          <Text className="sl-label">Idempotency-Key</Text>
          <Text fz={12} className="sl-mono" mt={2} style={{ wordBreak: 'break-all' }}>
            {header.idempotencyKey}
          </Text>
        </Box>

        <Box className="sl-sheet" style={{ overflow: 'hidden' }}>
          <table className="sl-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Line Item</th>
                <th style={{ textAlign: 'left' }}>Staff</th>
                <th style={{ textAlign: 'right' }}>Qty</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.lineId}>
                  <td>
                    <Text fz={13} fw={500}>
                      {line.description}
                    </Text>
                    <Text fz={11} c="dimmed" className="sl-mono">
                      {line.itemType}
                      {Number(line.tipAmount) > 0
                        ? ` · Tip ${formatCurrency(line.tipAmount)}`
                        : ''}
                    </Text>
                  </td>
                  <td style={{ color: 'var(--sl-ink-muted)', fontSize: 13 }}>{line.staffName}</td>
                  <td className="sl-mono" style={{ textAlign: 'right' }}>
                    {line.quantity}
                  </td>
                  <td className="sl-mono" style={{ textAlign: 'right', fontWeight: 500 }}>
                    {formatCurrency(line.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>

        <Stack gap={6} px={4}>
          <Group justify="space-between">
            <Text size="sm" c="dimmed">Subtotal</Text>
            <Text size="sm" className="sl-mono">{formatCurrency(header.subtotal)}</Text>
          </Group>
          <Group justify="space-between">
            <Text size="sm" c="dimmed">Discount</Text>
            <Text size="sm" className="sl-mono">
              {Number(header.discountAmount) > 0
                ? `-${formatCurrency(header.discountAmount)}`
                : formatCurrency(0)}
            </Text>
          </Group>
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              Tax ({(Number(header.taxRate) * 100).toFixed(2)}%)
            </Text>
            <Text size="sm" className="sl-mono">{formatCurrency(header.taxAmount)}</Text>
          </Group>
          <Group justify="space-between">
            <Text size="sm" c="dimmed">Tips</Text>
            <Text size="sm" className="sl-mono">{formatCurrency(header.tipsTotal)}</Text>
          </Group>
          <Divider my={4} />
          <Group justify="space-between">
            <Text fw={700}>Total Settled</Text>
            <Text fw={700} fz={20} className="sl-mono" data-testid="receipt-total">
              {formatCurrency(header.totalAmount)}
            </Text>
          </Group>
        </Stack>

        <Box className="sl-sheet" style={{ overflow: 'hidden' }}>
          <table className="sl-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Tender Method</th>
                <th style={{ textAlign: 'left' }}>Reference</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {tenders.map((t) => (
                <tr key={t.tenderId}>
                  <td className="sl-mono" style={{ fontSize: 12, fontWeight: 600 }}>
                    {t.method}
                  </td>
                  <td className="sl-mono" style={{ fontSize: 12, color: 'var(--sl-ink-muted)' }}>
                    {t.referenceCode || (t.retainerId ? `Retainer #${t.retainerId}` : '—')}
                  </td>
                  <td className="sl-mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                    {formatCurrency(t.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>

        <Group justify="flex-end" mt="sm" className="no-print">
          <Button
            variant="default"
            leftSection={<IconPrinter size={15} />}
            onClick={() => window.print()}
          >
            Print Statement
          </Button>
          <Button
            className="sl-primary-btn"
            leftSection={<IconCheck size={15} />}
            onClick={onClose}
          >
            Done
          </Button>
        </Group>
      </Stack>
    </Drawer>
  );
}