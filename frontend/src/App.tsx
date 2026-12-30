import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Activity, CalendarDays, Euro, Gauge, Globe2, HelpCircle, History, LogOut, Menu, Moon, Plus, RefreshCcw, Settings, ShieldCheck, Sun, Droplets, Thermometer, Trash2, UserCog, Wind, Zap } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, getRuntimeConfig, setToken } from './api';
import packageJson from '../package.json';
import type { AirSensorCurrent, AirSensorSettings, CurrencyCode, CurrentValuesApiSettings, Device, DevicePurpose, OrtnetzSettings, OrtnetzStatus, DeviceType, FinanceSettings, KindleDisplaySettings, LoginSecuritySettings, ClientIpDiagnostic, Measurement, HistoryTotals, AnnualEnergyRow, AnnualTariffPeriod, NotificationSettings, PublicDashboardSettings, RetentionSettings, SimulationSettings, Summary, UiSettings, User } from './types';
import { availableLanguages, DEFAULT_LANGUAGE, helpFileForLanguage, isSupportedLanguage, languageMeta, languageOptionLabel, localeForLanguage, nextLanguage, normalizeLanguage, translate } from './i18n';
import type { Language, TranslationKey } from './i18n';

type Tab = 'dashboard' | 'history' | 'annual' | 'setup' | 'help';
type Translator = (key: TranslationKey, vars?: Record<string, string | number>) => string;
type Theme = 'light' | 'dark';

const APP_VERSION = `v${packageJson.version}`;

type I18nContextValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translator;
};

const I18nContext = createContext<I18nContextValue | null>(null);

function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('I18nContext is missing');
  return value;
}

function readRuntimeDefaultLanguage(): Language {
  return normalizeLanguage(String(getRuntimeConfig().DEFAULT_LANGUAGE || '').trim().toLowerCase(), DEFAULT_LANGUAGE);
}

function readStoredLanguage(): Language {
  const value = readCookie('bpstracker-language') || localStorage.getItem('bpstracker-language');
  return normalizeLanguage(value, readRuntimeDefaultLanguage());
}

function hasStoredLanguage(): boolean {
  const value = readCookie('bpstracker-language') || localStorage.getItem('bpstracker-language');
  return isSupportedLanguage(value);
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const found = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(prefix));
  return found ? decodeURIComponent(found.slice(prefix.length)) : null;
}

function writeCookie(name: string, value: string, maxAgeDays = 365): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Max-Age=${maxAgeDays * 24 * 60 * 60}; Path=/; SameSite=Lax`;
}

function readStoredTheme(): Theme {
  const value = readCookie('bpstracker-theme') || localStorage.getItem('bpstracker-theme');
  if (value === 'dark' || value === 'light') return value;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

function localeFor(language: Language): string {
  return localeForLanguage(language);
}

type DeviceForm = {
  name: string;
  device_type: DeviceType;
  purpose: DevicePurpose;
  host: string;
  username: string;
  password: string;
  is_active: boolean;
  poll_interval_seconds: number;
  channel: number | '';
};

const emptyDevice: DeviceForm = {
  name: '',
  device_type: 'auto',
  purpose: 'auto',
  host: '',
  username: '',
  password: '',
  is_active: true,
  poll_interval_seconds: 30,
  channel: ''
};

function deviceToForm(device: Device): DeviceForm {
  return {
    name: device.name,
    device_type: device.device_type,
    purpose: device.purpose || 'auto',
    host: device.host,
    username: device.username || '',
    password: '',
    is_active: device.is_active,
    poll_interval_seconds: device.poll_interval_seconds,
    channel: device.channel ?? ''
  };
}

function devicePayloadFromForm(form: DeviceForm) {
  return {
    name: form.name.trim(),
    device_type: form.device_type,
    purpose: form.purpose,
    host: form.host.trim(),
    username: form.username.trim() || null,
    password: form.password.trim() || null,
    is_active: form.is_active,
    poll_interval_seconds: Number(form.poll_interval_seconds) || 30,
    channel: form.channel === '' ? null : Number(form.channel)
  };
}

function fmtW(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined) return translate(language, 'none');
  const absValue = Math.abs(value);
  if (absValue >= 1000) {
    return `${(value / 1000).toLocaleString(localeFor(language), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kW`;
  }
  return `${value.toLocaleString(localeFor(language), { maximumFractionDigits: 0 })} W`;
}

function fmtHistoryW(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return translate(language, 'none');
  return `${value.toLocaleString(localeFor(language), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} W`;
}

function roundHistoryW(value?: number | null): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.round(value * 10) / 10;
}

function fmtKwh(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined) return translate(language, 'none');
  return `${value.toLocaleString(localeFor(language), { maximumFractionDigits: 2 })} kWh`;
}

function sumKwhValues(...values: Array<number | null | undefined>): number | null {
  const configuredValues = values.filter((value): value is number => value !== null && value !== undefined);
  if (!configuredValues.length) return null;
  return configuredValues.reduce((sum, value) => sum + value, 0);
}

function fmtBytes(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined) return translate(language, 'none');
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toLocaleString(localeFor(language), { maximumFractionDigits: index === 0 ? 0 : 1 })} ${units[index]}`;
}

function fmtDate(value?: string | null, language: Language = 'de'): string {
  if (!value) return translate(language, 'none');
  return new Date(value).toLocaleString(localeFor(language));
}

function normalizeCurrency(currency?: string | null): CurrencyCode {
  return currency === 'USD' || currency === 'GBP' || currency === 'EUR' ? currency : 'EUR';
}

function currencySymbol(currency?: string | null): string {
  const code = normalizeCurrency(currency);
  return code === 'USD' ? '$' : code === 'GBP' ? '£' : '€';
}

function fmtCurrency(value?: number | null, language: Language = 'de', currency?: string | null): string {
  if (value === null || value === undefined) return translate(language, 'none');
  return `${value.toLocaleString(localeFor(language), { style: 'currency', currency: normalizeCurrency(currency), maximumFractionDigits: 2 })}`;
}

function fmtPercent(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined) return translate(language, 'none');
  return `${value.toLocaleString(localeFor(language), { maximumFractionDigits: 1 })} %`;
}

function fmtTemperature(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined) return translate(language, 'none');
  return `${value.toLocaleString(localeFor(language), { maximumFractionDigits: 1 })} °C`;
}

function fmtMicrograms(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined) return translate(language, 'none');
  return `${value.toLocaleString(localeFor(language), { maximumFractionDigits: 2 })} µg/m³`;
}

function fmtHpa(value?: number | null, language: Language = 'de'): string {
  if (value === null || value === undefined) return translate(language, 'none');
  return `${value.toLocaleString(localeFor(language), { maximumFractionDigits: 1 })} hPa`;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}


type AchievementMetric = 'system_online' | 'solar_total_kwh' | 'savings_total_eur' | 'breakeven_progress_percent';

type AchievementDefinition = {
  id: string;
  metric: AchievementMetric;
  threshold: number;
  translationKey: TranslationKey;
  image: string;
};

const ACHIEVEMENTS: AchievementDefinition[] = [
  { id: 'go-live', image: '/achievement-badges/go-live.svg', metric: 'system_online', threshold: 1, translationKey: 'achievementGoLive' },
  { id: 'first-solar', image: '/achievement-badges/first-solar.svg', metric: 'solar_total_kwh', threshold: 0, translationKey: 'achievementFirstSolar' },
  { id: 'coffee', image: '/achievement-badges/coffee.svg', metric: 'savings_total_eur', threshold: 3, translationKey: 'achievementCoffee' },
  { id: 'cake', image: '/achievement-badges/cake.svg', metric: 'savings_total_eur', threshold: 8, translationKey: 'achievementCake' },
  { id: 'pizza', image: '/achievement-badges/pizza.svg', metric: 'savings_total_eur', threshold: 15, translationKey: 'achievementPizza' },
  { id: 'movie', image: '/achievement-badges/movie.svg', metric: 'savings_total_eur', threshold: 25, translationKey: 'achievementMovie' },
  { id: 'plant', image: '/achievement-badges/plant.svg', metric: 'savings_total_eur', threshold: 40, translationKey: 'achievementPlant' },
  { id: 'gadget', image: '/achievement-badges/gadget.svg', metric: 'savings_total_eur', threshold: 75, translationKey: 'achievementGadget' },
  { id: 'dinner', image: '/achievement-badges/dinner.svg', metric: 'savings_total_eur', threshold: 120, translationKey: 'achievementDinner' },
  { id: 'amortization-25', image: '/achievement-badges/amortization-25.svg', metric: 'breakeven_progress_percent', threshold: 25, translationKey: 'achievementAmortization25' },
  { id: 'amortization-50', image: '/achievement-badges/amortization-50.svg', metric: 'breakeven_progress_percent', threshold: 50, translationKey: 'achievementAmortization50' },
  { id: 'amortization-75', image: '/achievement-badges/amortization-75.svg', metric: 'breakeven_progress_percent', threshold: 75, translationKey: 'achievementAmortization75' },
  { id: 'amortization-100', image: '/achievement-badges/amortization-100.svg', metric: 'breakeven_progress_percent', threshold: 100, translationKey: 'achievementAmortization100' },
];

const ACHIEVEMENT_VISIBLE_DAYS = 7;
const ACHIEVEMENT_STORAGE_KEY = 'bpstracker-achievements';

type StoredAchievement = {
  id: string;
  unlockedAt: string;
};

type AchievementInput = {
  systemOnline?: boolean;
  totalSavings?: number | null;
  totalSolarKwh?: number | null;
  breakevenProgressPercent?: number | null;
};

function readStoredAchievements(): StoredAchievement[] {
  try {
    const raw = localStorage.getItem(ACHIEVEMENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(item => typeof item?.id === 'string' && typeof item?.unlockedAt === 'string') : [];
  } catch {
    return [];
  }
}

function writeStoredAchievements(items: StoredAchievement[]): void {
  localStorage.setItem(ACHIEVEMENT_STORAGE_KEY, JSON.stringify(items));
}

function achievementMetricReached(achievement: AchievementDefinition, input: AchievementInput): boolean {
  switch (achievement.metric) {
    case 'system_online':
      return input.systemOnline === true;
    case 'solar_total_kwh':
      // Das erste Solar-Badge darf erst erscheinen, wenn das konfigurierte Balkonkraftwerk
      // tatsächlich Solarenergie geliefert hat. Ein frisches System mit 0 kWh bekommt nur GoLive.
      return typeof input.totalSolarKwh === 'number' && Number.isFinite(input.totalSolarKwh) && input.totalSolarKwh > achievement.threshold;
    case 'savings_total_eur':
      return typeof input.totalSavings === 'number' && Number.isFinite(input.totalSavings) && input.totalSavings >= achievement.threshold;
    case 'breakeven_progress_percent':
      return typeof input.breakevenProgressPercent === 'number' && Number.isFinite(input.breakevenProgressPercent) && input.breakevenProgressPercent >= achievement.threshold;
  }
}

function updateAchievements(input: AchievementInput): StoredAchievement[] {
  const now = new Date();
  const existing = readStoredAchievements();
  const byId = new Map(existing.map(item => [item.id, item]));
  for (const achievement of ACHIEVEMENTS) {
    if (!byId.has(achievement.id) && achievementMetricReached(achievement, input)) {
      byId.set(achievement.id, { id: achievement.id, unlockedAt: now.toISOString() });
    }
  }
  const next = Array.from(byId.values()).filter(item => {
    const unlocked = new Date(item.unlockedAt).getTime();
    return Number.isFinite(unlocked) && now.getTime() - unlocked <= ACHIEVEMENT_VISIBLE_DAYS * 24 * 60 * 60 * 1000;
  });
  writeStoredAchievements(next);
  return next;
}

function achievementDefinition(id: string): AchievementDefinition | undefined {
  return ACHIEVEMENTS.find(achievement => achievement.id === id);
}


function fmtDays(value: number | null | undefined, language: Language, t: Translator): string {
  if (value === null || value === undefined) return translate(language, 'none');
  if (value <= 0) return t('reached');
  if (value < 1) return t('lessThanOneDay');
  if (value < 60) return `${value.toLocaleString(localeFor(language), { maximumFractionDigits: 0 })} ${t('days')}`;
  const months = value / 30.4375;
  if (months < 24) return `${months.toLocaleString(localeFor(language), { maximumFractionDigits: 1 })} ${t('months')}`;
  const years = value / 365.25;
  return `${years.toLocaleString(localeFor(language), { maximumFractionDigits: 1 })} ${t('years')}`;
}

function isAdmin(user: User | null): boolean {
  return user?.role === 'admin';
}

function SimulationBanner() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(false);

  async function load() {
    try {
      const settings = await api.simulationSettings();
      setEnabled(settings.enabled);
    } catch {
      setEnabled(false);
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, []);

  if (!enabled) return null;
  return <div className="simulation-banner">{t('matrixBanner')}</div>;
}

export default function App() {
  const isPublicDashboardRoute = typeof window !== 'undefined' && window.location.pathname.replace(/\/$/, '') === '/public/dashboard';
  const [language, setLanguageState] = useState<Language>(readStoredLanguage);
  const [theme, setTheme] = useState<Theme>(readStoredTheme);
  const [user, setUser] = useState<User | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [installRequired, setInstallRequired] = useState<boolean | null>(null);
  const [installUsername, setInstallUsername] = useState('');
  const [installPassword, setInstallPassword] = useState('');
  const [installPasswordConfirm, setInstallPasswordConfirm] = useState('');
  const [installSecretKey, setInstallSecretKey] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);

  const setLanguage = useCallback((nextLanguage: Language) => {
    const normalizedLanguage = normalizeLanguage(nextLanguage, readRuntimeDefaultLanguage());
    setLanguageState(normalizedLanguage);
    localStorage.setItem('bpstracker-language', normalizedLanguage);
    writeCookie('bpstracker-language', normalizedLanguage);
    document.documentElement.lang = normalizedLanguage;
  }, []);

  const t = useCallback<Translator>((key, vars) => translate(language, key, vars), [language]);
  const i18n = useMemo<I18nContextValue>(() => ({ language, setLanguage, t }), [language, setLanguage, t]);

  if (isPublicDashboardRoute) {
    return (
      <I18nContext.Provider value={i18n}>
        <div className="public-dashboard-page public-dashboard-page-meter-only">
          <PublicDashboard />
        </div>
      </I18nContext.Provider>
    );
  }

  const toggleTheme = useCallback(() => {
    setTheme(current => current === 'dark' ? 'light' : 'dark');
  }, []);

  const loadCurrentUserAndLanguage = useCallback(async () => {
    const [currentUser, ui] = await Promise.all([api.me(), api.uiSettings().catch(() => null)]);
    setUser(currentUser);
    const cookieLanguage = readCookie('bpstracker-language');
    if (isSupportedLanguage(cookieLanguage)) {
      setLanguage(cookieLanguage);
    } else if (ui?.language) {
      setLanguage(ui.language);
    }
  }, [setLanguage]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('bpstracker-theme', theme);
    writeCookie('bpstracker-theme', theme);
  }, [theme]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 980px)');
    const handleResponsiveMenu = (event: MediaQueryListEvent | MediaQueryList) => {
      if (event.matches) setMenuOpen(false);
    };

    handleResponsiveMenu(mediaQuery);
    mediaQuery.addEventListener('change', handleResponsiveMenu);
    return () => mediaQuery.removeEventListener('change', handleResponsiveMenu);
  }, []);

  useEffect(() => {
    localStorage.setItem('bpstracker-menu-open', String(menuOpen));
  }, [menuOpen]);

  useEffect(() => {
    api.installStatus()
      .then(status => {
        setInstallRequired(status.install_required);
        if (status.install_required) {
          if (!hasStoredLanguage() && status.default_language) {
            setLanguage(status.default_language);
          }
          setToken(null);
          setUser(null);
          setAuthChecked(true);
        }
      })
      .catch(() => setInstallRequired(false));
  }, []);

  useEffect(() => {
    if (installRequired !== false) return;
    setAuthChecked(false);
    loadCurrentUserAndLanguage()
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, [installRequired, loadCurrentUserAndLanguage]);

  useEffect(() => {
    if (!isAdmin(user) && tab === 'setup') setTab('dashboard');
  }, [tab, user]);

  async function handleInstall() {
    setError(null);
    setInfo(null);
    if (installPassword !== installPasswordConfirm) {
      setError(t('installPasswordMismatch'));
      return;
    }
    if (!installSecretKey.trim()) {
      setError(t('installSecretKeyRequired'));
      return;
    }
    setLoading(true);
    try {
      await api.installAdmin(installUsername, installPassword, installPasswordConfirm, installSecretKey.trim(), language);
      setInstallRequired(false);
      setLoginUsername(installUsername);
      setLoginPassword('');
      setInstallPassword('');
      setInstallPasswordConfirm('');
      setInstallSecretKey('');
      setInfo(t('installCompleteLoginNow'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('installFailed'));
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin() {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const response = await api.login(loginUsername, loginPassword);
      if (response.requires_2fa && response.challenge_token) {
        setChallenge(response.challenge_token);
      } else {
        setToken(null);
        await loadCurrentUserAndLanguage();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('loginFailed'));
    } finally {
      setLoading(false);
    }
  }

  async function handle2faVerify() {
    if (!challenge) return;
    setError(null);
    setLoading(true);
    try {
      await api.verify2fa(challenge, twoFaCode);
      setToken(null);
      await loadCurrentUserAndLanguage();
      setChallenge(null);
      setTwoFaCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('twoFaFailed'));
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    void api.logout().catch(() => undefined);
    setToken(null);
    setUser(null);
    setChallenge(null);
    setLoginPassword('');
    setInfo(null);
    setMenuOpen(false);
  }

  function goTo(nextTab: Tab) {
    setTab(nextTab);
    setMenuOpen(false);
  }

  const showInitialAuthCheck = installRequired === null || (installRequired === false && !user && !authChecked);

  return (
    <I18nContext.Provider value={i18n}>
      {showInitialAuthCheck ? (
        <main className="login-page">
          <section className="login-card">
            <div className="login-top">
              <div>
                <div className="brand"><Zap /> BPSTracker</div>
                <div className="brand-subtitle">{t('checkingSession')} · <span className="app-version">{APP_VERSION}</span></div>
              </div>
              <button className="icon-button theme-toggle" onClick={toggleTheme} aria-label={t('toggleTheme')} title={theme === 'dark' ? t('themeLight') : t('themeDark')}>
                {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
              </button>
            </div>
            <h1>{t('wait')}</h1>
            <p className="hint">{t('checkingSession')}</p>
          </section>
        </main>
      ) : !user ? (
        <main className="login-page">
          <section className="login-card">
            <div className="login-top">
              <div>
                <div className="brand"><Zap /> BPSTracker</div>
                <div className="brand-subtitle">{t('appSubtitle')} · <span className="app-version">{APP_VERSION}</span></div>
              </div>
              <button className="icon-button theme-toggle" onClick={toggleTheme} aria-label={t('toggleTheme')} title={theme === 'dark' ? t('themeLight') : t('themeDark')}>
                {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
              </button>
            </div>
            {installRequired === null ? (
              <>
                <h1>{t('wait')}</h1>
              </>
            ) : installRequired ? (
              <>
                <h1>{t('installTitle')}</h1>
                {error && <div className="error">{error}</div>}
                <p className="hint">{t('installHint')}</p>
                <label>{t('installLanguage')}
                  <select value={language} onChange={e => setLanguage(e.target.value)}>
                    {availableLanguages.map(option => <option key={option.code} value={option.code}>{languageOptionLabel(option)}</option>)}
                  </select>
                </label>
                <label>{t('installSecretKey')}<input type="password" value={installSecretKey} onChange={e => setInstallSecretKey(e.target.value)} /></label>
                <p className="hint">{t('installSecretKeyHint')}</p>
                <label>{t('username')}<input autoFocus value={installUsername} onChange={e => setInstallUsername(e.target.value)} /></label>
                <label>{t('password')}<input type="password" value={installPassword} onChange={e => setInstallPassword(e.target.value)} /></label>
                <label>{t('confirmPassword')}<input type="password" value={installPasswordConfirm} onChange={e => setInstallPasswordConfirm(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void handleInstall(); }} /></label>
                <button onClick={handleInstall} disabled={loading}>{loading ? t('wait') : t('installButton')}</button>
              </>
            ) : (
              <>
                <h1>{t('loginTitle')}</h1>
                {error && <div className="error">{error}</div>}
                {info && <div className="info">{info}</div>}
                {!challenge ? (
                  <>
                    <label>{t('username')}<input autoFocus value={loginUsername} onChange={e => setLoginUsername(e.target.value)} /></label>
                    <label>{t('password')}<input type="password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void handleLogin(); }} /></label>
                    <button onClick={handleLogin} disabled={loading}>{loading ? t('wait') : t('loginButton')}</button>
                    <p className="hint">{t('loginHint')}</p>
                  </>
                ) : (
                  <>
                    <label>{t('twoFaCodeOrRecovery')}<input autoFocus value={twoFaCode} onChange={e => setTwoFaCode(e.target.value)} placeholder={t('twoFaPlaceholder')} onKeyDown={e => { if (e.key === 'Enter') void handle2faVerify(); }} /></label>
                    <button onClick={handle2faVerify} disabled={loading}>{t('confirm2fa')}</button>
                  </>
                )}
              </>
            )}
          </section>
        </main>
      ) : (
        <main className={`app-shell ${menuOpen ? 'menu-open' : 'menu-closed'}`}>
          {menuOpen && <button className="menu-backdrop" aria-label={t('hideMenu')} onClick={() => setMenuOpen(false)} />}
          <aside className="side-nav" aria-hidden={!menuOpen}>
            <button className={tab === 'dashboard' ? 'active' : ''} onClick={() => goTo('dashboard')}><Activity /> {t('dashboard')}</button>
            <button className={tab === 'history' ? 'active' : ''} onClick={() => goTo('history')}><History /> {t('history')}</button>
            <button className={tab === 'annual' ? 'active' : ''} onClick={() => goTo('annual')}><CalendarDays /> {t('annualOverview')}</button>
            {isAdmin(user) && <button className={tab === 'setup' ? 'active' : ''} onClick={() => goTo('setup')}><Settings /> {t('setup')}</button>}
            <button className={tab === 'help' ? 'active' : ''} onClick={() => goTo('help')}><HelpCircle /> {t('help')}</button>
            <button onClick={logout}><LogOut /> {t('logout')}</button>
            <div className="side-nav-version">BPSTracker {APP_VERSION}</div>
          </aside>
          <section className="content">
            <header>
              <div className="header-title">
                <button className="icon-button menu-toggle" onClick={() => setMenuOpen(open => !open)} aria-label={menuOpen ? t('hideMenu') : t('showMenu')} title={menuOpen ? t('hideMenu') : t('showMenu')}>
                  <Menu size={22} />
                </button>
                <div className="header-meta">
                  <h1>{tabTitle(tab, t)}</h1>
                  <p>{user.username} · {user.role === 'admin' ? t('roleAdmin') : t('roleViewer')}</p>
                </div>
              </div>
              <div className="header-actions">
                <OrtnetzHeaderStatus />
                <AchievementHeader />
                <AirSensorHeader />
                <button
                  className="language-switch"
                  onClick={() => setLanguage(nextLanguage(language))}
                  aria-label={t('switchLanguage')}
                  title={t('switchLanguage')}
                >
                  {languageMeta(nextLanguage(language)).shortName}
                </button>
                <button className="icon-button theme-toggle" onClick={toggleTheme} aria-label={t('toggleTheme')} title={theme === 'dark' ? t('themeLight') : t('themeDark')}>
                  {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
                </button>
                <div className="header-brand">
                  <div className="brand" title={t('appSubtitle')} aria-label={`BPSTracker · ${t('appSubtitle')}`}><Zap /> BPSTracker</div>
                  <div className="brand-subtitle"><span className="app-version">{APP_VERSION}</span></div>
                </div>
              </div>
            </header>
            <SimulationBanner />
            {tab === 'dashboard' && <Dashboard />}
            {tab === 'history' && <HistoryView />}
            {tab === 'annual' && <AnnualView isAdmin={isAdmin(user)} />}
            {tab === 'setup' && isAdmin(user) && <SetupView currentUser={user} onCurrentUserChange={setUser} />}
            {tab === 'help' && <HelpView />}
          </section>
        </main>
      )}
    </I18nContext.Provider>
  );
}


function AchievementHeader() {
  const { t } = useI18n();
  const [achievement, setAchievement] = useState<StoredAchievement | null>(null);

  async function load() {
    try {
      const summary = await api.summary();
      const visible = updateAchievements({
        systemOnline: true,
        totalSavings: summary.savings_total_eur,
        totalSolarKwh: summary.solar_total_kwh,
        breakevenProgressPercent: summary.breakeven_progress_percent,
      });
      setAchievement(visible.length ? visible[visible.length - 1] : null);
    } catch {
      const visible = updateAchievements({ systemOnline: false });
      setAchievement(visible.length ? visible[visible.length - 1] : null);
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (!achievement) return null;
  const definition = achievementDefinition(achievement.id);
  if (!definition) return null;

  const achievementText = t(definition.translationKey);

  return (
    <div className="achievement-header-widget" title={achievementText} aria-label={achievementText}>
      <img src={definition.image} alt="" aria-hidden="true" />
    </div>
  );
}

function AirSensorHeader() {
  const { language, t } = useI18n();
  const [sensor, setSensor] = useState<AirSensorCurrent | null>(null);

  async function load() {
    try {
      const data = await api.airSensorCurrent();
      setSensor(data);
    } catch {
      setSensor(null);
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (!sensor?.enabled || !sensor.configured) return null;
  const weatherUndergroundStatus = sensor.weather_underground_last_response
    || (sensor.weather_underground_last_status ? `HTTP ${sensor.weather_underground_last_status}` : null);
  const weatherUndergroundDate = sensor.weather_underground_last_at ? fmtDate(sensor.weather_underground_last_at, language) : null;
  const weatherUndergroundTitle = sensor.weather_underground_last_at
    ? `${weatherUndergroundStatus || 'Weather Underground'} · ${fmtDate(sensor.weather_underground_last_at, language)}`
    : (weatherUndergroundStatus || 'Weather Underground');
  const displayPressure = sensor.pressure_sea_level_hpa ?? sensor.pressure_hpa;

  return (
    <div className={sensor.ok ? 'air-header-widget' : 'air-header-widget offline'} title={sensor.ok ? t('airSensorSettings') : (sensor.last_error || t('offline'))}>
      <span className="air-header-item" title={t('temperature')} aria-label={`${t('temperature')}: ${fmtTemperature(sensor.temperature_c, language)}`}><Thermometer size={17} /><strong className="air-header-value">{fmtTemperature(sensor.temperature_c, language)}</strong></span>
      <span className="air-header-item" title={t('humidity')} aria-label={`${t('humidity')}: ${fmtPercent(sensor.humidity_percent, language)}`}><Droplets size={17} /><strong className="air-header-value">{fmtPercent(sensor.humidity_percent, language)}</strong></span>
      <span className="air-header-item" title={t('dewPoint')} aria-label={`${t('dewPoint')}: ${fmtTemperature(sensor.dew_point_c, language)}`}><Thermometer size={17} /><span className="air-particle-size">DP</span><strong className="air-header-value">{fmtTemperature(sensor.dew_point_c, language)}</strong></span>
      <span className="air-header-item" title={t('pressure')} aria-label={`${t('pressure')}: ${fmtHpa(displayPressure, language)}`}><Gauge size={17} /><strong className="air-header-value">{fmtHpa(displayPressure, language)}</strong></span>
      <span className="air-header-item" title="PM10" aria-label={`PM10: ${fmtMicrograms(sensor.sds_p1, language)}`}><Wind size={17} /><span className="air-particle-size">10</span><strong className="air-header-value">{fmtMicrograms(sensor.sds_p1, language)}</strong></span>
      <span className="air-header-item" title="PM2.5" aria-label={`PM2.5: ${fmtMicrograms(sensor.sds_p2, language)}`}><Wind size={17} /><span className="air-particle-size">2.5</span><strong className="air-header-value">{fmtMicrograms(sensor.sds_p2, language)}</strong></span>
      {weatherUndergroundStatus && (
        <span className={`air-header-wu ${sensor.weather_underground_last_ok ? 'ok' : 'error'}`} title={weatherUndergroundTitle} aria-label={weatherUndergroundTitle}>
          WU: {weatherUndergroundDate ? `${weatherUndergroundDate} · ` : ''}{sensor.weather_underground_last_status ? `${sensor.weather_underground_last_status} ` : ''}{weatherUndergroundStatus}
        </span>
      )}
    </div>
  );
}

function tabTitle(tab: Tab, t: Translator): string {
  return {
    dashboard: t('dashboard'),
    history: t('history'),
    annual: t('annualOverview'),
    setup: t('setup'),
    help: t('help')
  }[tab];
}


function AnnualView({ isAdmin: canRecalculate }: { isAdmin: boolean }) {
  const { t, language } = useI18n();
  const [rows, setRows] = useState<AnnualEnergyRow[]>([]);
  const [tariffs, setTariffs] = useState<AnnualTariffPeriod[]>([]);
  const [effectiveDate, setEffectiveDate] = useState(`${new Date().getFullYear()}-01-01`);
  const [rate, setRate] = useState('0.30');
  const [monthlyFee, setMonthlyFee] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try { setError(null); const [annualRows, rateHistory] = await Promise.all([api.annualOverview(), api.annualTariffs()]); setRows(annualRows); setTariffs(rateHistory); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const fmtEnergy = (n: number) => fmtKwh(n, language);
  const fmtMoney = (n: number, currency: string) => new Intl.NumberFormat(localeFor(language), { style: 'currency', currency: currency || 'EUR' }).format(n);
  const recalculate = async (year: number) => {
    if (!window.confirm(t('annualRecalculateConfirm'))) return;
    setBusy(true);
    try { await api.recalculateAnnual(year); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  const addTariff = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) || !Number.isFinite(Number(rate)) || Number(rate) < 0 || !Number.isFinite(Number(monthlyFee)) || Number(monthlyFee) < 0) {
      setError(t('annualInvalidTariff')); return;
    }
    setBusy(true);
    try { await api.saveAnnualTariff(effectiveDate, Number(rate), Number(monthlyFee)); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  const removeTariff = async (date: string) => {
    if (!window.confirm(t('annualDeleteTariffConfirm'))) return;
    setBusy(true);
    try { await api.deleteAnnualTariff(date); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  const downloadCsv = async () => {
    setBusy(true);
    try {
      const blob = await api.exportAnnualCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'bpstracker-annual.csv'; a.click();
      URL.revokeObjectURL(url);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  return <section className="annual-overview">
    <div className="annual-heading"><div><h2>{t('annualOverview')}</h2><p className="hint">{t('annualDescription')}</p></div>
      <div className="annual-actions"><button onClick={() => void refresh()} disabled={busy}><RefreshCcw size={16}/> {t('annualRefresh')}</button>
      <button onClick={() => void downloadCsv()} disabled={busy}><History size={16}/> CSV</button></div>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="annual-table-scroll"><table className="annual-table"><thead><tr>
      <th>{t('annualYear')}</th><th>{t('annualConsumption')}</th><th>{t('annualSolar')}</th>
      <th>{t('annualCost')}</th><th>{t('annualSavings')}</th><th>{t('annualStatus')}</th>{canRecalculate && <th>{t('annualAction')}</th>}
    </tr></thead><tbody>
      {rows.map(row => <tr key={row.year}>
        <td><strong>{row.year}</strong></td><td>{fmtEnergy(row.consumption_kwh)}</td><td>{fmtEnergy(row.solar_kwh)}</td>
        <td>{fmtMoney(row.electricity_cost, row.currency_code)}</td><td>{fmtMoney(row.solar_savings, row.currency_code)}</td>
        <td>{row.finalized ? t('annualFinal') : t('annualProvisional')}{row.pricing_estimated ? ` · ${t('annualEstimated')}` : ''}<small className="annual-coverage">{row.covered_days} {t('annualMeasuredDays')}</small></td>
        {canRecalculate && <td>{row.finalized && <button disabled={busy} onClick={() => void recalculate(row.year)}>{t('annualRecalculate')}</button>}</td>}
      </tr>)}
      {!rows.length && <tr><td colSpan={canRecalculate ? 7 : 6}>{t('annualNoData')}</td></tr>}
    </tbody></table></div>
    {canRecalculate && <section className="annual-tariffs">
      <h3>{t('annualTariffs')}</h3>
      <p className="hint">{t('annualTariffHint')}</p>
      <div className="annual-actions annual-tariff-form">
        <label>{t('annualEffectiveDate')}<input type="date" value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)}/></label>
        <label>{t('annualRate')}<input type="number" min="0" max="10" step="0.0001" value={rate} onChange={e => setRate(e.target.value)}/></label>
        <label>{t('annualMonthlyBaseFee')}<input type="number" min="0" max="10000" step="0.01" value={monthlyFee} onChange={e => setMonthlyFee(e.target.value)}/></label>
        <button disabled={busy} onClick={() => void addTariff()}>{t('annualSaveTariff')}</button>
      </div>
      <div className="annual-table-scroll"><table className="annual-table"><thead><tr>
        <th>{t('annualEffectiveDate')}</th><th>{t('annualRate')}</th><th>{t('annualMonthlyBaseFee')}</th><th>{t('annualAction')}</th>
      </tr></thead><tbody>
        {tariffs.map(tariff => <tr key={tariff.effective_date}><td>{tariff.effective_date}</td>
          <td>{tariff.price_per_kwh}</td><td>{tariff.monthly_base_fee}</td>
          <td><button disabled={busy} onClick={() => {setEffectiveDate(tariff.effective_date);setRate(String(tariff.price_per_kwh));setMonthlyFee(String(tariff.monthly_base_fee));}}>{t('annualEditTariff')}</button>
          <button disabled={busy} onClick={() => void removeTariff(tariff.effective_date)}>{t('annualDeleteTariff')}</button></td></tr>)}
      </tbody></table></div>
    </section>}
    <p className="hint">{t('annualPriceNote')}</p><p className="hint">{t('annualCoverageNote')}</p>
  </section>;
}

function HelpView() {
  const { language, t } = useI18n();
  const [html, setHtml] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fileName = helpFileForLanguage(language);
    setError(null);
    setHtml('');

    fetch(`/help/${fileName}?version=${encodeURIComponent(APP_VERSION)}`, { cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error(t('helpLoadFailed'));
        return response.text();
      })
      .then(markdown => {
        if (!cancelled) setHtml(markdownToHtml(markdown));
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('helpLoadFailed'));
      });

    return () => { cancelled = true; };
  }, [language, t]);

  return (
    <section className="panel help-panel">
      <div className="panel-head">
        <h2><HelpCircle size={20} /> {t('helpTitle')}</h2>
      </div>
      <p className="hint">{t('helpHint')}</p>
      {error && <div className="error">{error}</div>}
      {!error && !html && <p className="hint">{t('wait')}</p>}
      {html && <article className="help-document" dangerouslySetInnerHTML={{ __html: html }} />}
    </section>
  );
}

function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeLines: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const closeList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      if (inCode) {
        html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLines = [];
        inCode = false;
      } else {
        closeList();
        inCode = true;
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (!trimmed) {
      closeList();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeList();
      html.push('<hr />');
      continue;
    }

    if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
      closeList();
      const headers = splitMarkdownTableRow(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        bodyRows.push(splitMarkdownTableRow(lines[i].trim()));
        i += 1;
      }
      i -= 1;
      html.push('<div class="table-wrap"><table><thead><tr>');
      html.push(headers.map(cell => `<th>${renderInlineMarkdown(cell)}</th>`).join(''));
      html.push('</tr></thead><tbody>');
      for (const row of bodyRows) {
        html.push('<tr>');
        html.push(row.map(cell => `<td>${renderInlineMarkdown(cell)}</td>`).join(''));
        html.push('</tr>');
      }
      html.push('</tbody></table></div>');
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (heading) {
      closeList();
      const level = heading[1].length + 1;
      html.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }

    const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmed);
    if (image) {
      closeList();
      html.push(`<figure><img src="${normalizeHelpHref(image[2])}" alt="${escapeHtml(image[1])}" loading="lazy" /></figure>`);
      continue;
    }

    const unordered = /^[-*]\s+(.+)$/.exec(trimmed);
    if (unordered) {
      if (listType !== 'ul') {
        closeList();
        html.push('<ul>');
        listType = 'ul';
      }
      html.push(`<li>${renderInlineMarkdown(unordered[1])}</li>`);
      continue;
    }

    const ordered = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (ordered) {
      if (listType !== 'ol') {
        closeList();
        html.push('<ol>');
        listType = 'ol';
      }
      html.push(`<li>${renderInlineMarkdown(ordered[1])}</li>`);
      continue;
    }

    if (trimmed.startsWith('>')) {
      closeList();
      html.push(`<blockquote>${renderInlineMarkdown(trimmed.replace(/^>\s?/, ''))}</blockquote>`);
      continue;
    }

    closeList();
    html.push(`<p>${renderInlineMarkdown(trimmed)}</p>`);
  }

  closeList();
  if (inCode) html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  return html.join('\n');
}

function splitMarkdownTableRow(row: string): string[] {
  return row.replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
}

function renderInlineMarkdown(text: string): string {
  const parts = text.split(/(`[^`]*`)/g);
  return parts.map(part => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
    }
    let rendered = escapeHtml(part);
    rendered = rendered.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    rendered = rendered.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label: string, href: string) => {
      const normalized = normalizeHelpHref(href);
      const external = /^https?:\/\//i.test(href);
      const target = external ? ' target="_blank" rel="noreferrer"' : '';
      return `<a href="${normalized}"${target}>${label}</a>`;
    });
    return rendered;
  }).join('');
}

function normalizeHelpHref(href: string): string {
  const cleaned = href.trim();
  if (/^(https?:|mailto:|#|\/)/i.test(cleaned)) return escapeHtmlAttribute(cleaned);
  return escapeHtmlAttribute(`/help/${cleaned}`);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeHtmlAttribute(value: string): string {
  return escapeHtml(value).replace(/`/g, '&#096;');
}


function PublicAirSensorWidget({ sensor }: { sensor: AirSensorCurrent | null }) {
  const { language, t } = useI18n();
  if (!sensor?.enabled || !sensor.configured) return null;
  const displayPressure = sensor.pressure_sea_level_hpa ?? sensor.pressure_hpa;

  return (
    <section className={sensor.ok ? 'panel public-air-sensor' : 'panel public-air-sensor offline'} title={sensor.ok ? t('airSensorSettings') : (sensor.last_error || t('offline'))}>
      <div className="panel-head"><h2><Wind size={20} /> {t('airSensorSettings')}</h2></div>
      <div className="public-air-grid">
        <span className="public-air-row" title={t('temperature')} aria-label={`${t('temperature')}: ${fmtTemperature(sensor.temperature_c, language)}`}><Thermometer size={18} /><strong className="public-air-value">{fmtTemperature(sensor.temperature_c, language)}</strong></span>
        <span className="public-air-row" title={t('humidity')} aria-label={`${t('humidity')}: ${fmtPercent(sensor.humidity_percent, language)}`}><Droplets size={18} /><strong className="public-air-value">{fmtPercent(sensor.humidity_percent, language)}</strong></span>
        <span className="public-air-row" title={t('dewPoint')} aria-label={`${t('dewPoint')}: ${fmtTemperature(sensor.dew_point_c, language)}`}><Thermometer size={18} /><span className="air-particle-size">DP</span><strong className="public-air-value">{fmtTemperature(sensor.dew_point_c, language)}</strong></span>
        <span className="public-air-row" title={t('pressure')} aria-label={`${t('pressure')}: ${fmtHpa(displayPressure, language)}`}><Gauge size={18} /><strong className="public-air-value">{fmtHpa(displayPressure, language)}</strong></span>
        <span className="public-air-row" title="PM10" aria-label={`PM10: ${fmtMicrograms(sensor.sds_p1, language)}`}><Wind size={18} /><span className="air-particle-size">10</span><strong className="public-air-value">{fmtMicrograms(sensor.sds_p1, language)}</strong></span>
        <span className="public-air-row" title="PM2.5" aria-label={`PM2.5: ${fmtMicrograms(sensor.sds_p2, language)}`}><Wind size={18} /><span className="air-particle-size">2.5</span><strong className="public-air-value">{fmtMicrograms(sensor.sds_p2, language)}</strong></span>
      </div>
    </section>
  );
}


type PublicSmartMeterView = {
  obis: string;
  label: string;
  value: number | null | undefined;
  unit: 'kWh' | 'kW';
};

function formatPublicMeterDisplayValue(value: number | null | undefined, unit: 'kWh' | 'kW'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return unit === 'kWh' ? '------.---' : '----.---';
  const sign = value < 0 ? '-' : '';
  const fixed = Math.abs(value).toFixed(3);
  const [whole, decimal] = fixed.split('.');
  const width = unit === 'kWh' ? 6 : 4;
  return `${sign}${whole.padStart(width, '0')}.${decimal}`;
}

function PublicSmartMeterDisplay({ summary }: { summary: Summary | null }) {
  const { language, setLanguage, t } = useI18n();
  const [viewIndex, setViewIndex] = useState(0);
  const importedTotal = summary?.imported_total_kwh;
  const exportedTotal = summary?.exported_total_kwh;
  const solarTotal = summary?.solar_total_kwh;
  const solarToday = summary?.solar_today_kwh;
  const totalConsumption = sumKwhValues(importedTotal, solarTotal);
  const currentGridKw = summary?.current_grid_power_w === null || summary?.current_grid_power_w === undefined ? null : summary.current_grid_power_w / 1000;
  const views: PublicSmartMeterView[] = [
    { obis: '1.8.0', label: t('publicMeterImportTotal'), value: importedTotal, unit: 'kWh' },
    { obis: '2.8.0', label: t('publicMeterExportTotal'), value: exportedTotal, unit: 'kWh' },
    { obis: '1.28.0', label: t('publicMeterSolarTotal'), value: solarTotal, unit: 'kWh' },
    { obis: '1.29.0', label: t('publicMeterSolarToday'), value: solarToday, unit: 'kWh' },
    { obis: '16.7.0', label: t('publicMeterCurrentGrid'), value: currentGridKw, unit: 'kW' }
  ];
  const view = views[viewIndex % views.length];
  const gridPowerW = summary?.current_grid_power_w ?? null;
  const gridStatus = gridPowerW === null || gridPowerW === undefined
    ? 'neutral'
    : gridPowerW < -0.01
      ? 'exporting'
      : gridPowerW > 0.01
        ? 'importing'
        : 'neutral';
  const gridStatusLabel = gridStatus === 'exporting'
    ? t('gridExporting')
    : gridStatus === 'importing'
      ? t('gridImportShare')
      : t('gridNeutral');

  function switchView() {
    setViewIndex(current => (current + 1) % views.length);
  }

  function switchLanguage() {
    setLanguage(nextLanguage(language));
  }

  return (
    <section className="public-meter-shell" aria-label={t('publicDashboardTitle')}>
      <div className="public-meter">
        <div className="public-meter-brand-row">
          <div className="public-meter-brand">
            <img src="/favicon.svg" alt="" className="public-meter-logo" />
            <span>{t('publicMeterBrand')} <span className="public-meter-version">{APP_VERSION}</span></span>
          </div>
          <button
            type="button"
            className="public-meter-seal public-meter-language-button"
            onClick={switchLanguage}
            aria-label={t('switchLanguage')}
            title={t('switchLanguage')}
          >
            {languageMeta(nextLanguage(language)).shortName}
          </button>
        </div>

        <div className="public-meter-display">
          <div className="public-meter-status">
            <span>API: {summary ? 'OK' : '----'}</span>
            <span>{t('publicMeterInfo')}</span>
            <span>{t('publicMeterMode')}</span>
          </div>

          <div className="public-meter-obis">{view.obis}</div>
          <div className="public-meter-current-label">{view.label}</div>

          <div className="public-meter-main-value">
            <span>{formatPublicMeterDisplayValue(view.value, view.unit)}</span><span className="public-meter-unit">{view.unit}</span>
          </div>

          <div className="public-meter-sub-grid">
            <div className="public-meter-label">{t('publicMeterTotalConsumption')}</div>
            <div className="public-meter-value">{fmtKwh(totalConsumption, language)}</div>

            <div className="public-meter-label">{t('publicMeterCurrentGrid')}</div>
            <div className="public-meter-value">{fmtW(summary?.current_grid_power_w, language)}</div>

            <div className="public-meter-label">{t('publicMeterCurrentSolar')}</div>
            <div className="public-meter-value">{fmtW(summary?.current_solar_power_w, language)}</div>

            <div className="public-meter-label">{t('publicMeterObis')}</div>
            <div className="public-meter-value public-meter-obis-value">1.8.0 / 2.8.0 / 1.28.0 / 1.29.0 / 16.7.0</div>
          </div>
        </div>

        <div className="public-meter-bottom-row">
          <div className="public-meter-led-wrap">
            <div className={`public-meter-led ${gridStatus}`} />
            <span>{gridStatusLabel}</span>
          </div>
          <button type="button" className="public-meter-button" onClick={switchView}>{t('publicMeterInfo')}</button>
        </div>

        <div className="public-meter-serial">
          <span>{t('publicMeterNumber')}: {summary?.public_meter_number || '—'}</span>
          <span>{t('publicMeterLastUpdate')}: {fmtDate(summary?.last_measurement_at, language)}</span>
        </div>

        <div className="public-meter-barcode" aria-hidden="true" />
      </div>
    </section>
  );
}

function PublicDashboard() {
  const { t } = useI18n();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const summaryData = await api.publicSummary();
      setSummary(summaryData);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('publicDashboardLoadFailed'));
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="public-dashboard-content public-dashboard-meter-only">
      {error && <div className="error">{error}</div>}
      <PublicSmartMeterDisplay summary={summary} />
    </div>
  );
}

function Dashboard() {
  const { language, t } = useI18n();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [latest, setLatest] = useState<Measurement[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    const tasks = [
      api.summary().then(setSummary),
      api.latest().then(setLatest),
      api.devices().then(setDevices),
    ];
    const results = await Promise.allSettled(tasks);
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (rejected) {
      setError(rejected.reason instanceof Error ? rejected.reason.message : t('dashboardLoadFailed'));
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="grid gap">
      {error && <div className="error">{error}</div>}
      <div className="cards dashboard-cards">
        <GridPowerMetric summary={summary} />
        <DailyBalanceMetric summary={summary} />
        <TotalBalanceMetric summary={summary} />
        <AmortizationMetric summary={summary} />
        <CostBalanceMetric summary={summary} mode="daily" />
        <CostBalanceMetric summary={summary} mode="total" />
      </div>
      <DashboardDeviceMeasurements devices={devices} latest={latest} onRefresh={load} />
    </div>
  );
}

type DashboardMeasurementRow = {
  device: Device;
  measurement: Measurement | null;
};

function measurementSortKey(measurement: Measurement): string {
  const phaseOrder: Record<string, string> = { L1: '1', L2: '2', L3: '3', total: '9' };
  const phase = measurement.phase || '';
  const phaseKey = phaseOrder[phase] || phase;
  const channelKey = measurement.channel === null || measurement.channel === undefined ? 'z' : String(measurement.channel).padStart(2, '0');
  return `${measurement.source_type}|${channelKey}|${phaseKey}|${measurement.timestamp}`;
}

function formatMeasurementPhase(phase: string | null | undefined, t: (key: TranslationKey, vars?: Record<string, string | number>) => string): string {
  if (!phase) {
    return t('none');
  }
  return phase === 'total' ? t('total') : phase;
}

function measurementMatchesDeviceConfig(device: Device, measurement: Measurement): boolean {
  if (device.channel === null || device.channel === undefined) {
    return true;
  }
  if (device.device_type === 'shelly_3em_gen1' && measurement.source_type === 'shelly_3em_gen1_total') {
    return false;
  }
  return measurement.channel === device.channel;
}

function shouldShowChannelColumn(rows: DashboardMeasurementRow[]): boolean {
  return rows.some(({ device, measurement }) => (
    device.channel !== null
    && device.channel !== undefined
  ) || (
    measurement?.channel !== null
    && measurement?.channel !== undefined
  ));
}

function DashboardDeviceMeasurements({ devices, latest, onRefresh }: { devices: Device[]; latest: Measurement[]; onRefresh: () => Promise<void> }) {
  const { language, t } = useI18n();
  const latestByDevice = new Map<number, Measurement[]>();

  latest.forEach(row => {
    const list = latestByDevice.get(row.device_id) ?? [];
    list.push(row);
    latestByDevice.set(row.device_id, list);
  });

  latestByDevice.forEach(list => list.sort((a, b) => measurementSortKey(a).localeCompare(measurementSortKey(b))));

  const rows: DashboardMeasurementRow[] = devices.flatMap<DashboardMeasurementRow>(device => {
    const measurements = (latestByDevice.get(device.id) ?? []).filter(measurement => measurementMatchesDeviceConfig(device, measurement));
    if (!measurements.length) {
      return [{ device, measurement: null }];
    }
    return measurements.map(measurement => ({ device, measurement }));
  });

  const measurementRows = rows.map(row => row.measurement).filter((row): row is Measurement => row !== null);
  const hasChannel = shouldShowChannelColumn(rows);
  const hasPhase = measurementRows.some(row => Boolean(row.phase));
  const hasVoltage = measurementRows.some(row => row.voltage_v !== null && row.voltage_v !== undefined);
  const hasCurrent = measurementRows.some(row => row.current_a !== null && row.current_a !== undefined);
  const hasFrequency = measurementRows.some(row => row.frequency_hz !== null && row.frequency_hz !== undefined);

  return (
    <section className="panel dashboard-device-measurements">
      <div className="panel-head">
        <h2>{t('deviceStatus')}</h2>
        <button onClick={() => void onRefresh()}><RefreshCcw size={16} /> {t('refresh')}</button>
      </div>
      <div className="table-wrap compact-table-wrap">
        <table className="compact-dashboard-table">
          <thead>
            <tr>
              <th>{t('name')}</th>
              <th>{t('status')}</th>
              <th>{t('lastPoll')}</th>
              <th>{t('time')}</th>
              {hasChannel && <th>{t('channel')}</th>}
              {hasPhase && <th>{t('phase')}</th>}
              <th>{t('power')}</th>
              {hasVoltage && <th>{t('voltage')}</th>}
              {hasCurrent && <th>{t('current')}</th>}
              {hasFrequency && <th>{t('frequency')}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ device, measurement }, index) => (
              <tr key={`${device.id}-${measurement?.id ?? `device-${index}`}`}>
                <td>{device.name}</td>
                <td><span className={device.status?.online ? 'badge ok' : 'badge'}>{device.status?.online ? t('online') : t('offline')}</span></td>
                <td>{fmtDate(device.status?.last_success_at, language)}</td>
                <td>{measurement ? fmtDate(measurement.timestamp, language) : t('noLatestMeasurement')}</td>
                {hasChannel && <td>{measurement?.channel ?? device.channel ?? t('none')}</td>}
                {hasPhase && <td>{formatMeasurementPhase(measurement?.phase, t)}</td>}
                <td>{measurement ? fmtW(measurement.power_w ?? measurement.total_power_w ?? measurement.grid_power_w ?? measurement.solar_power_w, language) : t('none')}</td>
                {hasVoltage && <td>{measurement?.voltage_v ?? t('none')}</td>}
                {hasCurrent && <td>{measurement?.current_a ?? t('none')}</td>}
                {hasFrequency && <td>{measurement?.frequency_hz == null ? t('none') : `${measurement.frequency_hz.toLocaleString(localeFor(language), { minimumFractionDigits: 2, maximumFractionDigits: 3 })} Hz`}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}


function OrtnetzHeaderStatus() {
  const { language, t } = useI18n();
  const [status, setStatus] = useState<OrtnetzStatus>({});

  async function load() {
    try {
      setStatus(await api.ortnetzStatus());
    } catch {
      setStatus({ enabled: true, last_error: t('ortnetzDashboardError') });
    }
  }

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const lastSuccess = status.last_success_at ? new Date(status.last_success_at) : null;
  const ageMs = lastSuccess ? Date.now() - lastSuccess.getTime() : Number.POSITIVE_INFINITY;
  const healthy = Boolean(status.enabled && status.last_http_status === 202 && !status.last_error && ageMs <= 10 * 60 * 1000);
  const failed = Boolean(status.enabled && (status.last_error || (status.last_http_status != null && status.last_http_status !== 202)));
  const stateClass = !status.enabled ? 'disabled' : healthy ? 'healthy' : failed ? 'failed' : 'pending';
  const stateText = !status.enabled
    ? t('ortnetzDashboardDisabled')
    : healthy
      ? t('ortnetzDashboardConnected')
      : failed
        ? t('ortnetzDashboardError')
        : t('ortnetzDashboardWaiting');
  const detail = lastSuccess
    ? lastSuccess.toLocaleString(localeFor(language), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : t('ortnetzDashboardNoSuccess');

  return (
    <div
      className={`ortnetz-header-widget ${stateClass}`}
      title={`${stateText} · HTTP ${status.last_http_status ?? '–'} · ${detail}`}
      aria-label={`${t('ortnetzDashboardTitle')}: ${stateText}`}
    >
      <div className="ortnetz-header-title">
        <span className="ortnetz-status-dot" aria-hidden="true" />
        <a href="https://www.ortsnetz-auslastung.de/" target="_blank" rel="noreferrer">
          <strong>{t('ortnetzDashboardTitle')}</strong>
        </a>
      </div>
      <div className={`ortnetz-header-meta ${healthy ? 'ok' : failed ? 'error' : ''}`}>HTTP {status.last_http_status ?? '–'}</div>
      <small>{detail}</small>
    </div>
  );
}

function GridPowerMetric({ summary }: { summary: Summary | null }) {
  const { language, t } = useI18n();
  const gridPower = summary?.current_grid_power_w ?? 0;
  const solarRaw = summary?.current_solar_power_w;
  const solarPower = Math.max(solarRaw ?? 0, 0);
  const gridImportPower = Math.max(gridPower, 0);
  const totalPower = gridImportPower + solarPower;
  const currentTotalConsumption = summary ? Math.max(gridPower + solarPower, 0) : null;
  const hasPower = totalPower > 0.01;
  const gridPercent = hasPower ? clampPercent((gridImportPower / totalPower) * 100) : 0;
  const solarPercent = hasPower ? clampPercent(100 - gridPercent) : 0;
  const gridValueClass = gridPower < -0.01 ? 'negative' : Math.abs(gridPower) <= 0.01 ? 'zero' : 'positive';
  const consumptionValueClass = currentTotalConsumption === null
    ? ''
    : Math.abs(currentTotalConsumption) <= 0.01
      ? 'zero'
      : 'active';

  return (
    <div className="metric metric-grid-power">
      <div className="grid-power-top">
        <div className="grid-power-values">
          <p>{t('gridPower')}</p>
          <div className="grid-power-value-list">
            <div className="grid-power-value-row">
              <span>{t('currentTotalConsumption')}</span>
              <strong className={`grid-power-current-value ${consumptionValueClass}`.trim()}>{fmtW(currentTotalConsumption, language)}</strong>
            </div>
            <div className="grid-power-value-row">
              <span>{t('gridImportShare')}</span>
              <strong className={`home-import-value ${gridValueClass}`}>{fmtW(summary?.current_grid_power_w, language)}</strong>
            </div>
            <div className="grid-power-value-row solar">
              <span>{t('solarShare')}</span>
              <strong>{fmtW(solarRaw ?? 0, language)}</strong>
            </div>
          </div>
          <div className="mini-share-row" aria-label={`${t('gridImportShare')}: ${fmtW(gridImportPower, language)} · ${hasPower ? fmtPercent(gridPercent, language) : t('noPowerData')}, ${t('solarShare')}: ${fmtW(solarPower, language)} · ${hasPower ? fmtPercent(solarPercent, language) : t('noPowerData')}`}>
            <span className="mini-share-item grid-import"><i aria-hidden="true" />{t('gridImportShare')}: {fmtW(gridImportPower, language)} · {hasPower ? fmtPercent(gridPercent, language) : t('noPowerData')}</span>
            <span className="mini-share-item solar"><i aria-hidden="true" />{t('solarShare')}: {fmtW(solarPower, language)} · {hasPower ? fmtPercent(solarPercent, language) : t('noPowerData')}</span>
          </div>
        </div>
        <div
          className="share-gauge share-gauge-mini"
          style={{ '--grid-share': `${gridPercent}%` } as React.CSSProperties}
          role="img"
          aria-label={`${t('gridImportShare')}: ${fmtPercent(gridPercent, language)}, ${t('solarShare')}: ${fmtPercent(solarPercent, language)}`}
          title={t('gridShareGauge')}
        >
          <div className="share-gauge-inner">
            <strong>{hasPower ? fmtPercent(solarPercent, language) : '—'}</strong>
            <span>{t('solarShare')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function GridShareGauge({ summary }: { summary: Summary | null }) {
  const { language, t } = useI18n();
  const gridPower = summary?.current_grid_power_w ?? 0;
  const solarPower = Math.max(summary?.current_solar_power_w ?? 0, 0);
  const gridImportPower = Math.max(gridPower, 0);
  const totalPower = gridImportPower + solarPower;
  const hasPower = totalPower > 0.01;
  const gridPercent = hasPower ? clampPercent((gridImportPower / totalPower) * 100) : 0;
  const solarPercent = hasPower ? clampPercent(100 - gridPercent) : 0;
  const exporting = gridPower < -0.01;

  return (
    <section className="panel grid-share-panel">
      <div className="panel-head">
        <h2><Activity size={20} /> {t('gridShareGauge')}</h2>
      </div>
      <div className="grid-share-content">
        <div
          className="share-gauge"
          style={{ '--grid-share': `${gridPercent}%` } as React.CSSProperties}
          role="img"
          aria-label={`${t('gridImportShare')}: ${fmtPercent(gridPercent, language)}, ${t('solarShare')}: ${fmtPercent(solarPercent, language)}`}
        >
          <div className="share-gauge-inner">
            <strong>{hasPower ? fmtPercent(solarPercent, language) : '—'}</strong>
            <span>{t('solarShare')}</span>
          </div>
        </div>
        <div className="share-gauge-details">
          <p className="hint">{t('gridShareGaugeSubtitle')}</p>
          {exporting && <div className="info compact-info">{t('gridExporting')}: {fmtW(Math.abs(gridPower), language)}</div>}
          <div className="share-legend">
            <div className="share-legend-item grid-import">
              <span />
              <div><strong>{t('gridImportShare')}</strong><small>{fmtW(gridImportPower, language)} · {hasPower ? fmtPercent(gridPercent, language) : t('noPowerData')}</small></div>
            </div>
            <div className="share-legend-item solar">
              <span />
              <div><strong>{t('solarShare')}</strong><small>{fmtW(solarPower, language)} · {hasPower ? fmtPercent(solarPercent, language) : t('noPowerData')}</small></div>
            </div>
          </div>
          <div className="share-total"><strong>{t('totalCurrently')}:</strong> {hasPower ? fmtW(totalPower, language) : t('noPowerData')}</div>
        </div>
      </div>
    </section>
  );
}


function balanceSharePercent(value: number | null | undefined, total: number | null | undefined): number | null {
  if (total === null || total === undefined || total <= 0) return null;
  return clampPercent((Math.max(value ?? 0, 0) / total) * 100);
}

type BalanceTone = 'grid-import' | 'solar' | 'grid-export';

function BalanceValue({ value, total, language, tone, showShare = true }: { value: number | null | undefined; total?: number | null | undefined; language: Language; tone: BalanceTone; showShare?: boolean }) {
  const share = showShare ? balanceSharePercent(value, total) : null;
  return (
    <strong className={`balance-value ${tone}`}>
      {showShare && <span className="balance-share-percent">{share === null ? translate(language, 'noPowerData') : fmtPercent(share, language)}</span>}
      {showShare && <span className="balance-value-separator" aria-hidden="true"> · </span>}
      <span className="balance-value-main">{fmtKwh(value ?? 0, language)}</span>
    </strong>
  );
}

function DailyBalanceMetric({ summary }: { summary: Summary | null }) {
  const { language, t } = useI18n();
  const importedToday = summary?.imported_today_kwh ?? 0;
  const solarToday = summary?.solar_today_kwh ?? 0;
  const totalConsumptionTodayKwh = sumKwhValues(importedToday, solarToday);
  return (
    <div className="metric daily-balance-metric">
      <p>{t('dailyBalance')}</p>
      <div className="daily-balance-list">
        <div className="daily-balance-total-row"><span>{t('balanceTotalConsumptionLabel')}</span><strong>{fmtKwh(totalConsumptionTodayKwh, language)}</strong></div>
        <div><span>{t('balanceGridImportLabel')}</span><BalanceValue value={importedToday} total={totalConsumptionTodayKwh} language={language} tone="grid-import" /></div>
        <div><span>{t('balanceSolarLabel')}</span><BalanceValue value={solarToday} total={totalConsumptionTodayKwh} language={language} tone="solar" /></div>
        <div><span>{t('balanceGridExportLabel')}</span><BalanceValue value={summary?.exported_today_kwh ?? 0} language={language} tone="grid-export" showShare={false} /></div>
      </div>
    </div>
  );
}

function TotalBalanceMetric({ summary }: { summary: Summary | null }) {
  const { language, t } = useI18n();
  const importedTotal = summary?.imported_total_kwh ?? 0;
  const solarTotal = summary?.solar_total_kwh ?? 0;
  const totalConsumptionKwh = sumKwhValues(importedTotal, solarTotal);
  return (
    <div className="metric daily-balance-metric">
      <p>{t('totalBalance')}</p>
      <div className="daily-balance-list">
        <div className="daily-balance-total-row"><span>{t('balanceTotalConsumptionLabel')}</span><strong>{fmtKwh(totalConsumptionKwh, language)}</strong></div>
        <div><span>{t('balanceGridImportLabel')}</span><BalanceValue value={importedTotal} total={totalConsumptionKwh} language={language} tone="grid-import" /></div>
        <div><span>{t('balanceSolarLabel')}</span><BalanceValue value={solarTotal} total={totalConsumptionKwh} language={language} tone="solar" /></div>
        <div><span>{t('balanceGridExportLabel')}</span><BalanceValue value={summary?.exported_total_kwh} language={language} tone="grid-export" showShare={false} /></div>
      </div>
    </div>
  );
}

function CostBalanceMetric({ summary, mode }: { summary: Summary | null; mode: 'daily' | 'total' }) {
  const { language, t } = useI18n();
  const price = summary?.kwh_price_eur ?? 0;
  const currency = summary?.currency_code;
  const consumptionCost = mode === 'daily'
    ? summary?.consumption_cost_today_eur
    : summary?.imported_total_kwh !== null && summary?.imported_total_kwh !== undefined
      ? summary.imported_total_kwh * price
      : null;
  const savings = mode === 'daily' ? (summary?.savings_today_eur ?? 0) : summary?.savings_total_eur;

  return (
    <div className="metric daily-balance-metric">
      <p>{mode === 'daily' ? t('dailyCostBalance') : t('totalCostBalance')}</p>
      <div className="daily-balance-list">
        <div><span>{t('consumptionCost')}</span><strong className="cost-balance-value cost-balance-consumption">{fmtCurrency(consumptionCost, language, currency)}</strong></div>
        <div><span>{t('savings')}</span><strong className="cost-balance-value cost-balance-savings">{fmtCurrency(savings, language, currency)}</strong></div>
      </div>
      <small>{fmtCurrency(price, language, currency)} / kWh</small>
    </div>
  );
}

function AmortizationMetric({ summary }: { summary: Summary | null }) {
  const { language, t } = useI18n();
  const [batteryDetailsCopied, setBatteryDetailsCopied] = useState(false);
  const [batteryDetailsOpen, setBatteryDetailsOpen] = useState(false);
  const currency = summary?.currency_code;
  const investment = summary?.investment_cost_eur ?? 0;
  const progress = summary?.breakeven_progress_percent;
  const remaining = summary?.remaining_to_breakeven_eur;
  const remainingDays = summary?.estimated_breakeven_days;
  const estimatedDate = summary?.estimated_breakeven_date;
  const progressValue = clampPercent(progress ?? 0);

  const batteryEnabled = Boolean(summary?.battery_analysis_enabled);
  const batteryCost = summary?.battery_cost_eur ?? 0;
  const batteryCapacity = summary?.battery_capacity_kwh ?? 0;
  const batteryConfigured = batteryEnabled && batteryCost > 0 && batteryCapacity > 0;
  const batteryPaybackDays = summary?.battery_payback_days;
  const batteryWorthwhile = summary?.battery_worthwhile;
  const batteryDetailRows = batteryConfigured ? [
    [t('batteryUsableSurplusToday'), fmtKwh(summary?.battery_usable_surplus_today_kwh, language)],
    [t('batterySavingsToday'), fmtCurrency(summary?.battery_savings_today_eur, language, currency)],
    [t('batteryPayback'), batteryPaybackDays === null || batteryPaybackDays === undefined ? '∞' : fmtDays(batteryPaybackDays, language, t)],
    [t('batteryOpenBps'), fmtCurrency(summary?.battery_remaining_bps_investment_eur, language, currency)],
    [t('batteryCombinedInvestment'), fmtCurrency(summary?.battery_combined_investment_eur, language, currency)],
    [t('batteryCombinedPayback'), summary?.battery_combined_payback_days === null || summary?.battery_combined_payback_days === undefined ? '∞' : fmtDays(summary.battery_combined_payback_days, language, t)],
  ] : [];
  const batteryDetailCopyText = batteryConfigured
    ? `${batteryDetailRows.map(([label, value]) => `${label}: ${value}`).join('\n')}\n${t('batteryAssumption')}`
    : '';

  async function copyBatteryDetails() {
    if (!batteryDetailCopyText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(batteryDetailCopyText);
      setBatteryDetailsCopied(true);
      window.setTimeout(() => setBatteryDetailsCopied(false), 1800);
    } catch {
      setBatteryDetailsCopied(false);
    }
  }

  return (
    <div className="metric amortization-metric">
      <p>{t('amortization')}</p>
      {investment > 0 ? (
        <>
          <div className="progress-line" aria-label={`${t('breakevenProgress')}: ${fmtPercent(progressValue, language)}`}>
            <span style={{ width: `${progressValue}%` }} />
          </div>
          <div className="daily-balance-list">
            <div><span>{t('breakevenProgress')}</span><strong>{fmtPercent(progressValue, language)}</strong></div>
            <div><span>{t('remaining')}</span><strong>{fmtCurrency(remaining, language, currency)}</strong></div>
            <div><span>{t('estimatedRemaining')}</span><strong>{remainingDays === null || remainingDays === undefined ? '∞' : fmtDays(remainingDays, language, t)}</strong></div>
          </div>
          {estimatedDate && <small>{t('untilApprox', { date: new Date(estimatedDate).toLocaleDateString(localeFor(language)) })}</small>}
        </>
      ) : (
        <small>{t('enterInvestment')}</small>
      )}

      <div className="battery-analysis">
        <p>{t('batteryAnalysis')}</p>
        {!batteryEnabled ? (
          <small className="battery-analysis-status">{t('batteryAnalysisDisabled')}</small>
        ) : batteryConfigured ? (
          <>
            <button
              type="button"
              className="battery-analysis-status battery-analysis-toggle"
              aria-expanded={batteryDetailsOpen}
              onClick={() => setBatteryDetailsOpen(open => !open)}
            >
              {batteryWorthwhile ? t('batteryWorthwhile') : t('batteryNotWorthwhile')}
            </button>
            {batteryDetailsOpen && (
              <div className="embedded-copy-box battery-detail-box">
                <div className="embedded-copy-head">
                  <span>{t('batteryDetails')}</span>
                  <button type="button" onClick={() => void copyBatteryDetails()}>{batteryDetailsCopied ? t('batteryDetailsCopied') : t('copyBatteryDetails')}</button>
                </div>
                <div className="daily-balance-list">
                  {batteryDetailRows.map(([label, value]) => (
                    <div key={label}><span>{label}</span><strong>{value}</strong></div>
                  ))}
                </div>
                <small>{t('batteryAssumption')}</small>
              </div>
            )}
          </>
        ) : (
          <small className="battery-analysis-status">{t('batteryMissing')}</small>
        )}
      </div>
    </div>
  );
}


function Metric({ title, value, subtitle }: { title: string; value: string; subtitle?: string }) {
  return <div className="metric"><p>{title}</p><strong>{value}</strong>{subtitle && <small>{subtitle}</small>}</div>;
}

function HistoryView() {
  const { language, t } = useI18n();
  const [hours, setHours] = useState(24);
  const [history, setHistory] = useState<Measurement[]>([]);
  const [historyTotals, setHistoryTotals] = useState<HistoryTotals | null>(null);
  const [retention, setRetention] = useState<RetentionSettings | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const liveMaxHours = retention?.live_data_max_hours ?? null;
  const historyRanges = liveMaxHours && liveMaxHours <= 24
    ? [24]
    : [24, 168, 720];

  async function load() {
    const series = await api.historySeries(hours);
    setHistory(series.points);
    setHistoryTotals(series.totals);
  }

  async function exportCsv() {
    const blob = await api.exportCsv();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bpstracker-measurements.csv';
    a.click();
    window.URL.revokeObjectURL(url);
    setMessage(t('csvDownloaded'));
  }

  useEffect(() => {
    api.retentionSettings()
      .then(settings => {
        setRetention(settings);
        if (settings.live_data_max_hours && settings.live_data_max_hours <= 24 && hours !== 24) {
          setHours(24);
        }
      })
      .catch(() => setRetention(null));
  }, []);

  useEffect(() => { void load(); }, [hours]);

  const historySeriesNames = useMemo(() => ({
    solar: `${t('solarShare')} (${fmtKwh(historyTotals?.solar_kwh, language)})`,
    gridImport: `${t('gridImportShare')} (${fmtKwh(historyTotals?.imported_kwh, language)})`,
    gridExport: `${t('exportedToday')} (${fmtKwh(historyTotals?.exported_kwh, language)})`,
  }), [historyTotals, language, t]);

  const chartData = useMemo(() => history.map(row => {
    const gridPower = row.grid_power_w ?? row.total_power_w ?? null;
    const solarPower = row.solar_power_w ?? (row.source_type?.includes('solar') ? row.power_w : null);
    const fallbackPower = row.power_w ?? row.total_power_w ?? null;
    return {
      time: new Date(row.timestamp).toLocaleString(localeFor(language), { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
      solar: solarPower === null || solarPower === undefined ? null : roundHistoryW(Math.abs(solarPower)),
      gridImport: gridPower === null || gridPower === undefined ? null : roundHistoryW(Math.max(0, gridPower)),
      gridExport: gridPower === null || gridPower === undefined ? null : roundHistoryW(Math.abs(Math.min(0, gridPower))),
      power: roundHistoryW(fallbackPower),
      source: row.source_type,
      device: row.device_id
    };
  }), [history, language]);

  const historyValueFormatter = useCallback((value: unknown) => {
    if (typeof value === 'number') return fmtHistoryW(value, language);
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return fmtHistoryW(Number(value), language);
    return String(value ?? '');
  }, [language]);

  return (
    <section className="panel tall">
      {message && <div className="info">{message}</div>}
      <div className="panel-head">
        <div className="row gap-small">
          {historyRanges.includes(24) && <button className={hours === 24 ? 'active small' : 'small'} onClick={() => setHours(24)}>24h</button>}
          {historyRanges.includes(168) && <button className={hours === 168 ? 'active small' : 'small'} onClick={() => setHours(168)}>{t('history7Days')}</button>}
          {historyRanges.includes(720) && <button className={hours === 720 ? 'active small' : 'small'} onClick={() => setHours(720)}>{t('history30Days')}</button>}
        </div>
        <button onClick={() => void exportCsv()}>{t('csvExport')}</button>
      </div>
      {liveMaxHours && liveMaxHours <= 24 && <p className="hint">{t('liveDataLimitedHint', { hours: liveMaxHours })}</p>}
      <ResponsiveContainer width="100%" height={420}>
        <AreaChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="time" minTickGap={32} />
          <YAxis width={86} tickFormatter={(value: number) => fmtHistoryW(value, language)} />
          <Tooltip formatter={historyValueFormatter} />
          <Legend />
          <Area
            type="monotone"
            dataKey="solar"
            name={historySeriesNames.solar}
            stroke="#16a34a"
            fill="#16a34a"
            fillOpacity={0.22}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="gridImport"
            name={historySeriesNames.gridImport}
            stroke="#2563eb"
            fill="#2563eb"
            fillOpacity={0.20}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="gridExport"
            name={historySeriesNames.gridExport}
            stroke="#dc2626"
            fill="#dc2626"
            fillOpacity={0.18}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </section>
  );
}


function GithubRepositoryPanel() {
  const { t } = useI18n();

  return (
    <section className="panel github-repository-panel">
      <div className="panel-head"><h2><Globe2 size={20} /> {t('githubRepository')}</h2></div>
      <p className="hint">{t('githubRepositoryHint')}</p>
      <a className="button" href="https://github.com/syschelle/bpstracker" target="_blank" rel="noreferrer">{t('openGithubRepository')}</a>
    </section>
  );
}

function SetupView({ currentUser, onCurrentUserChange }: { currentUser: User; onCurrentUserChange: (user: User) => void }) {
  const { t } = useI18n();

  return (
    <div className="grid gap setup-grid">
      <section className="setup-category setup-wide">
        <div className="setup-category-head"><h2><Settings size={20} /> {t('generalSettings')}</h2></div>
        <div className="setup-category-grid">
          <LanguageSettingsPanel />
          <TimezoneSettingsPanel />
          <GithubRepositoryPanel />
        </div>
      </section>
      <section className="setup-category setup-wide setup-interfaces-category">
        <div className="setup-category-head"><h2><Globe2 size={20} /> {t('interfaceSettings')}</h2></div>
        <div className="setup-category-grid setup-category-grid-two">
          <CurrentValuesApiSettingsPanel />
          <OrtnetzSettingsPanel />
          <KindleDisplaySettingsPanel />
        </div>
      </section>
      <FinanceSettingsPanel />
      <SimulationSettingsPanel />
      <AirSensorSettingsPanel />
      <NotificationSettingsPanel />
      <LoginSecuritySettingsPanel />
      <PublicDashboardSettingsPanel />
      <UserCredentialsPanel currentUser={currentUser} onCurrentUserChange={onCurrentUserChange} />
      <BackupSettingsPanel />
      <RetentionSettingsPanel />
      <ResetValuesPanel />
      <div className="setup-wide setup-devices-wide"><DeviceSetupPanel /></div>
    </div>
  );
}

const TIMEZONE_OPTIONS: { value: string; labelKey: TranslationKey }[] = [
  { value: 'Europe/Berlin', labelKey: 'timezoneEuropeBerlin' },
  { value: 'Europe/London', labelKey: 'timezoneEuropeLondon' },
  { value: 'UTC', labelKey: 'timezoneUtc' },
  { value: 'America/New_York', labelKey: 'timezoneAmericaNewYork' },
];



function LanguageSettingsPanel() {
  const { language, setLanguage, t } = useI18n();
  const [settings, setSettings] = useState<UiSettings>({ language, timezone: 'Europe/Berlin' });
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const loaded = await api.uiSettings();
    setSettings(loaded);
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updateUiSettings({
      language: settings.language,
      timezone: settings.timezone || 'Europe/Berlin',
    });
    setSettings(saved);
    setLanguage(saved.language);
    setMessage(t('languageSaved'));
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Globe2 size={20} /> {t('languageSettings')}</h2></div>
      <p className="hint">{t('languageHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label>{t('languageLabel')}
          <select value={settings.language} onChange={e => setSettings({ ...settings, language: e.target.value })}>
            {availableLanguages.map(option => <option key={option.code} value={option.code}>{languageOptionLabel(option)}</option>)}
          </select>
        </label>
      </div>
      <p className="hint">Kindle-Display und serverseitige Ausgaben verwenden diese gespeicherte Sprache. Der Header-Umschalter bleibt eine Browser-/Cookie-Auswahl.</p>
      <button onClick={() => void save()}>{t('saveLanguage')}</button>
    </section>
  );
}

function TimezoneSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<UiSettings>({ language: DEFAULT_LANGUAGE, timezone: 'Europe/Berlin' });
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setSettings(await api.uiSettings());
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updateUiSettings({
      language: settings.language,
      timezone: settings.timezone || 'Europe/Berlin',
    });
    setSettings(saved);
    setMessage(t('timezoneSaved'));
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Globe2 size={20} /> {t('timezoneSettings')}</h2></div>
      <p className="hint">{t('timezoneHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label>{t('timezoneLabel')}
          <select value={settings.timezone} onChange={e => setSettings({ ...settings, timezone: e.target.value })}>
            {TIMEZONE_OPTIONS.map(option => <option key={option.value} value={option.value}>{t(option.labelKey)}</option>)}
          </select>
        </label>
      </div>
      <button onClick={() => void save()}>{t('saveTimezone')}</button>
    </section>
  );
}

function UserCredentialsPanel({ currentUser, onCurrentUserChange }: { currentUser: User; onCurrentUserChange: (user: User) => void }) {
  const { t } = useI18n();
  const [users, setUsers] = useState<User[]>([]);
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [viewerUsername, setViewerUsername] = useState('');
  const [viewerPassword, setViewerPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const data = await api.users();
    setUsers(data);
    setAdminUsername(data.find(u => u.role === 'admin')?.username ?? '');
    setViewerUsername(data.find(u => u.role === 'viewer')?.username ?? '');
  }

  useEffect(() => { void load(); }, []);

  async function saveRole(role: 'admin' | 'viewer') {
    setMessage(null);
    const username = role === 'admin' ? adminUsername : viewerUsername;
    const password = role === 'admin' ? adminPassword : viewerPassword;
    const updated = await api.updateUserCredentials(role, { username, password: password.trim() ? password : null });
    if (role === 'admin') {
      setAdminPassword('');
      onCurrentUserChange(updated);
    } else {
      setViewerPassword('');
    }
    setMessage(role === 'admin' ? t('adminSaved') : t('viewerSaved'));
    await load();
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><UserCog size={20} /> {t('userAccess')}</h2></div>
      <p className="hint">{t('userAccessHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="credentials-grid">
        <div className="credential-card">
          <h3>{t('roleAdmin')}</h3>
          <label>{t('username')}<input value={adminUsername} onChange={e => setAdminUsername(e.target.value)} /></label>
          <label>{t('newPassword')}<input type="password" value={adminPassword} onChange={e => setAdminPassword(e.target.value)} placeholder={t('unchangedPlaceholder')} /></label>
          <button onClick={() => void saveRole('admin')}>{t('saveAdmin')}</button>
          <AdminTwoFaSettings user={currentUser} onUser={user => { onCurrentUserChange(user); void load(); }} />
        </div>
        <div className="credential-card">
          <h3>{t('roleViewer')}</h3>
          <label>{t('username')}<input value={viewerUsername} onChange={e => setViewerUsername(e.target.value)} /></label>
          <label>{t('newPassword')}<input type="password" value={viewerPassword} onChange={e => setViewerPassword(e.target.value)} placeholder={t('unchangedPlaceholder')} /></label>
          <button onClick={() => void saveRole('viewer')}>{t('saveViewer')}</button>
          <small>{t('viewerNoSetup')}</small>
        </div>
      </div>
      <table className="compact-table">
        <thead><tr><th>{t('role')}</th><th>{t('username')}</th><th>{t('twoFa')}</th><th>{t('active')}</th></tr></thead>
        <tbody>{users.map(u => <tr key={u.id}><td>{u.role === 'admin' ? t('roleAdmin') : t('roleViewer')}</td><td>{u.username}</td><td>{u.totp_enabled ? t('enabled') : t('disabled')}</td><td>{u.is_active ? t('yes') : t('no')}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

function FinanceSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<FinanceSettings>({ kwh_price_eur: 0.3, monthly_base_fee_eur: 0, investment_cost_eur: 0, battery_analysis_enabled: false, battery_cost_eur: 0, battery_capacity_kwh: 0, battery_roundtrip_efficiency: 0.85, currency_code: 'EUR' });
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setSettings(await api.financeSettings());
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updateFinanceSettings({
      kwh_price_eur: Number(settings.kwh_price_eur) || 0,
      monthly_base_fee_eur: Number(settings.monthly_base_fee_eur) || 0,
      investment_cost_eur: Number(settings.investment_cost_eur) || 0,
      battery_analysis_enabled: Boolean(settings.battery_analysis_enabled),
      battery_cost_eur: Number(settings.battery_cost_eur) || 0,
      battery_capacity_kwh: Number(settings.battery_capacity_kwh) || 0,
      battery_roundtrip_efficiency: Math.min(1, Math.max(0.5, Number(settings.battery_roundtrip_efficiency) || 0.85)),
      currency_code: normalizeCurrency(settings.currency_code),
    });
    setSettings(saved);
    setMessage(t('financeSaved'));
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Euro size={20} /> {t('financeValues')}</h2></div>
      <p className="hint">{t('financeHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label>{t('currency')}
          <select value={settings.currency_code} onChange={e => setSettings({ ...settings, currency_code: normalizeCurrency(e.target.value) })}>
            <option value="EUR">{t('currencyEur')}</option>
            <option value="USD">{t('currencyUsd')}</option>
            <option value="GBP">{t('currencyGbp')}</option>
          </select>
        </label>
        <label>{t('kwhPrice')} ({currencySymbol(settings.currency_code)}/kWh)<input type="number" min={0} step="0.0001" value={settings.kwh_price_eur} onChange={e => setSettings({ ...settings, kwh_price_eur: Number(e.target.value) })} placeholder="0,30" /></label>
        <label>{t('annualMonthlyBaseFee')} ({currencySymbol(settings.currency_code)}/{t('annualMonth')})<input type="number" min={0} step="0.01" value={settings.monthly_base_fee_eur || 0} onChange={e => setSettings({ ...settings, monthly_base_fee_eur: Number(e.target.value) })} /></label>
        <label>{t('investmentCost')} ({currencySymbol(settings.currency_code)})<input type="number" min={0} step="0.01" value={settings.investment_cost_eur} onChange={e => setSettings({ ...settings, investment_cost_eur: Number(e.target.value) })} placeholder="600" /></label>
        <label className="check"><input type="checkbox" checked={Boolean(settings.battery_analysis_enabled)} onChange={e => setSettings({ ...settings, battery_analysis_enabled: e.target.checked })} /> {t('enableBatteryAnalysis')}</label>
        <label>{t('batteryCost')} ({currencySymbol(settings.currency_code)})<input type="number" min={0} step="0.01" value={settings.battery_cost_eur ?? 0} onChange={e => setSettings({ ...settings, battery_cost_eur: Number(e.target.value) })} placeholder="1200" /></label>
        <label>{t('batteryCapacity')} (kWh)<input type="number" min={0} step="0.1" value={settings.battery_capacity_kwh ?? 0} onChange={e => setSettings({ ...settings, battery_capacity_kwh: Number(e.target.value) })} placeholder="2.0" /></label>
        <label>{t('batteryEfficiency')} (%)<input type="number" min={50} max={100} step="1" value={Math.round((settings.battery_roundtrip_efficiency ?? 0.85) * 100)} onChange={e => setSettings({ ...settings, battery_roundtrip_efficiency: (Number(e.target.value) || 85) / 100 })} placeholder="85" /></label>
      </div>
      <p className="hint">{t('feedInNotPaidHint')}</p>
      <p className="hint">{t('batteryEfficiencyHint')}</p>
      <p className="hint">{t('currencyHint')}</p>
      <button onClick={() => void save()}>{t('saveFinance')}</button>
    </section>
  );
}


function LoginSecuritySettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<LoginSecuritySettings>({
    enabled: false,
    max_failed_attempts: 5,
    block_minutes: 15,
    notify_on_block: false,
    trusted_proxies: [],
  });
  const [diagnostic, setDiagnostic] = useState<ClientIpDiagnostic | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setError(null);
    try {
      const [saved, info] = await Promise.all([api.loginSecuritySettings(), api.loginSecurityClientInfo()]);
      setSettings(saved);
      setDiagnostic(info);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      const saved = await api.updateLoginSecuritySettings({
        enabled: settings.enabled,
        max_failed_attempts: Math.max(3, Math.min(20, Number(settings.max_failed_attempts) || 5)),
        block_minutes: Math.max(1, Math.min(1440, Number(settings.block_minutes) || 15)),
        notify_on_block: settings.notify_on_block,
      });
      setSettings(saved);
      setDiagnostic(await api.loginSecurityClientInfo());
      setMessage(t('loginSecuritySaved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function refreshDiagnostic() {
    setError(null);
    setBusy(true);
    try {
      setDiagnostic(await api.loginSecurityClientInfo());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><ShieldCheck size={20} /> {t('loginSecurityTitle')}</h2></div>
      <p className="hint">{t('loginSecurityHint')}</p>
      <p className="hint strong-hint">{t('loginSecurityProxyHint')}</p>
      {message && <div className="info" role="status">{message}</div>}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ ...settings, enabled: e.target.checked })} /> {t('loginSecurityEnable')}</label>
        <label>{t('loginSecurityAttempts')}<input type="number" min={3} max={20} step={1} value={settings.max_failed_attempts} onChange={e => setSettings({ ...settings, max_failed_attempts: Number(e.target.value) })} /></label>
        <label>{t('loginSecurityBlockMinutes')}<input type="number" min={1} max={1440} step={1} value={settings.block_minutes} onChange={e => setSettings({ ...settings, block_minutes: Number(e.target.value) })} /></label>
        <label className="check"><input type="checkbox" checked={settings.notify_on_block} onChange={e => setSettings({ ...settings, notify_on_block: e.target.checked })} /> {t('loginSecurityNotify')}</label>
      </div>
      <p className="hint strong-hint">{t('loginSecurityTrustedProxiesHint')}</p>
      <div className="button-row">
        <button onClick={() => void save()} disabled={busy}>{t('loginSecuritySave')}</button>
        <button className="secondary" onClick={() => void refreshDiagnostic()} disabled={busy}>{t('loginSecurityRefresh')}</button>
      </div>
      {diagnostic && (
        <div className="info" style={{ marginTop: '1rem' }}>
          <strong>{t('loginSecurityDiagnostic')}</strong>
          <div><b>{t('loginSecurityDirectIp')}:</b> <code>{diagnostic.direct_ip}</code></div>
          <div><b>X-Real-IP:</b> <code>{diagnostic.x_real_ip || '—'}</code></div>
          <div><b>X-Forwarded-For:</b> <code>{diagnostic.x_forwarded_for || '—'}</code></div>
          <div><b>{t('loginSecurityResolvedIp')}:</b> <code>{diagnostic.resolved_client_ip}</code></div>
          <div><b>{t('loginSecurityTrustedActive')}:</b> <code>{diagnostic.trusted_proxies.length ? diagnostic.trusted_proxies.join(', ') : '—'}</code></div>
        </div>
      )}
    </section>
  );
}


function NotificationSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<NotificationSettings>({
    enabled: false,
    provider: 'pushover',
    system_alerts_enabled: true,
    stale_minutes: 10,
    recovery_notifications: true,
    daily_report_enabled: false,
    daily_report_time: '23:55',
    pushover_user_key: '',
    pushover_api_token: '',
    pushover_device: '',
    gotify_url: '',
    gotify_token: '',
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setSettings(await api.notificationSettings());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      const saved = await api.updateNotificationSettings({
        ...settings,
        stale_minutes: Math.max(2, Math.min(1440, Number(settings.stale_minutes) || 10)),
        daily_report_time: settings.daily_report_time || '23:55',
      });
      setSettings(saved);
      setMessage(t('notificationSaved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setMessage(null);
    setError(null);
    setBusy(true);
    try {
      await api.testNotification();
      setMessage(t('notificationTestSent'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Activity size={20} /> {t('notificationSettings')}</h2></div>
      <p className="hint">{t('notificationHint')}</p>
      <p className="hint strong-hint">{t('notificationFullOutageHint')}</p>
      {message && <div className="info" role="status">{message}</div>}
      {error && <div className="error" role="alert">{error}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ ...settings, enabled: e.target.checked })} /> {t('notificationEnable')}</label>
        <label>{t('notificationProvider')}
          <select value={settings.provider} onChange={e => setSettings({ ...settings, provider: e.target.value as 'pushover' | 'gotify' })}>
            <option value="pushover">Pushover</option>
            <option value="gotify">Gotify</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={settings.system_alerts_enabled} onChange={e => setSettings({ ...settings, system_alerts_enabled: e.target.checked })} /> {t('notificationSystemAlerts')}</label>
        <label>{t('notificationStaleMinutes')}<input type="number" min={2} max={1440} step={1} value={settings.stale_minutes} onChange={e => setSettings({ ...settings, stale_minutes: Number(e.target.value) })} /></label>
        <label className="check"><input type="checkbox" checked={settings.recovery_notifications} onChange={e => setSettings({ ...settings, recovery_notifications: e.target.checked })} /> {t('notificationRecovery')}</label>
        <label className="check"><input type="checkbox" checked={settings.daily_report_enabled} onChange={e => setSettings({ ...settings, daily_report_enabled: e.target.checked })} /> {t('notificationDailyReport')}</label>
        <label>{t('notificationDailyReportTime')}<input type="time" value={settings.daily_report_time} onChange={e => setSettings({ ...settings, daily_report_time: e.target.value })} /></label>
      </div>
      {settings.provider === 'pushover' ? (
        <div className="form-grid finance-form">
          <label>{t('pushoverUserKey')}<input type="password" value={settings.pushover_user_key || ''} onChange={e => setSettings({ ...settings, pushover_user_key: e.target.value })} placeholder={settings.pushover_user_key_set ? t('secretStored') : ''} autoComplete="off" /></label>
          <label>{t('pushoverApiToken')}<input type="password" value={settings.pushover_api_token || ''} onChange={e => setSettings({ ...settings, pushover_api_token: e.target.value })} placeholder={settings.pushover_api_token_set ? t('secretStored') : ''} autoComplete="off" /></label>
          <label>{t('pushoverDevice')}<input type="text" maxLength={25} pattern="[A-Za-z0-9_-]*" value={settings.pushover_device || ''} onChange={e => setSettings({ ...settings, pushover_device: e.target.value })} placeholder={t('pushoverDevicePlaceholder')} autoComplete="off" /></label>
        </div>
      ) : (
        <div className="form-grid finance-form">
          <label>{t('gotifyUrl')}<input type="url" value={settings.gotify_url || ''} onChange={e => setSettings({ ...settings, gotify_url: e.target.value })} placeholder="https://gotify.example.com" /></label>
          <label>{t('gotifyToken')}<input type="password" value={settings.gotify_token || ''} onChange={e => setSettings({ ...settings, gotify_token: e.target.value })} placeholder={settings.gotify_token_set ? t('secretStored') : ''} autoComplete="off" /></label>
        </div>
      )}
      <p className="hint">{t('notificationReportHint')}</p>
      <div className="button-row">
        <button onClick={() => void save()} disabled={busy}>{t('saveNotificationSettings')}</button>
        <button className="secondary" onClick={() => void test()} disabled={busy || !settings.enabled}>{t('sendTestNotification')}</button>
      </div>
    </section>
  );
}


function BackupSettingsPanel() {
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);

  async function createBackup() {
    setMessage(null);
    setError(null);
    if (password.length < 12) {
      setError(t('backupPasswordTooShort'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('backupPasswordMismatch'));
      return;
    }
    setBusy(true);
    try {
      const result = await api.createBackupDownload(password, confirmPassword);
      const filename = result.filename || `bpstracker-backup-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.tar.gz.bpsenc`;
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setPassword('');
      setConfirmPassword('');
      setMessage(t('backupDownloaded'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function restoreBackup() {
    setMessage(null);
    setError(null);
    if (!restoreFile) {
      setError(t('backupRestoreFileRequired'));
      return;
    }
    if (restorePassword.length < 12) {
      setError(t('backupPasswordTooShort'));
      return;
    }
    if (!window.confirm(t('backupRestoreConfirm'))) return;
    setRestoreBusy(true);
    try {
      const result = await api.restoreBackup(restoreFile, restorePassword);
      setRestoreFile(null);
      setRestorePassword('');
      const input = document.getElementById('backup-restore-file') as HTMLInputElement | null;
      if (input) input.value = '';
      setMessage(result.restart_recommended ? t('backupRestoreDoneRestart') : t('backupRestoreDone'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRestoreBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><ShieldCheck size={20} /> {t('backupSettings')}</h2></div>
      <p className="hint">{t('backupHint')}</p>
      <p className="hint strong-hint">{t('backupPasswordWarning')}</p>
      {message && <div className="info" role="status" aria-live="polite">{message}</div>}
      {error && <div className="error" role="alert">{error}</div>}

      <h3>{t('backupCreateTitle')}</h3>
      <div className="form-grid finance-form">
        <label>{t('backupPassword')}<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" /></label>
        <label>{t('backupConfirmPassword')}<input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" /></label>
      </div>
      <button disabled={busy || restoreBusy} onClick={() => void createBackup()}>{busy ? t('backupCreatingDownload') : t('createEncryptedBackup')}</button>

      <h3>{t('backupRestoreTitle')}</h3>
      <p className="hint">{t('backupRestoreHint')}</p>
      <p className="hint strong-hint">{t('backupRestoreEnvHint')}</p>
      <div className="form-grid finance-form">
        <label>{t('backupRestoreFile')}
          <input id="backup-restore-file" type="file" accept=".bpsenc,application/octet-stream" onChange={e => setRestoreFile(e.target.files?.[0] || null)} />
        </label>
        <label>{t('backupPassword')}<input type="password" value={restorePassword} onChange={e => setRestorePassword(e.target.value)} autoComplete="current-password" /></label>
      </div>
      <button className="danger" disabled={restoreBusy || busy || !restoreFile} onClick={() => void restoreBackup()}>{restoreBusy ? t('backupRestoring') : t('backupRestoreButton')}</button>
    </section>
  );
}

function RetentionSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<RetentionSettings>({ raw_retention_days: 30, daily_aggregates_forever: true, effective_raw_retention_hours: 30 * 24, live_data_max_hours: null, pi_zero_2w_mode: false });
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setSettings(await api.retentionSettings());
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updateRetentionSettings({
      raw_retention_days: Math.max(7, Math.min(3650, Number(settings.raw_retention_days) || 30)),
      daily_aggregates_forever: true,
    });
    setSettings(saved);
    setMessage(t('retentionSaved'));
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><History size={20} /> {t('retentionSettings')}</h2></div>
      <p className="hint">{t('retentionHint')}</p>
      {settings.pi_zero_2w_mode && <div className="info">{t('piZeroModeActive', { hours: settings.live_data_max_hours || settings.effective_raw_retention_hours || 24 })}</div>}
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label>{t('rawRetentionDays')} ({t('daysUnit')})
          <input type="number" min={7} max={3650} step={1} value={settings.raw_retention_days} onChange={e => setSettings({ ...settings, raw_retention_days: Number(e.target.value) })} />
        </label>
        <label>{t('dailyAggregates')}
          <input value={t('dailyAggregatesHint')} disabled />
        </label>
      </div>
      <p className="hint">{t('retentionCurrent', { days: settings.raw_retention_days })}</p>
      {settings.effective_raw_retention_hours && <p className="hint">{t('retentionEffectiveHours', { hours: settings.effective_raw_retention_hours })}</p>}
      <button onClick={() => void save()} disabled={Boolean(settings.pi_zero_2w_mode)}>{t('saveRetention')}</button>
    </section>
  );
}





function ResetValuesPanel() {
  const { t } = useI18n();
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reset() {
    setMessage(null);
    setError(null);
    if (confirmation.trim().toLowerCase() !== 'reset') {
      setError(t('resetValuesWarning'));
      return;
    }
    setBusy(true);
    try {
      const result = await api.resetValues(confirmation);
      setConfirmation('');
      setMessage(`${t('resetValuesDone')} (${result.deleted_measurements} / ${result.deleted_daily_summaries})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel danger-panel">
      <div className="panel-head"><h2><Trash2 size={20} /> {t('resetValuesSettings')}</h2></div>
      <p className="hint">{t('resetValuesHint')}</p>
      <p className="hint strong-hint">{t('resetValuesWarning')}</p>
      {message && <div className="info">{message}</div>}
      {error && <div className="error">{error}</div>}
      <div className="form-grid finance-form">
        <label>{t('resetConfirmationLabel')}<input value={confirmation} placeholder={t('resetValuesConfirmPlaceholder')} onChange={e => setConfirmation(e.target.value)} /></label>
      </div>
      <button className="danger" disabled={busy || confirmation.trim().toLowerCase() !== 'reset'} onClick={() => void reset()}>{busy ? t('wait') : t('resetValuesButton')}</button>
    </section>
  );
}

function SimulationSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<SimulationSettings>({ enabled: false, pv_peak_w: 800, baseload_day_w: 155, baseload_night_w: 90, household_profile: 'two_person_household' });
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setSettings(await api.simulationSettings());
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updateSimulationSettings({
      enabled: settings.enabled,
      pv_peak_w: Number(settings.pv_peak_w) || 800,
      baseload_day_w: Number(settings.baseload_day_w) || 0,
      baseload_night_w: Number(settings.baseload_night_w) || 0,
      household_profile: 'two_person_household',
    });
    setSettings(saved);
    setMessage(t('simulationSaved'));
  }

  return (
    <section className="panel simulation-settings-panel">
      <div className="panel-head"><h2><Activity size={20} /> {t('simulationSettings')}</h2></div>
      <p className="hint">{t('simulationHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ ...settings, enabled: e.target.checked })} /> {t('enableSimulation')}</label>
        <label>{t('simulationPvPeak')} (W)<input type="number" min={100} max={5000} step={10} value={settings.pv_peak_w ?? 800} onChange={e => setSettings({ ...settings, pv_peak_w: Number(e.target.value) })} placeholder="800" /><small>{t('simulationPvPeakHint')}</small></label>
        <label>{t('simulationBaseloadDay')} (W)<input type="number" min={0} max={5000} step={5} value={settings.baseload_day_w ?? 155} onChange={e => setSettings({ ...settings, baseload_day_w: Number(e.target.value) })} placeholder="155" /><small>{t('simulationBaseloadHint')}</small></label>
        <label>{t('simulationBaseloadNight')} (W)<input type="number" min={0} max={5000} step={5} value={settings.baseload_night_w ?? 90} onChange={e => setSettings({ ...settings, baseload_night_w: Number(e.target.value) })} placeholder="90" /><small>{t('simulationBaseloadHint')}</small></label>
      </div>
      <p className="hint">{t('simulationWarning')}</p>
      <button onClick={() => void save()}>{t('saveSimulation')}</button>
    </section>
  );
}


function PublicDashboardSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<PublicDashboardSettings>({ enabled: false, meter_number: '' });
  const [message, setMessage] = useState<string | null>(null);
  const publicUrl = typeof window === 'undefined' ? '/public/dashboard' : `${window.location.origin}/public/dashboard`;

  async function load() {
    setSettings(await api.publicDashboardSettings());
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updatePublicDashboardSettings({ enabled: settings.enabled, meter_number: (settings.meter_number || '').trim() || null });
    setSettings(saved);
    setMessage(t('publicDashboardSaved'));
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Activity size={20} /> {t('publicDashboardSettings')}</h2></div>
      <p className="hint">{t('publicDashboardHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ ...settings, enabled: e.target.checked })} /> {t('enablePublicDashboard')}</label>
        <label>{t('publicMeterNumber')}<input value={settings.meter_number || ''} onChange={e => setSettings({ ...settings, meter_number: e.target.value })} placeholder="DE-2026-001337" /></label>
      </div>
      <p className="hint">{t('publicDashboardDisabledHint')}</p>
      {settings.enabled && (
        <div className="api-preview">
          <p className="hint">{t('publicDashboardLink')}</p>
          <pre>{publicUrl}</pre>
          <a className="button" href="/public/dashboard" target="_blank" rel="noreferrer">{t('openPublicDashboard')}</a>
        </div>
      )}
      <button onClick={() => void save()}>{t('saveChanges')}</button>
    </section>
  );
}

function CurrentValuesApiSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<CurrentValuesApiSettings>({ enabled: false });
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  async function load() {
    setSettings(await api.currentValuesApiSettings());
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updateCurrentValuesApiSettings({ enabled: settings.enabled });
    setSettings(saved);
    setMessage(t('currentValuesApiSaved'));
    if (!saved.enabled) {
      setPreview(null);
      setPreviewError(null);
    }
  }

  async function loadPreview() {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      setPreview(await api.currentValues());
    } catch (error) {
      setPreview(null);
      setPreviewError(error instanceof Error ? error.message : String(error));
    } finally {
      setPreviewLoading(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Activity size={20} /> {t('currentValuesApiSettings')}</h2></div>
      <p className="hint">{t('currentValuesApiHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ enabled: e.target.checked })} /> {t('enableCurrentValuesApi')}</label>
      </div>
      <p className="hint">{t('currentValuesApiDisabledHint')}</p>
      <div className="button-row">
        <button onClick={() => void save()}>{t('saveCurrentValuesApi')}</button>
        {settings.enabled && (
          <button type="button" className="secondary" disabled={previewLoading} onClick={() => preview ? setPreview(null) : void loadPreview()}>
            {preview ? t('hideJsonPreview') : t('showJsonPreview')}
          </button>
        )}
        {settings.enabled && preview && (
          <button type="button" className="secondary" disabled={previewLoading} onClick={() => void loadPreview()}>{t('refreshJsonPreview')}</button>
        )}
      </div>
      {settings.enabled && (preview || previewError) && (
        <div className="api-preview">
          <p className="hint">{t('jsonPreviewHint')}</p>
          {previewError ? <div className="error">{previewError}</div> : <pre>{JSON.stringify(preview, null, 2)}</pre>}
        </div>
      )}
    </section>
  );
}

function OrtnetzSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<OrtnetzSettings>({ enabled: false, device_id: null, latitude: null, longitude: null, plant_capacity_kwp: null });
  const [status, setStatus] = useState<OrtnetzStatus>({});
  const [devices, setDevices] = useState<Device[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [loadedSettings, loadedStatus, loadedDevices] = await Promise.all([
      api.ortnetzSettings(),
      api.ortnetzStatus(),
      api.devices(),
    ]);
    setSettings(loadedSettings);
    setStatus(loadedStatus);
    setDevices(loadedDevices.filter(device => device.is_active && ['auto', 'shelly_3em_gen1', 'shelly_pro_3em_gen2'].includes(device.device_type)));
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    setError(null);
    try {
      const saved = await api.updateOrtnetzSettings(settings);
      setSettings(saved);
      setMessage(t('ortnetzSaved'));
      setStatus(await api.ortnetzStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function numericValue(value: string): number | null {
    if (!value.trim()) return null;
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Activity size={20} /> {t('ortnetzSettings')}</h2></div>
      <p className="hint">{t('ortnetzHint')}</p>
      {message && <div className="info">{message}</div>}
      {error && <div className="error">{error}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ ...settings, enabled: e.target.checked })} /> {t('enableOrtnetz')}</label>
        <label>{t('ortnetzMeter')}
          <select value={settings.device_id ?? ''} onChange={e => setSettings({ ...settings, device_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{t('ortnetzSelectMeter')}</option>
            {devices.map(device => <option key={device.id} value={device.id}>{device.name}{device.status?.detected_model ? ` – ${device.status.detected_model}` : ''}</option>)}
          </select>
        </label>
        <label>
          <span className="ortnetz-field-label">
            {t('ortnetzLatitude')}
            <a href="https://www.openstreetmap.org/" target="_blank" rel="noreferrer">OpenStreetMap</a>
          </span>
          <input inputMode="decimal" value={settings.latitude ?? ''} onChange={e => setSettings({ ...settings, latitude: numericValue(e.target.value) })} placeholder="50.12345" />
        </label>
        <label>{t('ortnetzLongitude')}<input inputMode="decimal" value={settings.longitude ?? ''} onChange={e => setSettings({ ...settings, longitude: numericValue(e.target.value) })} placeholder="12.12345" /></label>
        <label>{t('ortnetzPlantCapacity')}<input inputMode="decimal" value={settings.plant_capacity_kwp ?? ''} onChange={e => setSettings({ ...settings, plant_capacity_kwp: numericValue(e.target.value) })} placeholder="0.8" /></label>
      </div>
      <p className="hint">{t('ortnetzPrivacyHint')}</p>
      <button onClick={() => void save()}>{t('saveOrtnetz')}</button>
      <div className="api-preview">
        <p className="hint">{t('ortnetzStatus')}</p>
        <div>{t('ortnetzLastSuccess')}: {status.last_success_at ? new Date(status.last_success_at).toLocaleString() : '–'}</div>
        <div>HTTP: {status.last_http_status ?? '–'}</div>
        {status.last_error && <div className="error">{status.last_error}</div>}
        {status.last_response && <pre>{JSON.stringify(status.last_response, null, 2)}</pre>}
      </div>
    </section>
  );
}

function KindleDisplaySettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<KindleDisplaySettings>({ enabled: true });
  const [message, setMessage] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  async function load() {
    setSettings(await api.kindleDisplaySettings());
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const saved = await api.updateKindleDisplaySettings({ enabled: settings.enabled });
    setSettings(saved);
    setMessage(t('kindleDisplaySaved'));
    if (!saved.enabled) setShowPreview(false);
  }

  async function refreshPreview() {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      await api.refreshKindleDisplay();
      setPreviewNonce(Date.now());
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : t('kindleLoadFailed'));
    } finally {
      setPreviewLoading(false);
    }
  }

  function togglePreview() {
    const next = !showPreview;
    setShowPreview(next);
    if (next) void refreshPreview();
  }

  const previewUrl = `${api.kindlePreviewUrl()}?preview=${previewNonce}`;

  return (
    <section className="panel kindle-settings-panel">
      <div className="panel-head"><h2><Zap size={20} /> {t('kindleDisplaySettings')}</h2></div>
      <p className="hint">{t('kindleDisplayHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ enabled: e.target.checked })} /> {t('enableKindleDisplay')}</label>
      </div>
      <p className="hint">{t('kindleDisplayDisabledHint')}</p>
      <div className="button-row">
        <button onClick={() => void save()}>{t('saveKindleDisplay')}</button>
        {settings.enabled && (
          <button type="button" className="secondary" onClick={togglePreview}>
            {showPreview ? t('hideKindlePreview') : t('showKindlePreview')}
          </button>
        )}
        {settings.enabled && showPreview && (
          <button type="button" className="secondary" disabled={previewLoading} onClick={() => void refreshPreview()}>
            {previewLoading ? t('wait') : t('refreshKindlePreview')}
          </button>
        )}
      </div>
      {settings.enabled && showPreview && (
        <div className="kindle-preview">
          <p className="hint">{t('kindlePreviewHint')}</p>
          {previewError && <div className="error">{previewError}</div>}
          <img src={previewUrl} alt="Kindle display preview" />
        </div>
      )}
    </section>
  );
}

function AirSensorSettingsPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<AirSensorSettings>({
    enabled: false,
    host: '',
    altitude_m: null,
    weather_underground_enabled: false,
    weather_underground_station_id: '',
    weather_underground_api_key: '',
    weather_underground_upload_url: '',
  });
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const loaded = await api.airSensorSettings();
    setSettings({ ...loaded, weather_underground_api_key: '' });
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    const payload: AirSensorSettings = {
      enabled: settings.enabled,
      host: (settings.host || '').trim() || null,
      altitude_m: settings.altitude_m ?? null,
      weather_underground_enabled: Boolean(settings.weather_underground_enabled),
      weather_underground_station_id: (settings.weather_underground_station_id || '').trim() || null,
      weather_underground_upload_url: (settings.weather_underground_upload_url || '').trim() || null,
    };
    const apiKey = (settings.weather_underground_api_key || '').trim();
    if (apiKey) payload.weather_underground_api_key = apiKey;
    const saved = await api.updateAirSensorSettings(payload);
    setSettings({ ...saved, weather_underground_api_key: '' });
    setMessage(t('airSensorSaved'));
  }

  return (
    <section className="panel">
      <div className="panel-head"><h2><Wind size={20} /> {t('airSensorSettings')}</h2></div>
      <p className="hint">{t('airSensorHint')}</p>
      {message && <div className="info">{message}</div>}
      <div className="form-grid finance-form">
        <label className="check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings({ ...settings, enabled: e.target.checked })} /> {t('enableAirSensor')}</label>
        <label>{t('airSensorHost')}<input value={settings.host || ''} onChange={e => setSettings({ ...settings, host: e.target.value })} placeholder="192.168.178.60" /></label>
        <label>{t('airSensorAltitude')}<input type="number" value={settings.altitude_m ?? ''} onChange={e => setSettings({ ...settings, altitude_m: e.target.value === '' ? null : Number(e.target.value) })} placeholder="0" /></label>
        <label className="check"><input type="checkbox" checked={Boolean(settings.weather_underground_enabled)} onChange={e => setSettings({ ...settings, weather_underground_enabled: e.target.checked })} /> {t('enableWeatherUndergroundUpload')}</label>
        <label>{t('weatherUndergroundStation')}<input value={settings.weather_underground_station_id || ''} onChange={e => setSettings({ ...settings, weather_underground_station_id: e.target.value })} placeholder="IDORTMUN123" /></label>
        <label>{t('weatherUndergroundApiKey')}<input type="password" value={settings.weather_underground_api_key || ''} onChange={e => setSettings({ ...settings, weather_underground_api_key: e.target.value })} placeholder={settings.weather_underground_api_key_set ? t('unchangedPlaceholder') : ''} /></label>
        <label className="full-row">{t('weatherUndergroundUploadUrl')}<textarea value={settings.weather_underground_upload_url || ''} onChange={e => setSettings({ ...settings, weather_underground_upload_url: e.target.value })} rows={4} /></label>
      </div>
      <p className="hint">{t('weatherUndergroundHint')}</p>
      <button onClick={() => void save()}>{t('saveAirSensor')}</button>
    </section>
  );
}



function deviceTypeLabel(deviceType: DeviceType, t: Translator): string {
  const labels: Record<DeviceType, string> = {
    auto: t('autoDetection'),
    shelly_3em_gen1: 'Shelly 3EM Gen1',
    shelly_pro_3em_gen2: 'Shelly Pro/NG 3EM',
    shelly_2pm_gen4: 'Shelly 2PM Gen4',
    shelly_ng_generic: 'Shelly NG generisch',
  };
  return labels[deviceType] || deviceType;
}

function devicePurposeLabel(purpose: DevicePurpose, t: Translator): string {
  const labels: Record<DevicePurpose, string> = {
    auto: t('devicePurposeAuto'),
    grid: t('devicePurposeGrid'),
    solar: t('devicePurposeSolar'),
    consumer: t('devicePurposeConsumer'),
    ignored: t('devicePurposeIgnored'),
  };
  return labels[purpose] || purpose;
}

function DeviceSetupPanel() {
  const { t } = useI18n();
  const [devices, setDevices] = useState<Device[]>([]);
  const [form, setForm] = useState<DeviceForm>(emptyDevice);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<DeviceForm>(emptyDevice);
  const [clearEditPassword, setClearEditPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function load() { setDevices(await api.devices()); }
  useEffect(() => { void load(); }, []);

  async function save() {
    setMessage(null);
    await api.createDevice(devicePayloadFromForm(form));
    setForm(emptyDevice);
    setMessage(t('deviceSaved'));
    await load();
  }

  function startEdit(device: Device) {
    setMessage(null);
    setEditingId(device.id);
    setEditForm(deviceToForm(device));
    setClearEditPassword(false);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditForm(emptyDevice);
    setClearEditPassword(false);
  }

  async function saveEdit(id: number) {
    setMessage(null);
    const payload = {
      ...devicePayloadFromForm(editForm),
      clear_password: clearEditPassword
    };
    if (!editForm.password.trim()) payload.password = null;
    await api.updateDevice(id, payload);
    cancelEdit();
    setMessage(t('deviceUpdated'));
    await load();
  }

  async function test(id: number) {
    const result = await api.testDevice(id);
    setMessage(`${result.ok ? t('ok') : t('error')}: ${result.message}`);
  }

  async function poll(id: number) {
    await api.pollNow(id);
    setMessage(t('pollStarted'));
    await load();
  }

  async function remove(id: number) {
    if (!confirm(t('deleteConfirm'))) return;
    await api.deleteDevice(id);
    await load();
  }

  const deviceTypeSelect = (value: DeviceType, onChange: (value: DeviceType) => void) => (
    <select value={value} onChange={e => onChange(e.target.value as DeviceType)}>
      <option value="auto">{t('autoDetection')}</option>
      <option value="shelly_3em_gen1">Shelly 3EM Gen1</option>
      <option value="shelly_pro_3em_gen2">Shelly Pro/NG 3EM</option>
      <option value="shelly_2pm_gen4">Shelly 2PM Gen4</option>
      <option value="shelly_ng_generic">Shelly NG generisch</option>
    </select>
  );

  const devicePurposeSelect = (value: DevicePurpose, onChange: (value: DevicePurpose) => void) => (
    <select value={value} onChange={e => onChange(e.target.value as DevicePurpose)}>
      <option value="auto">{t('devicePurposeAuto')}</option>
      <option value="grid">{t('devicePurposeGrid')}</option>
      <option value="solar">{t('devicePurposeSolar')}</option>
      <option value="consumer">{t('devicePurposeConsumer')}</option>
      <option value="ignored">{t('devicePurposeIgnored')}</option>
    </select>
  );

  return (
    <div className="grid gap">
      {message && <div className="info">{message}</div>}
      <section className="panel">
        <h2>{t('newShellyDevice')}</h2>
        <div className="form-grid">
          <label>{t('name')}<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Hausanschluss" /></label>
          <label>{t('type')}{deviceTypeSelect(form.device_type, device_type => setForm({ ...form, device_type }))}</label>
          <label>{t('devicePurpose')}{devicePurposeSelect(form.purpose, purpose => setForm({ ...form, purpose }))}</label>
          <label>{t('ipHostname')}<input value={form.host} onChange={e => setForm({ ...form, host: e.target.value })} placeholder="192.168.178.50" /></label>
          <label>{t('channel')}<input value={form.channel} onChange={e => setForm({ ...form, channel: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="leer, 0 oder 1" /></label>
          <label>{t('shellyUserOptional')}<input value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} /></label>
          <label>{t('shellyPasswordOptional')}<input type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
          <label>{t('pollingSeconds')}<input type="number" min={5} value={form.poll_interval_seconds} onChange={e => setForm({ ...form, poll_interval_seconds: Number(e.target.value) })} /></label>
          <label className="check"><input type="checkbox" checked={form.is_active} onChange={e => setForm({ ...form, is_active: e.target.checked })} /> {t('active')}</label>
        </div>
        <p className="hint">{t('devicePurposeHint')}</p>
        <button onClick={() => void save()}><Plus size={16} /> {t('addDevice')}</button>
      </section>
      <section className="panel">
        <h2>{t('configuredDevices')}</h2>
        <table>
          <thead><tr><th>{t('name')}</th><th>{t('type')}</th><th>{t('devicePurpose')}</th><th>{t('host')}</th><th>{t('channel')}</th><th>{t('polling')}</th><th>{t('status')}</th><th>{t('actions')}</th></tr></thead>
          <tbody>
            {devices.map(device => editingId === device.id ? <tr key={device.id} className="edit-row">
              <td><input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} /></td>
              <td>{deviceTypeSelect(editForm.device_type, device_type => setEditForm({ ...editForm, device_type }))}</td>
              <td>{devicePurposeSelect(editForm.purpose, purpose => setEditForm({ ...editForm, purpose }))}</td>
              <td><input value={editForm.host} onChange={e => setEditForm({ ...editForm, host: e.target.value })} /></td>
              <td><input value={editForm.channel} onChange={e => setEditForm({ ...editForm, channel: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="leer, 0 oder 1" /></td>
              <td><input type="number" min={5} value={editForm.poll_interval_seconds} onChange={e => setEditForm({ ...editForm, poll_interval_seconds: Number(e.target.value) })} /></td>
              <td>
                <label className="check compact"><input type="checkbox" checked={editForm.is_active} onChange={e => setEditForm({ ...editForm, is_active: e.target.checked })} /> {t('active')}</label>
              </td>
              <td className="actions edit-actions">
                <label>{t('shellyUserOptional')}<input value={editForm.username} onChange={e => setEditForm({ ...editForm, username: e.target.value })} /></label>
                <label>{t('shellyPasswordOptional')}<input type="password" value={editForm.password} onChange={e => setEditForm({ ...editForm, password: e.target.value })} placeholder={t('unchangedPlaceholder')} /></label>
                <small>{t('passwordEditHint')}</small>
                <label className="check compact"><input type="checkbox" checked={clearEditPassword} onChange={e => setClearEditPassword(e.target.checked)} /> {t('clearShellyPassword')}</label>
                <div className="button-row">
                  <button onClick={() => void saveEdit(device.id)}>{t('saveChanges')}</button>
                  <button className="secondary" onClick={cancelEdit}>{t('cancel')}</button>
                </div>
              </td>
            </tr> : <tr key={device.id}>
              <td>{device.name}</td><td>{deviceTypeLabel(device.device_type, t)}</td><td>{devicePurposeLabel((device.purpose || 'auto') as DevicePurpose, t)}</td><td>{device.host}</td><td>{device.channel ?? t('all')}</td><td>{device.poll_interval_seconds}s</td>
              <td><span className={device.status?.online ? 'badge ok' : 'badge'}>{device.status?.online ? t('online') : t('offline')}</span></td>
              <td className="actions"><button onClick={() => startEdit(device)}>{t('edit')}</button><button onClick={() => void test(device.id)}>{t('test')}</button><button onClick={() => void poll(device.id)}>{t('pollNow')}</button><button className="danger" onClick={() => void remove(device.id)}><Trash2 size={14} /></button></td>
            </tr>)}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function AdminTwoFaSettings({ user, onUser }: { user: User; onUser: (user: User) => void }) {
  const { t } = useI18n();
  const [setup, setSetup] = useState<{ secret: string; provisioning_uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  async function startSetup() {
    setMessage(null);
    setRecoveryCodes([]);
    setSetup(await api.setup2fa());
  }

  async function enable() {
    const updated = await api.enable2fa(code);
    onUser(updated);
    setSetup(null);
    setCode('');
    setRecoveryCodes(updated.recovery_codes || []);
    setMessage(t('twoFaEnabledMessage'));
  }

  return (
    <div className="admin-twofa">
      {message && <div className="info">{message}</div>}
      <h4>{t('account2fa')}</h4>
      <p>{t('twoFaStatus')}: <strong>{user.totp_enabled ? t('enabled') : t('notActive')}</strong></p>
      <p className="hint">{t('twoFaHint')}</p>
      {!user.totp_enabled && !setup && <button onClick={() => void startSetup()}>{t('setup2fa')}</button>}
      {setup && <div className="twofa-box">
        <QRCodeSVG value={setup.provisioning_uri} size={180} />
        <p>Secret: <code>{setup.secret}</code></p>
        <label>{t('authenticatorCode')}<input value={code} onChange={e => setCode(e.target.value)} /></label>
        <button onClick={() => void enable()}>{t('enable2fa')}</button>
      </div>}
      {recoveryCodes.length > 0 && <div className="recovery-box">
        <h3>{t('recoveryCodes')}</h3>
        <p className="hint">{t('recoveryHint')}</p>
        <ul>{recoveryCodes.map(code => <li key={code}><code>{code}</code></li>)}</ul>
      </div>}
    </div>
  );
}
