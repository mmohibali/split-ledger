import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Box,
  Button,
  CopyButton,
  Divider,
  Grid,
  Group,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconBolt,
  IconCheck,
  IconCopy,
  IconPlus,
  IconRefresh,
  IconRepeat,
  IconTrash,
} from '@tabler/icons-react';
import { api } from '../api/client';
import SplitTenderAllocator from '../components/SplitTenderAllocator';
import ReceiptDrawer from '../components/ReceiptDrawer';
import {
  calculateInvoiceTotals,
  calculateTenderBalance,
  findRetainerOverdrafts,
  formatCurrency,
  generateUuid,
} from '../utils/money';

function createEmptyLine(defaultStaffId) {
  return {
    staffId: defaultStaffId ? String(defaultStaffId) : '',
    itemType: 'SERVICE',
    description: '',
    quantity: 1,
    unitPrice: 0,
    tipAmount: 0,
  };
}

export default function CheckoutTerminal({ meta, onSettlementPosted }) {
  const defaultClientId = meta.clients[0]?.clientId ? String(meta.clients[0].clientId) : '';
  const defaultStaffId = meta.staff[0]?.staffId ? String(meta.staff[0].staffId) : '';

  const [clientId, setClientId] = useState(defaultClientId);
  const [clientRetainers, setClientRetainers] = useState([]);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [taxRatePct, setTaxRatePct] = useState(8);
  const [lines, setLines] = useState([createEmptyLine(defaultStaffId)]);
  const [tenders, setTenders] = useState([
    { method: 'CARD', retainerId: '', amount: 0, referenceCode: '' },
  ]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateUuid());
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lastSubmission, setLastSubmission] = useState(null);

  useEffect(() => {
    if (!clientId && meta.clients.length > 0) {
      setClientId(String(meta.clients[0].clientId));
    }
  }, [meta.clients, clientId]);

  useEffect(() => {
    if (meta.staff.length > 0 && lines.length === 1 && !lines[0].staffId) {
      setLines([createEmptyLine(meta.staff[0].staffId)]);
    }
  }, [meta.staff, lines]);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    api
      .getRetainers(Number(clientId))
      .then((res) => {
        if (active) setClientRetainers(res.packs || []);
      })
      .catch(() => {
        if (active) setClientRetainers([]);
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  const taxRateDecimal = (Number(taxRatePct) || 0) / 100;

  const totals = useMemo(
    () => calculateInvoiceTotals(lines, discountAmount, taxRateDecimal),
    [lines, discountAmount, taxRateDecimal]
  );

  const tenderBalance = useMemo(
    () => calculateTenderBalance(totals.totalCents, tenders),
    [totals.totalCents, tenders]
  );

  const overdrafts = useMemo(
    () => findRetainerOverdrafts(tenders, clientRetainers),
    [tenders, clientRetainers]
  );

  const hasValidLines =
    lines.length > 0 &&
    lines.every((l) => l.staffId && l.description.trim().length > 0 && Number(l.quantity) > 0);

  const hasValidTenders =
    tenders.length > 0 &&
    tenders.every(
      (t) => Number(t.amount) > 0 && (t.method !== 'RETAINER' || Boolean(t.retainerId))
    );

  const canPost =
    Boolean(clientId) &&
    hasValidLines &&
    hasValidTenders &&
    tenderBalance.isExactMatch &&
    overdrafts.length === 0 &&
    !submitting;

  const updateLine = (index, patch) => {
    setLines((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const resetDraft = () => {
    setDiscountAmount(0);
    setTaxRatePct(8);
    setLines([createEmptyLine(defaultStaffId)]);
    setTenders([{ method: 'CARD', retainerId: '', amount: 0, referenceCode: '' }]);
    setIdempotencyKey(generateUuid());
  };

  const applyRetainerSplitPreset = () => {
    if (meta.staff.length === 0) return;
    const s1 = String(meta.staff[0].staffId);
    const s2 = String(meta.staff[1]?.staffId || meta.staff[0].staffId);
    const activePack = clientRetainers.find((p) => Number(p.remainingAmount) >= 500);

    setDiscountAmount(50);
    setTaxRatePct(8);
    setLines([
      {
        staffId: s1,
        itemType: 'SERVICE',
        description: 'Design Systems Architecture Sprint',
        quantity: 1,
        unitPrice: 800,
        tipAmount: 40,
      },
      {
        staffId: s2,
        itemType: 'PRODUCT',
        description: 'UI Component License Pack',
        quantity: 1,
        unitPrice: 250,
        tipAmount: 0,
      },
    ]);
    if (activePack) {
      setTenders([
        {
          method: 'RETAINER',
          retainerId: String(activePack.retainerId),
          amount: 500,
          referenceCode: 'RET-DRAW',
        },
        { method: 'CARD', retainerId: '', amount: 620, referenceCode: 'VISA-8841' },
      ]);
    } else {
      setTenders([
        { method: 'CARD', retainerId: '', amount: 620, referenceCode: 'VISA-8841' },
        { method: 'BANK_TRANSFER', retainerId: '', amount: 500, referenceCode: 'ACH-2091' },
      ]);
    }
    setIdempotencyKey(generateUuid());
  };

  const applyThreeWayCentPreset = () => {
    if (meta.staff.length === 0) return;
    const s1 = String(meta.staff[0].staffId);
    setDiscountAmount(0);
    setTaxRatePct(0);
    setLines([
      {
        staffId: s1,
        itemType: 'SERVICE',
        description: 'Advisory Session (3-Way Cent Split)',
        quantity: 1,
        unitPrice: 100,
        tipAmount: 0,
      },
    ]);
    setTenders([
      { method: 'CARD', retainerId: '', amount: 33.33, referenceCode: 'VISA-1' },
      { method: 'BANK_TRANSFER', retainerId: '', amount: 33.33, referenceCode: 'WIRE-2' },
      { method: 'CREDIT_NOTE', retainerId: '', amount: 33.34, referenceCode: 'CN-3' },
    ]);
    setIdempotencyKey(generateUuid());
  };

  const refreshClientRetainers = async (cid) => {
    if (!cid) return;
    const res = await api.getRetainers(Number(cid));
    setClientRetainers(res.packs || []);
  };

  const handlePost = async () => {
    const payload = {
      clientId: Number(clientId),
      discountAmount: totals.discountAmount,
      taxRate: Number(taxRateDecimal.toFixed(4)),
      lines: lines.map((l) => ({
        staffId: Number(l.staffId),
        itemType: l.itemType,
        description: l.description.trim(),
        quantity: parseInt(l.quantity, 10),
        unitPrice: Number(l.unitPrice),
        tipAmount: Number(l.tipAmount) || 0,
      })),
      tenders: tenders.map((t) => ({
        method: t.method,
        retainerId: t.method === 'RETAINER' ? Number(t.retainerId) : null,
        amount: Number(t.amount),
        referenceCode: t.referenceCode?.trim() || null,
      })),
    };

    setSubmitting(true);
    try {
      const created = await api.postSettlement(idempotencyKey, payload);
      setReceipt(created);
      setDrawerOpen(true);
      setLastSubmission({ idempotencyKey, payload });
      await refreshClientRetainers(clientId);
      onSettlementPosted?.();
      notifications.show({
        color: 'teal',
        title: `Posted ${created.header.invoiceNumber}`,
        message: `Settled ${formatCurrency(created.header.totalAmount)}.`,
      });
      resetDraft();
    } catch (err) {
      notifications.show({
        color: 'red',
        title: err.sqlErrorCode ? `SQL Error ${err.sqlErrorCode}` : 'Settlement Failed',
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReplayLast = async () => {
    if (!lastSubmission) return;
    setSubmitting(true);
    try {
      const replayed = await api.postSettlement(
        lastSubmission.idempotencyKey,
        lastSubmission.payload
      );
      setReceipt(replayed);
      setDrawerOpen(true);
      notifications.show({
        color: 'blue',
        title: 'Idempotent Replay Verified',
        message: `Returned ${replayed.header.invoiceNumber} without double charging.`,
      });
    } catch (err) {
      notifications.show({ color: 'red', title: 'Replay Error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const totalRetainerAvailable = clientRetainers.reduce(
    (sum, p) => sum + Number(p.remainingAmount || 0),
    0
  );

  return (
    <Stack gap={24}>
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <div>
          <Title order={2} fz={24} style={{ letterSpacing: '-0.03em' }}>
            New Settlement
          </Title>
          <Text size="sm" c="dimmed" mt={2}>
            Compose invoice lines and reconcile split tenders atomically.
          </Text>
        </div>

        <Group gap={8}>
          <Button
            variant="default"
            size="xs"
            leftSection={<IconBolt size={13} />}
            onClick={applyRetainerSplitPreset}
            disabled={meta.staff.length === 0}
          >
            Split Preset
          </Button>
          <Button
            variant="default"
            size="xs"
            onClick={applyThreeWayCentPreset}
            disabled={meta.staff.length === 0}
          >
            3-Way $100
          </Button>
          {lastSubmission && (
            <Button
              data-testid="replay-last-btn"
              variant="light"
              color="blue"
              size="xs"
              leftSection={<IconRepeat size={13} />}
              onClick={handleReplayLast}
              loading={submitting}
            >
              Simulate Retry
            </Button>
          )}
          <Button
            variant="subtle"
            color="gray"
            size="xs"
            leftSection={<IconRefresh size={13} />}
            onClick={resetDraft}
          >
            Clear
          </Button>
        </Group>
      </Group>

      <Grid gutter={24} align="flex-start">
        <Grid.Col span={{ base: 12, lg: 7 }}>
          <Box className="sl-sheet" style={{ overflow: 'hidden' }}>
            {/* Account Header Bar */}
            <Box
              px={20}
              py={16}
              style={{
                borderBottom: '1px solid var(--sl-border)',
                backgroundColor: 'var(--sl-surface-subtle)',
              }}
            >
              <Group justify="space-between" align="flex-end" wrap="wrap" gap="md">
                <Select
                  label="Client Account"
                  data-testid="client-select"
                  size="sm"
                  style={{ flex: 1, minWidth: 240 }}
                  data={meta.clients.map((c) => ({
                    value: String(c.clientId),
                    label: `${c.name} (${c.tier})`,
                  }))}
                  value={clientId}
                  onChange={(val) => val && setClientId(val)}
                  allowDeselect={false}
                />

                <Box style={{ textAlign: 'right' }}>
                  <Text className="sl-label">Retainer Credit</Text>
                  <Text
                    data-testid="client-retainer-badge"
                    fz={18}
                    fw={600}
                    className="sl-mono"
                    style={{
                      color:
                        totalRetainerAvailable > 0 ? 'var(--sl-positive)' : 'var(--sl-ink-faint)',
                    }}
                  >
                    {formatCurrency(totalRetainerAvailable)}
                  </Text>
                </Box>
              </Group>
            </Box>

            {/* Line Items Section Header */}
            <Group
              justify="space-between"
              px={20}
              py={12}
              style={{ borderBottom: '1px solid var(--sl-border)' }}
            >
              <Text className="sl-label">Line Items ({lines.length})</Text>
              <Button
                data-testid="add-line-btn"
                size="xs"
                variant="subtle"
                color="gray"
                leftSection={<IconPlus size={14} />}
                onClick={() => setLines((prev) => [...prev, createEmptyLine(defaultStaffId)])}
              >
                Add line
              </Button>
            </Group>

            {/* Clean Hairline-Separated Rows (No Nested Cards) */}
            <div>
              {lines.map((line, index) => {
                const rowTotal =
                  (parseInt(line.quantity, 10) || 0) * (Number(line.unitPrice) || 0);
                return (
                  <div key={index} className="sl-line-row" data-testid={`line-row-${index}`}>
                    <Stack gap={10}>
                      <Group align="flex-end" wrap="nowrap" gap={10}>
                        <TextInput
                          size="xs"
                          label={`Item #${index + 1}`}
                          placeholder="e.g. Brand Architecture Sprint"
                          style={{ flex: 1 }}
                          value={line.description}
                          onChange={(e) =>
                            updateLine(index, { description: e.currentTarget.value })
                          }
                          required
                        />
                        <Select
                          size="xs"
                          label="Category"
                          style={{ width: 120 }}
                          data={[
                            { value: 'SERVICE', label: 'Service' },
                            { value: 'PRODUCT', label: 'Product' },
                          ]}
                          value={line.itemType}
                          onChange={(val) => val && updateLine(index, { itemType: val })}
                          allowDeselect={false}
                        />
                        <Box w={96} style={{ textAlign: 'right', paddingBottom: 4 }}>
                          <Text className="sl-label">Line Total</Text>
                          <Text fz={13.5} fw={600} className="sl-mono">
                            {formatCurrency(rowTotal)}
                          </Text>
                        </Box>
                      </Group>

                      <Group align="flex-end" wrap="nowrap" gap={10}>
                        <Select
                          size="xs"
                          label="Assigned Staff"
                          style={{ flex: 2 }}
                          data={meta.staff.map((s) => ({
                            value: String(s.staffId),
                            label: s.fullName,
                          }))}
                          value={line.staffId}
                          onChange={(val) => val && updateLine(index, { staffId: val })}
                          allowDeselect={false}
                        />
                        <NumberInput
                          size="xs"
                          label="Qty"
                          style={{ width: 68 }}
                          value={line.quantity}
                          onChange={(val) => updateLine(index, { quantity: Number(val) || 1 })}
                          min={1}
                        />
                        <NumberInput
                          size="xs"
                          label="Unit Price"
                          style={{ flex: 1 }}
                          value={line.unitPrice}
                          onChange={(val) => updateLine(index, { unitPrice: Number(val) || 0 })}
                          min={0}
                          decimalScale={2}
                          fixedDecimalScale
                          prefix="$"
                          hideControls
                          styles={{ input: { fontFamily: '"IBM Plex Mono", monospace' } }}
                        />
                        <NumberInput
                          size="xs"
                          label="Tip"
                          style={{ flex: 1 }}
                          value={line.tipAmount}
                          onChange={(val) => updateLine(index, { tipAmount: Number(val) || 0 })}
                          min={0}
                          decimalScale={2}
                          fixedDecimalScale
                          prefix="$"
                          hideControls
                          styles={{ input: { fontFamily: '"IBM Plex Mono", monospace' } }}
                        />
                        <ActionIcon
                          color="gray"
                          variant="subtle"
                          size="md"
                          disabled={lines.length <= 1}
                          onClick={() =>
                            setLines((prev) => prev.filter((_, idx) => idx !== index))
                          }
                          aria-label={`Remove line ${index + 1}`}
                        >
                          <IconTrash size={14} />
                        </ActionIcon>
                      </Group>
                    </Stack>
                  </div>
                );
              })}
            </div>

            {/* Adjustments Footer Strip */}
            <Box
              px={20}
              py={14}
              style={{
                borderTop: '1px solid var(--sl-border)',
                backgroundColor: 'var(--sl-surface-subtle)',
              }}
            >
              <Group grow gap="md">
                <NumberInput
                  size="xs"
                  label="Invoice Discount ($)"
                  value={discountAmount}
                  onChange={(val) => setDiscountAmount(Number(val) || 0)}
                  min={0}
                  max={totals.subtotal}
                  decimalScale={2}
                  fixedDecimalScale
                  prefix="$"
                  hideControls
                  styles={{ input: { fontFamily: '"IBM Plex Mono", monospace' } }}
                />
                <NumberInput
                  size="xs"
                  label="Tax Rate (%)"
                  value={taxRatePct}
                  onChange={(val) => setTaxRatePct(Number(val) || 0)}
                  min={0}
                  max={50}
                  decimalScale={2}
                  suffix="%"
                  hideControls
                  styles={{ input: { fontFamily: '"IBM Plex Mono", monospace' } }}
                />
              </Group>
            </Box>
          </Box>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 5 }}>
          <Box className="sl-ticket" p={22} style={{ position: 'sticky', top: 74 }}>
            <Stack gap="md">
              <Group justify="space-between" align="flex-end">
                <div>
                  <Text className="sl-label">Total Due</Text>
                  <Text
                    fz={34}
                    fw={700}
                    lh={1.1}
                    mt={4}
                    className="sl-mono"
                    data-testid="checkout-total-due"
                  >
                    {formatCurrency(totals.totalAmount)}
                  </Text>
                </div>
                <Text fz={12} c="dimmed" className="sl-mono">
                  {lines.length}L / {tenders.length}T
                </Text>
              </Group>

              <Stack
                gap={6}
                py={12}
                style={{
                  borderTop: '1px solid var(--sl-border)',
                  borderBottom: '1px solid var(--sl-border)',
                }}
              >
                <Group justify="space-between">
                  <Text fz={13} c="dimmed">Subtotal</Text>
                  <Text fz={13} className="sl-mono">{formatCurrency(totals.subtotal)}</Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={13} c="dimmed">Discount</Text>
                  <Text fz={13} className="sl-mono">
                    {totals.discountAmount > 0
                      ? `-${formatCurrency(totals.discountAmount)}`
                      : formatCurrency(0)}
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={13} c="dimmed">Tax ({Number(taxRatePct).toFixed(2)}%)</Text>
                  <Text fz={13} className="sl-mono">{formatCurrency(totals.taxAmount)}</Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={13} c="dimmed">Tips (Post-Tax)</Text>
                  <Text fz={13} className="sl-mono">{formatCurrency(totals.tipsTotal)}</Text>
                </Group>
              </Stack>

              <SplitTenderAllocator
                totalCents={totals.totalCents}
                tenders={tenders}
                onChange={setTenders}
                clientRetainers={clientRetainers}
              />

              <Button
                data-testid="post-settlement-btn"
                className="sl-primary-btn"
                size="md"
                fullWidth
                leftSection={<IconCheck size={16} />}
                disabled={!canPost}
                loading={submitting}
                onClick={handlePost}
              >
                Post Settlement · {formatCurrency(totals.totalAmount)}
              </Button>

              <Divider />

              <Group justify="space-between" align="center">
                <Text fz={11} c="dimmed">
                  Idempotency-Key
                </Text>
                <Group gap={4}>
                  <Text fz={11} c="dimmed" className="sl-mono">
                    {idempotencyKey.slice(0, 18)}…
                  </Text>
                  <CopyButton value={idempotencyKey}>
                    {({ copied, copy }) => (
                      <Tooltip label={copied ? 'Copied UUID' : 'Copy Idempotency-Key'}>
                        <ActionIcon size="xs" variant="subtle" color="gray" onClick={copy}>
                          <IconCopy size={12} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </CopyButton>
                </Group>
              </Group>
            </Stack>
          </Box>
        </Grid.Col>
      </Grid>

      <ReceiptDrawer
        receipt={receipt}
        opened={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />
    </Stack>
  );
}