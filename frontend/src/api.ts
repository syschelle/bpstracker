import type { AirSensorCurrent, AirSensorSettings, CurrentValuesApiSettings, Device, OrtnetzSettings, OrtnetzStatus, FinanceSettings, KindleDisplaySettings, Language, LoginSecuritySettings, LoginSecurityUpdate, ClientIpDiagnostic, Measurement, NotificationSettings, HistorySeries, HistoryTotals, AnnualEnergyRow, AnnualTariffPeriod, PublicDashboardSettings, RetentionSettings, ResetValuesResponse, SimulationSettings, Summary, UiSettings, User } from './types';

type RuntimeConfig = {
  API_BASE_URL?: string;
  DEFAULT_LANGUAGE?: string;
};

export function getRuntimeConfig(): RuntimeConfig {
  return ((window as unknown as { __BPSTRACKER_CONFIG__?: RuntimeConfig }).__BPSTRACKER_CONFIG__) || {};
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '0.0.0.0';
}

function resolveApiBase(): string {
  const runtimeConfig = getRuntimeConfig();
  const configured = String(runtimeConfig.API_BASE_URL || import.meta.env.VITE_API_BASE_URL || '').trim();
  // Default/recommended mode: Same-Origin. The browser calls /api/... on the frontend host/port.
  // nginx inside the frontend container proxies /api/ to http://backend:8000.
  // This avoids localhost/LAN/CORS problems completely.
  if (!configured || ['auto', 'same-origin', 'relative'].includes(configured.toLowerCase())) {
    return '';
  }

  // Backwards compatibility: values like ":8000" or "localhost:8000" from older deployments
  // are treated as auto/same-origin instead of producing invalid URLs.
  if (configured.startsWith(':') || configured.includes('localhost') || configured.includes('127.0.0.1')) {
    const frontendHost = window.location.hostname;
    if (!isLoopbackHost(frontendHost)) return '';
  }

  try {
    const url = new URL(configured);
    const frontendHost = window.location.hostname;
    if (isLoopbackHost(url.hostname) && !isLoopbackHost(frontendHost)) return '';
    return configured.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

const API_BASE = resolveApiBase();

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function clearLegacyTokenStorage(): void {
  try {
    localStorage.removeItem('bpstracker-token');
  } catch {
    // ignore unavailable storage
  }
}

clearLegacyTokenStorage();

function historyQuery(hours: number): string {
  const end = new Date();
  const start = new Date(end.getTime() - hours * 60 * 60 * 1000);
  const limit = historyLimit(hours);
  return `start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}&limit=${limit}`;
}

function historyLimit(hours: number): number {
  if (hours <= 24) return 50000;
  if (hours <= 168) return 150000;
  return 300000;
}

export function getToken(): string | null {
  // Access tokens are stored in an HttpOnly cookie and are intentionally not readable by JavaScript.
  return null;
}

export function setToken(_token: string | null): void {
  // Kept as a compatibility shim for older call sites while clearing any pre-v0.7.3 localStorage JWT.
  clearLegacyTokenStorage();
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'include' });
  if (!response.ok) {
    let message = response.statusText;
    try {
      const data = await response.json();
      message = data.detail || message;
    } catch {
      // ignore
    }
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}


async function downloadRequest(path: string, options: RequestInit = {}): Promise<{ blob: Blob; filename?: string }> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'include' });
  if (!response.ok) {
    let message = response.statusText;
    try {
      const data = await response.json();
      message = data.detail || message;
    } catch {
      // ignore
    }
    throw new ApiError(response.status, message);
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return { blob: await response.blob(), filename: match?.[1] };
}

async function uploadBackup(file: File, password: string): Promise<{ ok: boolean; message: string; restart_recommended?: boolean }> {
  const form = new FormData();
  form.append('file', file);
  form.append('password', password);
  const response = await fetch(`${API_BASE}/api/backups/restore`, { method: 'POST', body: form, credentials: 'include' });
  if (!response.ok) {
    let message = response.statusText;
    try {
      const data = await response.json();
      message = data.detail || message;
    } catch {
      // ignore
    }
    throw new ApiError(response.status, message);
  }
  return response.json();
}
async function download(path: string): Promise<Blob> {
  const response = await fetch(`${API_BASE}${path}`, { credentials: 'include' });
  if (!response.ok) throw new ApiError(response.status, response.statusText);
  return response.blob();
}

export const api = {
  installStatus: () => request<{ install_required: boolean; default_language?: Language }>('/api/install/status'),
  installAdmin: (username: string, password: string, confirm_password: string, secret_key: string, language: Language) => request<{ ok: boolean }>('/api/install/admin', { method: 'POST', body: JSON.stringify({ username, password, confirm_password, secret_key, language }) }),
  login: (username: string, password: string) => request<{ access_token?: string; requires_2fa: boolean; challenge_token?: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  verify2fa: (challenge_token: string, code: string) => request<{ access_token?: string; requires_2fa?: boolean }>('/api/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ challenge_token, code }) }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  me: () => request<User>('/api/auth/me'),
  setup2fa: () => request<{ secret: string; provisioning_uri: string }>('/api/auth/2fa/setup', { method: 'POST' }),
  enable2fa: (code: string) => request<User & { recovery_codes?: string[] }>('/api/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) }),
  users: () => request<User[]>('/api/users'),
  updateUserCredentials: (role: 'admin' | 'viewer', payload: { username: string; password?: string | null }) => request<User>(`/api/users/${role}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  uiSettings: () => request<UiSettings>('/api/settings/ui'),
  updateUiSettings: (payload: UiSettings) => request<UiSettings>('/api/settings/ui', { method: 'PUT', body: JSON.stringify(payload) }),
  financeSettings: () => request<FinanceSettings>('/api/settings/finance'),
  updateFinanceSettings: (payload: FinanceSettings) => request<FinanceSettings>('/api/settings/finance', { method: 'PUT', body: JSON.stringify(payload) }),
  loginSecuritySettings: () => request<LoginSecuritySettings>('/api/settings/login-security'),
  updateLoginSecuritySettings: (payload: LoginSecurityUpdate) => request<LoginSecuritySettings>('/api/settings/login-security', { method: 'PUT', body: JSON.stringify(payload) }),
  loginSecurityClientInfo: () => request<ClientIpDiagnostic>('/api/settings/login-security/client-info'),
  notificationSettings: () => request<NotificationSettings>('/api/settings/notifications'),
  updateNotificationSettings: (payload: NotificationSettings) => request<NotificationSettings>('/api/settings/notifications', { method: 'PUT', body: JSON.stringify(payload) }),
  testNotification: () => request<{ ok: boolean; message: string }>('/api/settings/notifications/test', { method: 'POST' }),
  retentionSettings: () => request<RetentionSettings>('/api/settings/retention'),
  updateRetentionSettings: (payload: RetentionSettings) => request<RetentionSettings>('/api/settings/retention', { method: 'PUT', body: JSON.stringify(payload) }),
  kindleDisplaySettings: () => request<KindleDisplaySettings>('/api/settings/kindle-display'),
  updateKindleDisplaySettings: (payload: KindleDisplaySettings) => request<KindleDisplaySettings>('/api/settings/kindle-display', { method: 'PUT', body: JSON.stringify(payload) }),
  refreshKindleDisplay: () => request<Record<string, unknown>>('/api/kindle/refresh', { method: 'POST' }),
  publicDashboardSettings: () => request<PublicDashboardSettings>('/api/settings/public-dashboard'),
  updatePublicDashboardSettings: (settings: PublicDashboardSettings) => request<PublicDashboardSettings>('/api/settings/public-dashboard', { method: 'PUT', body: JSON.stringify(settings) }),
  currentValuesApiSettings: () => request<CurrentValuesApiSettings>('/api/settings/current-values-api'),
  updateCurrentValuesApiSettings: (payload: CurrentValuesApiSettings) => request<CurrentValuesApiSettings>('/api/settings/current-values-api', { method: 'PUT', body: JSON.stringify(payload) }),
  ortnetzSettings: () => request<OrtnetzSettings>('/api/settings/ortnetz'),
  updateOrtnetzSettings: (payload: OrtnetzSettings) => request<OrtnetzSettings>('/api/settings/ortnetz', { method: 'PUT', body: JSON.stringify(payload) }),
  ortnetzStatus: () => request<OrtnetzStatus>('/api/settings/ortnetz/status'),
  simulationSettings: () => request<SimulationSettings>('/api/settings/simulation'),
  updateSimulationSettings: (payload: SimulationSettings) => request<SimulationSettings>('/api/settings/simulation', { method: 'PUT', body: JSON.stringify(payload) }),
  airSensorSettings: () => request<AirSensorSettings>('/api/settings/air-sensor'),
  updateAirSensorSettings: (payload: AirSensorSettings) => request<AirSensorSettings>('/api/settings/air-sensor', { method: 'PUT', body: JSON.stringify(payload) }),
  airSensorCurrent: () => request<AirSensorCurrent>('/api/settings/air-sensor/current'),
  devices: () => request<Device[]>('/api/devices'),
  createDevice: (payload: Partial<Device> & { password?: string | null }) => request<Device>('/api/devices', { method: 'POST', body: JSON.stringify(payload) }),
  updateDevice: (id: number, payload: Partial<Device> & { password?: string | null; clear_password?: boolean }) => request<Device>(`/api/devices/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteDevice: (id: number) => request<{ ok: boolean }>(`/api/devices/${id}`, { method: 'DELETE' }),
  testDevice: (id: number) => request<{ ok: boolean; message: string; detected_type?: string; generation?: string; model?: string; raw?: unknown }>(`/api/devices/${id}/test`, { method: 'POST' }),
  pollNow: (id: number) => request<Device>(`/api/devices/${id}/poll`, { method: 'POST' }),
  latest: () => request<Measurement[]>('/api/measurements/latest'),
  summary: () => request<Summary>('/api/measurements/summary'),
  publicSummary: () => request<Summary>('/api/measurements/public/summary'),
  publicAirSensorCurrent: () => request<AirSensorCurrent>('/api/settings/public/air-sensor/current'),
  currentValues: () => request<Record<string, unknown>>('/api/current-values'),
  annualOverview: () => request<AnnualEnergyRow[]>('/api/annual'),
  recalculateAnnual: (year: number) => request<AnnualEnergyRow>(`/api/annual/${year}/recalculate`, { method: 'POST' }),
  annualTariffs: () => request<AnnualTariffPeriod[]>('/api/annual/tariffs'),
  saveAnnualTariff: (date: string, rate: number, monthlyFee: number) => request<AnnualTariffPeriod>(`/api/annual/tariffs/${encodeURIComponent(date)}`, { method: 'PUT', body: JSON.stringify({ price_per_kwh: rate, monthly_base_fee: monthlyFee }) }),
  deleteAnnualTariff: (date: string) => request<{ ok: boolean }>(`/api/annual/tariffs/${encodeURIComponent(date)}`, { method: 'DELETE' }),
  exportAnnualCsv: () => download('/api/annual/export.csv'),
  history: (hours: number) => request<Measurement[]>(`/api/measurements/history?${historyQuery(hours)}`),
  historyTotals: (hours: number) => request<HistoryTotals>(`/api/measurements/history/totals?${historyQuery(hours)}`),
  historySeries: (hours: number) => request<HistorySeries>(`/api/measurements/history/series?${historyQuery(hours)}`),
  exportCsv: () => download('/api/measurements/export.csv'),
  createBackupDownload: (password: string, confirm_password: string) => downloadRequest('/api/backups/create-download', { method: 'POST', body: JSON.stringify({ password, confirm_password }) }),
  restoreBackup: (file: File, password: string) => uploadBackup(file, password),
  resetValues: (confirmation: string) => request<ResetValuesResponse>('/api/maintenance/reset-values', { method: 'POST', body: JSON.stringify({ confirmation }) }),
  kindlePreviewUrl: () => `${API_BASE}/api/kindle/display.png`
};
