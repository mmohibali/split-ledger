import { useState } from 'react';
import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import { formatCurrency } from '../utils/money';

export default function VoidSettlementModal({ settlement, opened, onClose, onConfirm, loading }) {
  const [reason, setReason] = useState('');

  if (!settlement) return null;

  const handleSubmit = async () => {
    if (reason.trim().length < 3) return;
    await onConfirm(settlement.settlementId, reason.trim());
    setReason('');
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Void & Reverse ${settlement.invoiceNumber}`}
      centered
    >
      <Stack gap="md">
        <Alert icon={<IconAlertCircle size={16} />} color="red" variant="light">
          Voiding marks this immutable settlement as <strong>VOIDED</strong>, excludes it from
          staff payout reports, and automatically restores any prepaid retainer drawdowns with a
          compensating <strong>REVERSAL</strong> ledger entry.
        </Alert>

        <Text size="sm">
          Client: <strong>{settlement.clientName}</strong> | Total:{' '}
          <strong>{formatCurrency(settlement.totalAmount)}</strong>
        </Text>

        <Textarea
          data-testid="void-reason-input"
          label="Audit Reason (Required)"
          placeholder="e.g. Client scope adjustment — re-invoicing under revised SOW"
          value={reason}
          onChange={(e) => setReason(e.currentTarget.value)}
          minRows={3}
          required
        />

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            data-testid="confirm-void-btn"
            color="red"
            loading={loading}
            disabled={reason.trim().length < 3}
            onClick={handleSubmit}
          >
            Confirm Void & Reversal
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}