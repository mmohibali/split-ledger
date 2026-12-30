const BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const contentType = res.headers.get('content-type') || '';
  const body =
    contentType.includes('application/json') || contentType.includes('application/problem+json')
      ? await res.json()
      : null;

  if (!res.ok) {
    const message =
      body?.detail ||
      body?.title ||
      (body?.errors ? Object.values(body.errors).flat().join(' ') : null) ||
      `Request failed (${res.status})`;
    const error = new Error(message);
    error.status = res.status;
    error.sqlErrorCode = body?.sqlErrorCode ?? null;
    error.problem = body;
    throw error;
  }

  return body;
}

export const api = {
  getHealth: () => request('/health'),
  getMeta: () => request('/api/meta'),
  getSettlements: ({ status, clientId, search } = {}) => {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.set('status', status);
    if (clientId) params.set('clientId', String(clientId));
    if (search) params.set('search', search);
    const qs = params.toString();
    return request(`/api/settlements${qs ? `?${qs}` : ''}`);
  },
  getSettlementById: (id) => request(`/api/settlements/${id}`),
  postSettlement: (idempotencyKey, payload) =>
    request('/api/settlements', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
    }),
  voidSettlement: (id, reason) =>
    request(`/api/settlements/${id}/void`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getRetainers: (clientId) => {
    const qs = clientId ? `?clientId=${clientId}` : '';
    return request(`/api/retainers${qs}`);
  },
  getPayoutReport: (fromUtc, toUtc) => {
    const params = new URLSearchParams();
    if (fromUtc) params.set('fromUtc', fromUtc);
    if (toUtc) params.set('toUtc', toUtc);
    return request(`/api/reports/payouts?${params.toString()}`);
  },
};