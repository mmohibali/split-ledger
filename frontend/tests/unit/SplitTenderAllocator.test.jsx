import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MantineProvider } from '@mantine/core';
import SplitTenderAllocator from '../../src/components/SplitTenderAllocator';

function Harness({ totalCents, initialTenders, retainers = [] }) {
  const [tenders, setTenders] = useState(initialTenders);
  return (
    <MantineProvider>
      <SplitTenderAllocator
        totalCents={totalCents}
        tenders={tenders}
        onChange={setTenders}
        clientRetainers={retainers}
      />
    </MantineProvider>
  );
}

describe('SplitTenderAllocator component', () => {
  test('fills exact remaining balance when clicking the wand button', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        totalCents={25050}
        initialTenders={[{ method: 'CARD', retainerId: '', amount: 100, referenceCode: '' }]}
      />
    );

    expect(screen.getByTestId('remaining-badge')).toHaveTextContent('Remaining: $150.50');

    await user.click(screen.getByTestId('fill-remaining-0'));

    expect(screen.getByTestId('remaining-badge')).toHaveTextContent('Balanced ($0.00 remaining)');
  });

  test('displays overdraft alert when retainer tender exceeds remaining pack balance', () => {
    render(
      <Harness
        totalCents={100000}
        initialTenders={[{ method: 'RETAINER', retainerId: '7', amount: 600, referenceCode: '' }]}
        retainers={[{ retainerId: 7, packName: 'Studio Pack', remainingAmount: 500 }]}
      />
    );

    expect(screen.getByTestId('retainer-overdraft-alert')).toBeInTheDocument();
    expect(screen.getByTestId('retainer-overdraft-alert')).toHaveTextContent(
      /Studio Pack exceeds remaining balance/i
    );
  });
});