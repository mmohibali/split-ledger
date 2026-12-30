import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { IconAlertTriangle, IconPlus, IconTrash, IconWand } from '@tabler/icons-react';
import {
  calculateTenderBalance,
  findRetainerOverdrafts,
  formatCurrency,
  fromCents,
  toCents,
} from '../utils/money';

const TENDER_METHODS = [
  { value: 'CARD', label: 'Card' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'RETAINER', label: 'Prepaid Retainer' },
  { value: 'CREDIT_NOTE', label: 'Credit Note' },
];

export default function SplitTenderAllocator({
  totalCents,
  tenders,
  onChange,
  clientRetainers = [],
}) {
  const balance = calculateTenderBalance(totalCents, tenders);
  const overdrafts = findRetainerOverdrafts(tenders, clientRetainers);
  const isEmptyDraft = totalCents === 0;
  const progressPct =
    totalCents > 0 ? Math.min(100, Math.round((balance.allocatedCents / totalCents) * 100)) : 0;

  const activeRetainerOptions = clientRetainers
    .filter((p) => Number(p.remainingAmount) > 0)
    .map((p) => ({
      value: String(p.retainerId),
      label: `${p.packName} (${formatCurrency(p.remainingAmount)} left)`,
    }));

  const updateRow = (index, patch) => {
    const next = tenders.map((row, idx) => (idx === index ? { ...row, ...patch } : row));
    onChange(next);
  };

  const handleMethodChange = (index, method) => {
    if (method === 'RETAINER') {
      const defaultPackId = activeRetainerOptions[0]?.value || '';
      updateRow(index, { method, retainerId: defaultPackId });
    } else {
      updateRow(index, { method, retainerId: '' });
    }
  };

  const handleAddRow = () => {
    const suggested = balance.remainingCents > 0 ? fromCents(balance.remainingCents) : 0;
    onChange([
      ...tenders,
      { method: 'CARD', retainerId: '', amount: suggested, referenceCode: '' },
    ]);
  };

  const handleRemoveRow = (index) => {
    if (tenders.length <= 1) return;
    onChange(tenders.filter((_, idx) => idx !== index));
  };

  const handleFillRemaining = (index) => {
    const row = tenders[index];
    const currentRowCents = toCents(row.amount);
    const targetCents = Math.max(0, currentRowCents + balance.remainingCents);

    if (row.method === 'RETAINER' && row.retainerId) {
      const pack = clientRetainers.find((p) => String(p.retainerId) === String(row.retainerId));
      if (pack) {
        const cappedCents = Math.min(targetCents, toCents(pack.remainingAmount));
        updateRow(index, { amount: fromCents(cappedCents) });
        return;
      }
    }

    updateRow(index, { amount: fromCents(targetCents) });
  };

  const statusTone = isEmptyDraft
    ? { bg: 'var(--sl-surface-subtle)', fg: 'var(--sl-ink-faint)', text: 'Awaiting line items' }
    : balance.isExactMatch
      ? { bg: 'var(--sl-positive-bg)', fg: 'var(--sl-positive)', text: 'Balanced ($0.00 remaining)' }
      : balance.isOverAllocated
        ? {
            bg: 'var(--sl-danger-bg)',
            fg: 'var(--sl-danger)',
            text: `Over-allocated by ${formatCurrency(Math.abs(balance.remaining))}`,
          }
        : {
            bg: 'var(--sl-warn-bg)',
            fg: 'var(--sl-warn)',
            text: `Remaining: ${formatCurrency(balance.remaining)}`,
          };

  const barColor = isEmptyDraft
    ? 'var(--sl-border)'
    : balance.isExactMatch
      ? 'var(--sl-positive)'
      : balance.isOverAllocated
        ? 'var(--sl-danger)'
        : 'var(--sl-warn)';

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center">
        <Text className="sl-label">Payment Split</Text>
        <span
          data-testid="remaining-badge"
          className="sl-status-pill sl-mono"
          style={{ backgroundColor: statusTone.bg, color: statusTone.fg, fontSize: 11 }}
        >
          {statusTone.text}
        </span>
      </Group>

      <Box
        h={4}
        style={{
          backgroundColor: 'var(--sl-border)',
          borderRadius: 999,
          overflow: 'hidden',
        }}
      >
        <Box
          h="100%"
          style={{
            width: `${progressPct}%`,
            backgroundColor: barColor,
            transition: 'width 180ms ease, background-color 180ms ease',
          }}
        />
      </Box>

      {overdrafts.length > 0 && (
        <Alert
          data-testid="retainer-overdraft-alert"
          icon={<IconAlertTriangle size={15} />}
          color="red"
          variant="light"
          p="xs"
          mt={4}
          title="Retainer Balance Exceeded"
        >
          <Text size="xs">{overdrafts.join(' ')}</Text>
        </Alert>
      )}

      <div>
        {tenders.map((row, index) => (
          <div key={index} className="sl-tender-row" data-testid={`tender-row-${index}`}>
            <Stack gap={8}>
              <Group grow align="flex-end" wrap="nowrap" gap={8}>
                <Select
                  size="xs"
                  label="Method"
                  aria-label={`Tender method ${index + 1}`}
                  data={TENDER_METHODS}
                  value={row.method}
                  onChange={(val) => val && handleMethodChange(index, val)}
                  allowDeselect={false}
                />

                <NumberInput
                  size="xs"
                  label="Amount"
                  aria-label={`Tender amount ${index + 1}`}
                  value={row.amount}
                  onChange={(val) => updateRow(index, { amount: val === '' ? 0 : Number(val) })}
                  min={0}
                  decimalScale={2}
                  fixedDecimalScale
                  prefix="$"
                  hideControls
                  styles={{ input: { fontFamily: '"IBM Plex Mono", monospace', fontWeight: 500 } }}
                />

                <Group gap={4} wrap="nowrap" style={{ flexGrow: 0 }}>
                  <Tooltip label="Auto-fill remaining balance">
                    <ActionIcon
                      data-testid={`fill-remaining-${index}`}
                      variant="default"
                      size="md"
                      onClick={() => handleFillRemaining(index)}
                      aria-label={`Fill remaining for tender ${index + 1}`}
                    >
                      <IconWand size={14} />
                    </ActionIcon>
                  </Tooltip>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="md"
                    disabled={tenders.length <= 1}
                    onClick={() => handleRemoveRow(index)}
                    aria-label={`Remove tender ${index + 1}`}
                  >
                    <IconTrash size={14} />
                  </ActionIcon>
                </Group>
              </Group>

              <Group grow gap={8}>
                {row.method === 'RETAINER' && (
                  <Select
                    size="xs"
                    placeholder={
                      activeRetainerOptions.length
                        ? 'Select retainer pack'
                        : 'No active retainer'
                    }
                    data={activeRetainerOptions}
                    value={row.retainerId ? String(row.retainerId) : null}
                    onChange={(val) => updateRow(index, { retainerId: val || '' })}
                    error={!row.retainerId ? 'Select a retainer' : null}
                  />
                )}
                <TextInput
                  size="xs"
                  placeholder="Reference (e.g. VISA-4242)"
                  value={row.referenceCode || ''}
                  onChange={(e) => updateRow(index, { referenceCode: e.currentTarget.value })}
                  styles={{ input: { fontFamily: '"IBM Plex Mono", monospace' } }}
                />
              </Group>
            </Stack>
          </div>
        ))}
      </div>

      <Button
        data-testid="add-tender-btn"
        variant="subtle"
        color="gray"
        leftSection={<IconPlus size={14} />}
        onClick={handleAddRow}
        size="xs"
        fullWidth
      >
        Add split tender
      </Button>
    </Stack>
  );
}