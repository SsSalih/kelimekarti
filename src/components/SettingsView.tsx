import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Cloud,
  CloudOff,
  Compass,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Volume2,
  Download,
  Upload,
  Sparkles,
  Trash2,
  Sun,
  Moon,
  Monitor,
  Sliders,
  LogOut,
  LogIn,
  UserPlus,
  Server,
  Smartphone,
  FileSpreadsheet,
} from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { getAvailableEnglishVoices, speakEnglish } from '../lib/tts';
import { playHintClick } from '../lib/audio';
import { isNativeCapacitor } from '../lib/serverSync';
import { APP_VERSION, GITHUB_REPO, checkForAppUpdate, type AppUpdateInfo } from '../lib/appUpdater';
import { SEED_WORDS } from '../lib/seedData';
import { DAILY_GOAL_OPTIONS, DEFAULT_DAILY_GOAL } from '../lib/roadmap';
import { findDuplicateSummary } from '../lib/deduplicate';
import { exportWordsToCsv, parseTabularWords } from '../lib/csvImport';
import { pinWordWidget } from '../lib/nextLesson';
import {
  DEFAULT_REMINDER_TIMES,
  MAX_REMINDER_TIMES,
  sendTestReminderNotification,
} from '../lib/reminders';
import { HelpSettings } from './HelpSettings';
import { PlacementTestModal } from './PlacementTestModal';
import type { AppSettings, SyncStatus } from '../types/vocab';

interface SettingsViewProps {
  onToast: (msg: string) => void;
}

const SYNC_BADGE_META: Record<
  SyncStatus['state'],
  { label: string; className: string; icon: 'local' | 'idle' | 'syncing' | 'offline' | 'error' }
> = {
  local_only: {
    label: 'Yalnızca Cihazda',
    className: 'border-border bg-surface-elevated text-ink-muted',
    icon: 'local',
  },
  idle: {
    label: 'Senkron',
    className: 'border-emerald/40 bg-[var(--emerald-soft)] text-emerald',
    icon: 'idle',
  },
  syncing: {
    label: 'Senkronize Ediliyor',
    className: 'border-amber/40 bg-[var(--amber-soft)] text-amber',
    icon: 'syncing',
  },
  offline: {
    label: 'Çevrimdışı',
    className: 'border-amber/40 bg-[var(--amber-soft)] text-amber',
    icon: 'offline',
  },
  error: {
    label: 'Hata',
    className: 'border-terracotta/40 bg-[var(--terracotta-soft)] text-terracotta',
    icon: 'error',
  },
};

const TTS_RATES = [
  { value: 0.75, label: '0.75x' },
  { value: 0.95, label: '0.95x' },
  { value: 1.15, label: '1.15x' },
];

const THEME_OPTIONS: Array<{ value: AppSettings['theme']; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Açık Kağıt', icon: Sun },
  { value: 'dark', label: 'Gece Masası', icon: Moon },
  { value: 'system', label: 'Sistem', icon: Monitor },
];

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Henüz senkronize edilmedi';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Henüz senkronize edilmedi';
  return date.toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getBackupDateSuffix(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={[
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors',
          checked ? 'border-emerald bg-emerald' : 'border-border bg-surface-elevated',
        ].join(' ')}
      >
        <span
          className={[
            'inline-block h-4.5 w-4.5 transform rounded-full bg-surface shadow-sm transition-transform',
            checked ? 'translate-x-5' : 'translate-x-0.5',
          ].join(' ')}
        />
      </button>
    </div>
  );
}

export function SettingsView({ onToast }: SettingsViewProps) {
  const {
    settings,
    syncStatus,
    serverConfig,
    syncConfig,
    words,
    updateSettings,
    saveServerConfig,
    testServerConnection,
    saveSyncConfig,
    signInSupabase,
    signUpSupabase,
    signOutSupabase,
    triggerSync,
    exportBackupJson,
    importBackupJson,
    loadSeedDeck,
    resetAllData,
    deduplicateDeck,
    importTabularWords,
  } = useVocab();

  const [placementOpen, setPlacementOpen] = useState(false);
  const [dedupBusy, setDedupBusy] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [voicesVersion, setVoicesVersion] = useState(0);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const duplicateSummary = useMemo(() => findDuplicateSummary(words), [words]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const onVoicesChanged = () => setVoicesVersion((v) => v + 1);
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', onVoicesChanged);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', onVoicesChanged);
      };
    } catch {
      return undefined;
    }
  }, []);

  const availableVoices = useMemo(
    () => getAvailableEnglishVoices(settings.ttsAccent),
    [settings.ttsAccent, voicesVersion],
  );

  const [serverUrl, setServerUrl] = useState(serverConfig.serverUrl);
  const [serverApiKey, setServerApiKey] = useState(serverConfig.apiKey ?? '');
  const [serverEnabled, setServerEnabled] = useState(serverConfig.enabled);
  const [serverBusy, setServerBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [supabaseOpen, setSupabaseOpen] = useState(false);
  const [serverIsOpen, setServerIsOpen] = useState(false);

  useEffect(() => {
    if (!serverConfig.enabled || !serverConfig.serverUrl) {
      setServerIsOpen(false);
      return;
    }
    let active = true;
    void testServerConnection(serverConfig).then((check) => {
      if (active) setServerIsOpen(check.ok && check.authRequired === false);
    });
    return () => {
      active = false;
    };
  }, [serverConfig, testServerConnection]);

  const [supabaseUrl, setSupabaseUrl] = useState(syncConfig?.supabaseUrl ?? '');
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(syncConfig?.supabaseAnonKey ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateInfo | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAndroidApk = isNativeCapacitor();

  const handleCheckUpdate = async () => {
    setUpdateChecking(true);
    setUpdateError(null);
    try {
      const info = await checkForAppUpdate(true);
      setUpdateResult(info);
      if (info.hasUpdate) {
        onToast(`Yeni sürüm bulundu: v${info.latestVersion}`);
      } else {
        onToast('En güncel sürümü kullanıyorsun');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Güncelleme kontrol edilemedi.';
      setUpdateError(msg);
      onToast(msg);
    } finally {
      setUpdateChecking(false);
    }
  };

  const badge =
    syncStatus.mode === 'server' && syncStatus.state === 'idle'
      ? { ...SYNC_BADGE_META.idle, label: 'Sunucuya Bağlı' }
      : syncStatus.mode === 'server' && syncStatus.state === 'error'
        ? { ...SYNC_BADGE_META.error, label: 'Sunucuya Ulaşılamıyor' }
        : SYNC_BADGE_META[syncStatus.state];
  const hasConfig = Boolean(syncConfig?.supabaseUrl && syncConfig?.supabaseAnonKey);

  const handleSaveServerConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const trimmedUrl = serverUrl.trim().replace(/\/+$/, '');
    const trimmedKey = serverApiKey.trim();

    if (!serverEnabled) {
      await saveServerConfig({
        serverUrl: trimmedUrl,
        apiKey: trimmedKey,
        enabled: false,
      });
      onToast('Sunucu senkronizasyonu kapatıldı');
      return;
    }

    if (!trimmedUrl) {
      setServerError('Lütfen sunucu adresini gir (ör. http://100.88.190.73:8080).');
      return;
    }

    setServerBusy(true);
    try {
      const check = await testServerConnection({
        serverUrl: trimmedUrl,
        apiKey: trimmedKey,
        enabled: true,
      });
      if (!check.ok) {
        setServerError(check.error || 'Sunucuya ulaşılamadı.');
        onToast(check.error || 'Sunucuya ulaşılamadı');
        return;
      }
      await saveServerConfig({
        serverUrl: trimmedUrl,
        apiKey: trimmedKey,
        enabled: true,
      });
      onToast(`Sunucuya bağlandı (${check.wordsCount ?? 0} kelime)`);
    } finally {
      setServerBusy(false);
    }
  };

  const handleToggleServerEnabled = async (next: boolean) => {
    setServerEnabled(next);
    setServerError(null);
    await saveServerConfig({
      serverUrl: serverUrl.trim().replace(/\/+$/, ''),
      apiKey: serverApiKey.trim(),
      enabled: next,
    });
    onToast(next ? 'Sunucu senkronizasyonu açıldı' : 'Sunucu senkronizasyonu kapatıldı');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const url = supabaseUrl.trim();
    const key = supabaseAnonKey.trim();
    if (!url && !key) {
      await saveSyncConfig(null);
      onToast('Supabase bağlantısı temizlendi (Yalnızca Cihazda)');
      return;
    }
    if (!url || !key) {
      setAuthError('Lütfen hem Supabase URL hem de Anon Key alanını doldur.');
      return;
    }
    await saveSyncConfig({ supabaseUrl: url, supabaseAnonKey: key });
    onToast('Supabase bağlantı ayarları kaydedildi');
  };

  const handleAuth = async (mode: 'signin' | 'signup') => {
    setAuthError(null);
    if (!email.trim() || !password) {
      setAuthError('E-posta ve şifre gerekli.');
      return;
    }
    setAuthBusy(true);
    try {
      const res =
        mode === 'signin'
          ? await signInSupabase(email.trim(), password)
          : await signUpSupabase(email.trim(), password);
      if (res.error) {
        setAuthError(res.error);
      } else {
        setPassword('');
        onToast(
          mode === 'signin'
            ? 'Giriş yapıldı, senkronizasyon başlatıldı'
            : 'Kayıt oluşturuldu! E-postanı doğrulamayı unutma.'
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutSupabase();
      onToast('Oturum kapatıldı');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleManualSync = async () => {
    setAuthBusy(true);
    try {
      await triggerSync();
      onToast('Bulut senkronizasyonu tamamlandı');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleExport = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `murekkep-yedek-${getBackupDateSuffix()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('Yedek dosyası indirildi');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const { wordsImported, logsImported } = await importBackupJson(text);
      onToast(`${wordsImported} kelime ve ${logsImported} kayıt içe aktarıldı`);
    } catch {
      onToast('Yedek dosyası okunamadı. Geçerli bir JSON seç.');
    }
  };

  const handleLoadSeeds = async () => {
    const added = await loadSeedDeck(undefined, { status: 'learning', shuffle: false });
    if (added > 0) {
      onToast(`${added} örnek kelime desteye eklendi`);
    } else {
      onToast('Örnek kelimelerin tamamı zaten destende mevcut');
    }
  };

  const handleReset = async () => {
    await resetAllData();
    setConfirmReset(false);
    onToast('Tüm yerel veriler sıfırlandı');
  };

  const handleTestTts = () => {
    speakEnglish('Ephemeral memory fades gently without fresh ink.', {
      rate: settings.ttsRate,
      accent: settings.ttsAccent,
      voiceName: settings.ttsVoiceName,
    });
  };

  const reminderTimes = settings.reminderTimes ?? [...DEFAULT_REMINDER_TIMES];

  const handlePinWidget = async () => {
    if (!(await pinWordWidget())) {
      onToast('Ana ekrana uzun basıp Widget’lar listesinden Mürekkep’i seç.');
    }
  };

  const handleTestReminder = async () => {
    setReminderBusy(true);
    try {
      const res = await sendTestReminderNotification(
        settings.dailyGoalWords ?? DEFAULT_DAILY_GOAL,
      );
      onToast(res.message);
    } finally {
      setReminderBusy(false);
    }
  };

  const handleDeduplicate = async () => {
    setDedupBusy(true);
    try {
      const res = await deduplicateDeck();
      if (res.removedCount > 0) {
        onToast(`${res.removedCount} mükerrer kayıt temizlendi · ${res.remainingCount} benzersiz kelime`);
      } else {
        onToast(`Mükerrer kayıt bulunamadı (${res.remainingCount} benzersiz kelime)`);
      }
    } catch {
      onToast('Tekilleştirme sırasında bir sorun oluştu.');
    } finally {
      setDedupBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportWordsToCsv(words);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `murekkep-kelimeler-${getBackupDateSuffix()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('CSV dosyası indirildi');
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseTabularWords(text);
      if (parsed.rows.length === 0) {
        onToast('Geçerli kelime satırı bulunamadı (en, tr biçimini kontrol et).');
        return;
      }
      const res = await importTabularWords(parsed.rows);
      onToast(
        `${res.added} yeni eklendi, ${res.updated} deftere alındı` +
          (res.skipped > 0 ? ` (${res.skipped} atlandı)` : ''),
      );
    } catch {
      onToast('CSV/TSV dosyası okunamadı.');
    }
  };

  return (
    <div className="space-y-4">
      <header className="pt-1">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
          Tercihler &amp; Bulut
        </p>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
          Ayarlar
        </h1>
      </header>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-5">
      {/* Left column: Sunucu Bağlantısı, Supabase, Uygulama & Güncellemeler */}
      <div className="min-w-0 space-y-4">
      {/* 1. Linux Sunucu Bağlantısı (Kendi Sunucun) */}
      <section className="paper-card min-w-0 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-ink" />
            <div>
              <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
                Sunucu Bağlantısı
              </h2>
              <p className="text-xs text-ink-muted">Kendi Linux sunucunda SQLite senkronizasyonu</p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badge.className}`}
          >
            {badge.icon === 'syncing' && <RefreshCw className="h-3 w-3 animate-spin" />}
            {badge.icon === 'idle' && <CheckCircle2 className="h-3 w-3" />}
            {badge.icon === 'offline' && <CloudOff className="h-3 w-3" />}
            {badge.icon === 'error' && <AlertCircle className="h-3 w-3" />}
            {badge.label}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated/70 px-3 py-2 text-xs text-ink-muted">
          <span>Son eşitleme: {formatSyncTime(syncStatus.lastSyncedAt)}</span>
          {syncStatus.pendingCount > 0 && (
            <span className="font-mono text-amber">{syncStatus.pendingCount} bekleyen</span>
          )}
        </div>

        <div className="mt-1 divide-y divide-border">
          <ToggleRow
            label="Sunucu Senkronizasyonu Aktif"
            description="Eklediğin kelimeler, tekrarlar, gramer ilerlemesi ve ayarların otomatik olarak sunucuna kaydedilir ve cihazlarınla eşitlenir."
            checked={serverEnabled}
            onChange={(next) => {
              void handleToggleServerEnabled(next);
            }}
          />
        </div>

        {serverIsOpen && (
          <p className="mt-2 rounded-xl border border-amber/40 bg-[var(--amber-soft)] px-3 py-2 text-xs leading-relaxed text-ink">
            Sunucunda API anahtarı yok: adresini bilen herkes kelimelerini okuyup değiştirebilir. Sunucuda{' '}
            <code className="font-mono">MUREKKEP_API_KEY</code> tanımla, aynı anahtarı aşağıya yaz.
          </p>
        )}

        {(serverError || syncStatus.errorMessage) && (
          <p className="mt-2 rounded-xl border border-terracotta/30 bg-[var(--terracotta-soft)] px-3 py-2 text-xs text-terracotta">
            {serverError || syncStatus.errorMessage}
          </p>
        )}

        <form onSubmit={handleSaveServerConfig} className="mt-3 space-y-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted" htmlFor="server-url">
              Sunucu Adresi
            </label>
            <input
              id="server-url"
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://100.88.190.73:8080"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-ink-muted">
              Varsayılan adres Tailscale adresidir: telefonda Tailscale bağlıyken evde de dışarıda da çalışır.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted" htmlFor="server-key">
              API Anahtarı (İsteğe Bağlı)
            </label>
            <input
              id="server-key"
              type="password"
              value={serverApiKey}
              onChange={(e) => setServerApiKey(e.target.value)}
              placeholder="Sunucuda MUREKKEP_API_KEY tanımlıysa gir"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="submit"
              disabled={serverBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink px-3 py-2.5 text-xs font-semibold text-surface transition-opacity disabled:opacity-60"
            >
              {serverBusy ? 'Bağlanıyor…' : 'Kaydet & Bağlan'}
            </button>
            <button
              type="button"
              disabled={authBusy || serverBusy || !serverEnabled || syncStatus.state === 'syncing'}
              onClick={handleManualSync}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncStatus.state === 'syncing' ? 'animate-spin' : ''}`}
              />
              Şimdi Eşitle
            </button>
          </div>
        </form>
      </section>

      {/* Alternatif: Bulut Senkronizasyonu (Supabase) */}
      <section className="paper-card min-w-0 rounded-2xl p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setSupabaseOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-ink-muted" />
            <div>
              <h2 className="font-serif text-base font-semibold leading-tight text-ink">
                Alternatif: Supabase Bulut Senkronizasyonu
              </h2>
              <p className="text-xs text-ink-muted">Kendi sunucun yerine Supabase kullanmak istersen</p>
            </div>
          </div>
          {supabaseOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-ink-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" />
          )}
        </button>

        {supabaseOpen && (
        <div className="mt-4 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated/70 px-3 py-2 text-xs text-ink-muted">
          <span>Son eşitleme: {formatSyncTime(syncStatus.lastSyncedAt)}</span>
          {syncStatus.pendingCount > 0 && (
            <span className="font-mono text-amber">{syncStatus.pendingCount} bekleyen</span>
          )}
        </div>

        {/* Supabase credentials */}
        <form onSubmit={handleSaveConfig} className="mt-3 space-y-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted" htmlFor="supa-url">
              Supabase URL
            </label>
            <input
              id="supa-url"
              type="url"
              value={supabaseUrl}
              onChange={(e) => setSupabaseUrl(e.target.value)}
              placeholder="https://proje-id.supabase.co"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted" htmlFor="supa-key">
              Anon Key
            </label>
            <input
              id="supa-key"
              type="password"
              value={supabaseAnonKey}
              onChange={(e) => setSupabaseAnonKey(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIs..."
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
          >
            Bağlantıyı Kaydet
          </button>
        </form>

        {/* Auth section */}
        <div className="mt-4 border-t border-border pt-4">
          {syncStatus.userEmail ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald/30 bg-[var(--emerald-soft)] px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-emerald">Bağlı Hesap</p>
                  <p className="truncate font-mono text-xs text-ink">{syncStatus.userEmail}</p>
                </div>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={authBusy || syncStatus.state === 'syncing'}
                  onClick={handleManualSync}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink px-3 py-2.5 text-xs font-semibold text-surface transition-opacity disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncStatus.state === 'syncing' ? 'animate-spin' : ''}`}
                  />
                  Şimdi Senkronize Et
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSignOut}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-terracotta/50 hover:text-terracotta disabled:opacity-60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Çıkış Yap
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-ink">
                Hesap ile Giriş / Kayıt
              </p>
              {!hasConfig && (
                <p className="text-[11px] text-ink-muted">
                  Önce yukarıdan Supabase URL ve Anon Key bilgilerini kaydedip ardından giriş yapabilirsin.
                </p>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="E-posta"
                  autoComplete="email"
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink focus:outline-none"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Şifre"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink focus:outline-none"
                />
              </div>

              {authError && (
                <p className="text-xs text-terracotta">{authError}</p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!hasConfig || authBusy}
                  onClick={() => handleAuth('signin')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink px-3 py-2.5 text-xs font-semibold text-surface transition-opacity disabled:opacity-45"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Giriş Yap
                </button>
                <button
                  type="button"
                  disabled={!hasConfig || authBusy}
                  onClick={() => handleAuth('signup')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40 disabled:opacity-45"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Kayıt Ol
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Expandable setup guide */}
        <div className="mt-4 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left text-xs font-semibold text-ink-muted hover:text-ink"
          >
            <span>Supabase Kurulum Rehberi</span>
            {guideOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {guideOpen && (
            <div className="mt-2.5 space-y-2 rounded-xl border border-border bg-surface-elevated/70 p-3 text-xs leading-relaxed text-ink-muted">
              <p>
                <strong className="text-ink">1.</strong> Ücretsiz bir Supabase projesi oluştur ve{' '}
                <code className="rounded bg-surface px-1 font-mono text-[11px] text-ink">
                  supabase/schema.sql
                </code>{' '}
                dosyasını SQL Editor’de çalıştır. Bu işlem tabloları ve satır bazlı güvenlik (RLS) politikalarını kurar.
              </p>
              <p>
                <strong className="text-ink">2.</strong> Project Settings → API bölümündeki URL ve{' '}
                <code className="rounded bg-surface px-1 font-mono text-[11px] text-ink">anon</code>{' '}
                anahtarını yukarıdaki alana yapıştırabilir ya da yerel geliştirmede{' '}
                <code className="rounded bg-surface px-1 font-mono text-[11px] text-ink">
                  .env.local
                </code>{' '}
                dosyasına{' '}
                <code className="rounded bg-surface px-1 font-mono text-[11px] text-ink">
                  VITE_SUPABASE_URL
                </code>{' '}
                ve{' '}
                <code className="rounded bg-surface px-1 font-mono text-[11px] text-ink">
                  VITE_SUPABASE_ANON_KEY
                </code>{' '}
                olarak ekleyebilirsin.
              </p>
              <p>
                <strong className="text-ink">3.</strong> Uygulama çevrimdışı önceliklidir: bağlantın olmasa bile tüm değişikliklerin cihazında saklanır, çevrimiçi olduğunda en güncel kayıt korunarak eşitlenir.
              </p>
            </div>
          )}
        </div>
        </div>
        )}
      </section>

      {/* 4. Uygulama & Güncellemeler */}
      <section className="paper-card min-w-0 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-ink" />
            <div>
              <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
                Uygulama &amp; Güncellemeler
              </h2>
              <p className="text-xs text-ink-muted">Sürüm bilgisi ve APK güncelleme kontrolü</p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-semibold text-ink-muted">
            {isAndroidApk ? 'Android APK' : 'Web / PWA'}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated/70 px-3 py-2 text-xs">
          <span className="text-ink-muted">Kurulu sürüm</span>
          <span className="font-mono font-semibold text-ink">v{APP_VERSION}</span>
        </div>

        {updateError && (
          <p className="mt-2 rounded-xl border border-terracotta/30 bg-[var(--terracotta-soft)] px-3 py-2 text-xs text-terracotta">
            {updateError}
          </p>
        )}

        {updateResult && !updateResult.hasUpdate && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald/35 bg-[var(--emerald-soft)] px-3 py-2 text-xs font-medium text-emerald">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>En güncel sürümü kullanıyorsun (v{updateResult.latestVersion})</span>
          </div>
        )}

        {updateResult?.hasUpdate && (
          <div className="mt-2 space-y-2 rounded-xl border border-amber/40 bg-[var(--amber-soft)] p-3">
            <p className="text-xs font-semibold text-ink">
              Yeni sürüm bulundu: v{updateResult.latestVersion}
            </p>
            {isAndroidApk ? (
              <a
                href={updateResult.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber px-3 py-2 text-xs font-semibold text-[#FFFDF8] transition-opacity hover:opacity-90"
              >
                <Download className="h-4 w-4" />
                APK İndir &amp; Güncelle
              </a>
            ) : (
              <p className="text-xs leading-relaxed text-ink-muted">
                Web sürümü sunucudan gelir. Sunucuda{' '}
                <code className="break-all font-mono text-ink">sh scripts/sunucu-guncelle.sh</code>{' '}
                çalıştır, sonra bu sayfayı yenile.
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={updateChecking}
          onClick={() => {
            void handleCheckUpdate();
          }}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
          {updateChecking ? 'Kontrol ediliyor…' : 'Güncellemeleri Kontrol Et'}
        </button>

        <p className="mt-3 text-[11px] leading-relaxed text-ink-muted">
          Obtainium ile otomatik takip için repo adresi:{' '}
          <code className="rounded bg-surface-elevated px-1 py-0.5 font-mono text-[11px] text-ink break-all">
            https://github.com/{GITHUB_REPO}
          </code>
        </p>
      </section>
      </div>

      {/* Right column: Öğrenme & Deneysel Ayarlar, Veri & Yedekleme */}
      <div className="min-w-0 space-y-4">
      {/* 2. Öğrenme & Deneysel Ayarlar */}
      <section className="paper-card min-w-0 rounded-2xl p-4 sm:p-5">
        <div className="mb-2 flex items-center gap-2">
          <Sliders className="h-5 w-5 text-ink" />
          <div>
            <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
              Öğrenme &amp; Deneysel Ayarlar
            </h2>
            <p className="text-xs text-ink-muted">Değerlendirme, ses ve görünüm tercihlerin</p>
          </div>
        </div>

        <div className="divide-y divide-border">
          <ToggleRow
            label="Akıllı Türkçe Toleransı"
            description="Ş/s, ğ/g, ı/i gibi Türkçe harf farkları ve küçük yazım hatalarını 'Yakın Doğru' olarak kabul eder."
            checked={settings.fuzzyTolerance}
            onChange={(fuzzyTolerance) => updateSettings({ fuzzyTolerance })}
          />

          <ToggleRow
            label="Yapışkan Tekrar"
            description="Yanlış bilinen kelimeleri aynı seans içinde 2–3 kart sonra pekiştirme için yeniden önüne getirir."
            checked={settings.stickyRetryEnabled}
            onChange={(stickyRetryEnabled) => updateSettings({ stickyRetryEnabled })}
          />

          <ToggleRow
            label="Hassas Kelimeleri Gizle"
            description="Şiddet, cinsellik ve küfür içeren kelimeler listelerde ve tekrarlarda görünmez. İlerlemeleri silinmez."
            checked={settings.hideSensitiveWords === true}
            onChange={(hideSensitiveWords) => updateSettings({ hideSensitiveWords })}
          />

          {/* Daily Goal selector */}
          <div className="py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-ink">Günlük Hedef Kelime</p>
                <p className="text-xs text-ink-muted">
                  A1→C2 öğrenme yol haritanda her gün çalışmayı hedeflediğin kelime sayısı.
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
                {settings.dailyGoalWords ?? DEFAULT_DAILY_GOAL} kelime
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {DAILY_GOAL_OPTIONS.map((goal) => {
                const active = (settings.dailyGoalWords ?? DEFAULT_DAILY_GOAL) === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => updateSettings({ dailyGoalWords: goal })}
                    className={[
                      'rounded-full border px-3 py-1.5 font-mono text-xs font-semibold transition-colors cursor-pointer',
                      active
                        ? 'border-ink bg-ink text-surface shadow-sm'
                        : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/40 hover:text-ink',
                    ].join(' ')}
                  >
                    {goal}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Placement Test trigger */}
          <div className="py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">Seviye Tespit Sınavı</p>
                <p className="text-xs text-ink-muted">
                  A1–C2 arası 12 soruluk kısa sınavla başlangıç seviyeni belirle.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlacementOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-terracotta/40 bg-[var(--terracotta-soft)] px-3 py-2 text-xs font-semibold text-terracotta transition-transform active:scale-[0.98]"
              >
                <Compass className="h-3.5 w-3.5" />
                Sınavı Başlat
              </button>
            </div>
          </div>

          {/* Reminder controls */}
          <div className="py-2">
            <ToggleRow
              label="Gün İçi Hatırlatmalar"
              description={
                isAndroidApk
                  ? 'Seçtiğin saatlerde bildirim gönderir. O günkü hedefini tamamlayınca susar.'
                  : 'Seçtiğin saatlerde, yalnızca bu sayfa açıkken bildirim gönderir. Telefonda APK, kapalıyken de hatırlatır.'
              }
              checked={Boolean(settings.reminderEnabled)}
              onChange={(reminderEnabled) => updateSettings({ reminderEnabled })}
            />
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Saatler:</span>
              </span>
              {reminderTimes.map((time, index) => (
                <span
                  key={index}
                  className="inline-flex items-center rounded-xl border border-border bg-surface focus-within:border-ink"
                >
                  <input
                    type="time"
                    aria-label={`${index + 1}. hatırlatma saati`}
                    value={time}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (!value) return;
                      void updateSettings({
                        reminderTimes: reminderTimes.map((old, i) => (i === index ? value : old)),
                      });
                    }}
                    className="bg-transparent py-1.5 pl-2.5 pr-1 font-mono text-xs text-ink focus:outline-none"
                  />
                  {reminderTimes.length > 1 && (
                    <button
                      type="button"
                      aria-label={`${time} hatırlatmasını sil`}
                      onClick={() =>
                        void updateSettings({
                          reminderTimes: reminderTimes.filter((_, i) => i !== index),
                        })
                      }
                      className="px-2 py-1.5 text-sm leading-none text-ink-muted hover:text-terracotta"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
              {reminderTimes.length < MAX_REMINDER_TIMES && (
                <button
                  type="button"
                  onClick={() => {
                    const free = ['12:00', '18:00', '08:30', '21:30', '10:00', '15:00', '20:00'].find(
                      (time) => !reminderTimes.includes(time),
                    );
                    if (free) void updateSettings({ reminderTimes: [...reminderTimes, free] });
                  }}
                  className="rounded-xl border border-dashed border-border px-3 py-1.5 text-xs font-semibold text-ink-muted hover:border-ink/40 hover:text-ink"
                >
                  + Saat ekle
                </button>
              )}
              <button
                type="button"
                disabled={reminderBusy}
                onClick={() => void handleTestReminder()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink/40 disabled:opacity-50"
              >
                <Bell className="h-3.5 w-3.5" />
                {reminderBusy ? 'Gönderiliyor…' : 'Test Bildirimi Gönder'}
              </button>
            </div>
          </div>

          {/* Home screen widget */}
          {isAndroidApk && (
            <div className="flex flex-wrap items-center justify-between gap-2 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">Ana Ekran Widget&apos;ı</p>
                <p className="text-xs text-ink-muted">
                  Sıradaki dersin kelimelerini Türkçeleriyle gösterir, ders bitince sonrakine geçer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePinWidget()}
                className="shrink-0 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink hover:border-ink/40"
              >
                Ana ekrana ekle
              </button>
            </div>
          )}

          {/* Decay half-life slider */}
          <div className="py-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-ink">Hafıza Bozunumu Yarı Ömrü</p>
                <p className="text-xs text-ink-muted">
                  Bilinen kelimelerin mürekkebinin kaç günde yarıya solacağını belirler.
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
                {settings.decayHalfLifeDays} gün
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={30}
              step={1}
              value={settings.decayHalfLifeDays}
              onChange={(e) => updateSettings({ decayHalfLifeDays: Number(e.target.value) })}
              aria-label="Hafıza bozunumu yarı ömrü"
              className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-surface-elevated accent-[var(--ink)]"
            />
            <div className="mt-1 flex justify-between font-mono text-[11px] text-ink-muted">
              <span>3 gün (Sıkı)</span>
              <span>15 gün</span>
              <span>30 gün (Rahat)</span>
            </div>
          </div>

          {/* TTS controls */}
          <div className="space-y-3 py-3.5">
            <ToggleRow
              label="Otomatik Telaffuz (TTS)"
              description="Yeni karta geçildiğinde İngilizce kelimeyi otomatik seslendirir."
              checked={settings.ttsAutoPlay}
              onChange={(ttsAutoPlay) => updateSettings({ ttsAutoPlay })}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-muted">Okuma Hızı</p>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface-elevated p-1">
                  {TTS_RATES.map((rate) => {
                    const active = Math.abs(settings.ttsRate - rate.value) < 0.05;
                    return (
                      <button
                        key={rate.value}
                        type="button"
                        onClick={() => updateSettings({ ttsRate: rate.value })}
                        className={[
                          'rounded-lg py-1.5 font-mono text-xs font-semibold transition-colors',
                          active ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink',
                        ].join(' ')}
                      >
                        {rate.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-muted">Aksan</p>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface-elevated p-1">
                  {(
                    [
                      { value: 'en-US', label: 'ABD (US)' },
                      { value: 'en-GB', label: 'İng. (GB)' },
                    ] as const
                  ).map((acc) => {
                    const active = settings.ttsAccent === acc.value;
                    return (
                      <button
                        key={acc.value}
                        type="button"
                        onClick={() => updateSettings({ ttsAccent: acc.value })}
                        className={[
                          'rounded-lg py-1.5 text-xs font-semibold transition-colors',
                          active ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink',
                        ].join(' ')}
                      >
                        {acc.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="tts-voice-select"
                className="mb-1 block text-xs font-medium text-ink-muted"
              >
                Tarayıcı Sesi (Yedek)
              </label>
              <select
                id="tts-voice-select"
                value={settings.ttsVoiceName ?? ''}
                onChange={(e) => updateSettings({ ttsVoiceName: e.target.value })}
                className="w-full min-w-0 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink focus:border-ink focus:outline-none"
              >
                <option value="">Otomatik (En İyi Doğal Ses)</option>
                {availableVoices.map((voice) => (
                  <option key={`${voice.name}-${voice.lang}`} value={voice.name}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleTestTts}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Telaffuzu Test Et
            </button>
            <p className="text-[11px] leading-relaxed text-ink-muted">
              3 katmanlı doğal telaffuz: Sunucu önbellekli doğal ses → Android yerel TTS → Tarayıcı sesi.
            </p>
          </div>

          <ToggleRow
            label="Dokunsal Ses Efektleri"
            description="Kart çevirme, mühür basma ve ipucu açma sesleri (Web Audio API)."
            checked={settings.soundEffects}
            onChange={(soundEffects) => {
              updateSettings({ soundEffects });
              if (soundEffects) playHintClick(true);
            }}
          />

          {/* Theme */}
          <div className="pt-3.5">
            <p className="mb-2 text-sm font-medium text-ink">Görünüm Teması</p>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-elevated p-1">
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateSettings({ theme: opt.value })}
                    className={[
                      'flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors',
                      active ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink',
                    ].join(' ')}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Veri & Yedekleme */}
      <section className="paper-card min-w-0 rounded-2xl p-4 sm:p-5">
        <div className="mb-3">
          <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
            Veri &amp; Yedekleme
          </h2>
          <p className="text-xs text-ink-muted">
            Destende şu an <strong className="font-mono text-ink">{words.length}</strong> kelime kayıtlı
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
          className="hidden"
        />

        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
          onChange={(e) => void handleImportCsvFile(e)}
          className="hidden"
        />

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
          >
            <Download className="h-4 w-4" />
            JSON Dışa Aktar
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
          >
            <Upload className="h-4 w-4" />
            JSON İçe Aktar
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
          >
            <FileSpreadsheet className="h-4 w-4" />
            CSV Olarak Dışa Aktar
          </button>

          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
          >
            <Upload className="h-4 w-4" />
            CSV / Anki-TSV İçe Aktar
          </button>
        </div>

        <button
          type="button"
          disabled={dedupBusy}
          onClick={() => void handleDeduplicate()}
          className="mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-emerald/35 bg-[var(--emerald-soft)] px-3 py-2.5 text-xs font-semibold text-emerald transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{dedupBusy ? 'Temizleniyor…' : 'Mükerrer Kayıtları Temizle'}</span>
          </span>
          <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
            {duplicateSummary.removableCount > 0
              ? `${duplicateSummary.removableCount} mükerrer`
              : 'Temiz'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleLoadSeeds}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber/35 bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-semibold text-amber transition-transform active:scale-[0.99]"
        >
          <Sparkles className="h-4 w-4" />
          Seviye Seviye {SEED_WORDS.length} Kelimeyi Yükle
        </button>

        <div className="mt-4 border-t border-border pt-3">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-terracotta/30 bg-transparent px-3 py-2.5 text-xs font-semibold text-terracotta transition-colors hover:bg-[var(--terracotta-soft)]"
            >
              <Trash2 className="h-4 w-4" />
              Tüm Verileri Sıfırla
            </button>
          ) : (
            <div className="rounded-xl border border-terracotta/40 bg-[var(--terracotta-soft)] p-3">
              <p className="text-xs font-medium text-ink">
                Tüm kelimeler ve tekrar geçmişi cihazdan silinecek. Emin misin?
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded-lg bg-terracotta px-3 py-2 text-xs font-semibold text-white"
                >
                  Evet, Hepsini Sil
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <HelpSettings onToast={onToast} />
      </div>
      </div>

      <PlacementTestModal
        open={placementOpen}
        onClose={() => setPlacementOpen(false)}
        onApplied={(lvl, promoted) => {
          onToast(
            promoted > 0
              ? `${lvl} seviyesi uygulandı (${promoted} alt seviye kelime Öğrenildi olarak işaretlendi)`
              : `Önerilen seviye: ${lvl}`,
          );
        }}
      />
    </div>
  );
}
