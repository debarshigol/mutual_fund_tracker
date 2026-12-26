export type ProductType = 'mf_sip' | 'mf_lumpsum' | 'health_insurance' | 'life_insurance';

export const PRODUCT_LABELS: Record<ProductType, string> = {
  mf_sip: 'Mutual Fund (SIP)',
  mf_lumpsum: 'Lumpsum',
  health_insurance: 'Health Insurance',
  life_insurance: 'Life Insurance',
};

export const PRODUCT_TYPES: ProductType[] = [
  'mf_sip',
  'mf_lumpsum',
  'health_insurance',
  'life_insurance',
];

export interface AuthUser {
  id: string;
  user_id: string;
  full_name: string;
  phone?: string | null;
  role: 'admin' | 'worker';
}

export function getToken(): string | null {
  return localStorage.getItem('mf_tracker_token');
}

export function setToken(token: string) {
  localStorage.setItem('mf_tracker_token', token);
}

export function clearToken() {
  localStorage.removeItem('mf_tracker_token');
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }

  return data as T;
}

export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}

export function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}
