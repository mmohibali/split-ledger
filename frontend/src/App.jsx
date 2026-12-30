import { useCallback, useEffect, useState } from 'react';
import {
  ActionIcon,
  Alert,
  AppShell,
  Box,
  Button,
  Group,
  NavLink,
  Stack,
  Text,
  useMantineColorScheme,
} from '@mantine/core';
import {
  IconArrowLeftRight,
  IconChartBar,
  IconFileText,
  IconMoon,
  IconRefresh,
  IconSun,
  IconWallet,
} from '@tabler/icons-react';
import { api } from './api/client';
import CheckoutTerminal from './pages/CheckoutTerminal';
import LedgerInspector from './pages/LedgerInspector';
import RetainersPage from './pages/RetainersPage';
import PayoutsPage from './pages/PayoutsPage';

const NAV_ITEMS = [
  { id: 'checkout', label: 'Settlements', icon: IconArrowLeftRight },
  { id: 'ledger', label: 'Ledger', icon: IconFileText },
  { id: 'retainers', label: 'Retainers', icon: IconWallet },
  { id: 'payouts', label: 'Payouts', icon: IconChartBar },
];

function BrandWordmark() {
  return (
    <Group gap={10} align="center">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect width="24" height="24" rx="5" fill="currentColor" />
        <path
          d="M6.5 8.5H14.5M6.5 12H17.5M9.5 15.5H17.5"
          stroke="var(--sl-surface)"
          strokeWidth="2"
          strokeLinecap="square"
        />
      </svg>
      <Text fw={700} fz={15} style={{ letterSpacing: '-0.03em' }}>
        SplitLedger
      </Text>
    </Group>
  );
}

export default function App() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const [activeTab, setActiveTab] = useState('checkout');
  const [meta, setMeta] = useState({ clients: [], staff: [] });
  const [apiHealthy, setApiHealthy] = useState(false);
  const [bootError, setBootError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  const bumpRefresh = () => setRefreshToken((n) => n + 1);

  const checkBackend = useCallback(async () => {
    setRetrying(true);
    try {
      const [, metaRes] = await Promise.all([api.getHealth(), api.getMeta()]);
      setApiHealthy(true);
      setBootError('');
      setMeta(metaRes);
      bumpRefresh();
    } catch (err) {
      setApiHealthy(false);
      setBootError(err.message);
    } finally {
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
    checkBackend();
  }, [checkBackend]);

  return (
    <AppShell header={{ height: 54 }} navbar={{ width: 214, breakpoint: 'sm' }} padding={0}>
      <AppShell.Header px="lg" className="sl-shell-header">
        <Group h="100%" justify="space-between">
          <BrandWordmark />

          <Group gap="sm">
            <span
              data-testid="api-health-badge"
              className="sl-status-pill sl-mono"
              style={{
                backgroundColor: apiHealthy ? 'var(--sl-positive-bg)' : 'var(--sl-danger-bg)',
                color: apiHealthy ? 'var(--sl-positive)' : 'var(--sl-danger)',
                fontSize: 11,
              }}
            >
              <span
                className="sl-status-dot"
                style={{
                  backgroundColor: apiHealthy ? 'var(--sl-positive)' : 'var(--sl-danger)',
                }}
              />
              {apiHealthy ? 'SQL API Online' : 'API Offline'}
            </span>

            <ActionIcon
              variant="subtle"
              color="gray"
              size="md"
              onClick={() => toggleColorScheme()}
              aria-label="Toggle color scheme"
            >
              {colorScheme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
            </ActionIcon>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar
        p="sm"
        className="sl-shell-nav"
        style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
      >
        <Stack gap={2} mt={4}>
          <Text className="sl-label" px={10} mb={6}>
            Workspace
          </Text>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                className="sl-nav-link"
                data-testid={`nav-${item.id}`}
                label={item.label}
                leftSection={<Icon size={16} stroke={1.75} />}
                active={activeTab === item.id}
                onClick={() => setActiveTab(item.id)}
              />
            );
          })}
        </Stack>

        <Box
          px={10}
          py={10}
          style={{ borderTop: '1px solid var(--sl-border)' }}
        >
          <Text fz={11} fw={600} c="dimmed">
            Studio Treasury
          </Text>
          <Text fz={11} c="dimmed" className="sl-mono" mt={2}>
            {meta.clients.length} accounts · {meta.staff.length} staff
          </Text>
        </Box>
      </AppShell.Navbar>

      <AppShell.Main className="sl-shell-main">
        <Box maw={1320} mx="auto" px={{ base: 'md', md: 32 }} py={{ base: 'md', md: 28 }}>
          {bootError && (
            <Alert color="red" variant="light" mb="lg" title="Backend API Unavailable">
              <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                <Text size="sm">
                  {bootError} — Start the API with{' '}
                  <Text span className="sl-mono" fw={600}>
                    dotnet run --urls http://localhost:5088
                  </Text>
                </Text>
                <Button
                  size="xs"
                  color="red"
                  leftSection={<IconRefresh size={14} />}
                  loading={retrying}
                  onClick={checkBackend}
                >
                  Retry
                </Button>
              </Group>
            </Alert>
          )}

          {activeTab === 'checkout' && (
            <CheckoutTerminal meta={meta} onSettlementPosted={bumpRefresh} />
          )}
          {activeTab === 'ledger' && (
            <LedgerInspector refreshToken={refreshToken} onLedgerChanged={bumpRefresh} />
          )}
          {activeTab === 'retainers' && (
            <RetainersPage meta={meta} refreshToken={refreshToken} />
          )}
          {activeTab === 'payouts' && <PayoutsPage refreshToken={refreshToken} />}
        </Box>
      </AppShell.Main>
    </AppShell>
  );
}