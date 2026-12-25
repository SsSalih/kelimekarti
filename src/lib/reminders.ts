import { registerPlugin } from '@capacitor/core';
import { isNativeCapacitor } from './serverSync';

interface MurekkepReminderPlugin {
  requestPermission(): Promise<{ granted: boolean }>;
  scheduleDaily(options: {
    hour: number;
    minute: number;
    title: string;
    body: string;
  }): Promise<{ scheduled: boolean }>;
  cancel(): Promise<{ cancelled: boolean }>;
  sendTest(options: { title: string; body: string }): Promise<{ sent: boolean }>;
}

const NativeReminder = registerPlugin<MurekkepReminderPlugin>('MurekkepReminder');

const REMINDER_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
let webReminderTimer: number | null = null;

export function isValidReminderTime(time: string): boolean {
  return REMINDER_TIME_RE.test(time.trim());
}

export function parseReminderTime(time: string): { hour: number; minute: number } {
  const match = REMINDER_TIME_RE.exec(time.trim());
  if (!match) {
    return { hour: 20, minute: 0 };
  }
  return {
    hour: Number.parseInt(match[1], 10),
    minute: Number.parseInt(match[2], 10),
  };
}

export function computeNextReminderDelayMs(time: string, now: Date = new Date()): number {
  const { hour, minute } = parseReminderTime(time);
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return Math.max(1000, next.getTime() - now.getTime());
}

function clearWebReminderTimer(): void {
  if (webReminderTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(webReminderTimer);
    webReminderTimer = null;
  }
}

function buildReminderBody(dailyGoal: number): string {
  const safeGoal = Math.max(3, Math.round(dailyGoal || 10));
  return `Bugünkü ${safeGoal} kelimelik hedefine ulaşmak için kısa bir tekrar yap.`;
}

function scheduleWebTimer(time: string, dailyGoal: number): void {
  clearWebReminderTimer();
  if (typeof window === 'undefined') return;
  const delayMs = computeNextReminderDelayMs(time);
  webReminderTimer = window.setTimeout(() => {
    webReminderTimer = null;
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Mürekkep · Günlük Tekrar', {
          body: buildReminderBody(dailyGoal),
        });
      }
    } catch {
      // Ignore notification errors in restricted browser contexts
    }
    scheduleWebTimer(time, dailyGoal);
  }, delayMs);
}

export async function syncReminderSchedule(
  enabled: boolean,
  time: string,
  dailyGoal: number,
): Promise<{ mode: 'native' | 'web' | 'off'; permission?: string }> {
  const safeTime = isValidReminderTime(time) ? time.trim() : '20:00';
  const { hour, minute } = parseReminderTime(safeTime);
  const title = 'Mürekkep · Günlük Tekrar';
  const body = buildReminderBody(dailyGoal);

  if (isNativeCapacitor()) {
    clearWebReminderTimer();
    try {
      if (!enabled) {
        await NativeReminder.cancel();
        return { mode: 'off' };
      }
      const perm = await NativeReminder.requestPermission();
      await NativeReminder.scheduleDaily({ hour, minute, title, body });
      return { mode: 'native', permission: perm.granted ? 'granted' : 'prompt' };
    } catch {
      return { mode: 'off' };
    }
  }

  if (!enabled) {
    clearWebReminderTimer();
    return { mode: 'off' };
  }

  const permission =
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  scheduleWebTimer(safeTime, dailyGoal);
  return { mode: 'web', permission };
}

export async function sendTestReminderNotification(
  dailyGoal: number,
): Promise<{ ok: boolean; message: string }> {
  const title = 'Mürekkep · Test Bildirimi';
  const body = buildReminderBody(dailyGoal);

  if (isNativeCapacitor()) {
    try {
      const perm = await NativeReminder.requestPermission();
      await NativeReminder.sendTest({ title, body });
      return perm.granted
        ? { ok: true, message: 'Test bildirimi Android bildirim çubuğuna gönderildi.' }
        : { ok: true, message: 'Bildirim iznini onayladıktan sonra test bildirimi görünecek.' };
    } catch {
      return { ok: false, message: 'Android test bildirimi gönderilemedi.' };
    }
  }

  if (typeof Notification === 'undefined') {
    return {
      ok: true,
      message: 'Tarayıcı bildirimleri desteklemiyor — hatırlatıcı uygulama içinde aktif.',
    };
  }

  try {
    let permission = Notification.permission;
    if (permission === 'default' && typeof Notification.requestPermission === 'function') {
      permission = await Notification.requestPermission();
    }
    if (permission === 'granted') {
      new Notification(title, { body });
      return { ok: true, message: 'Test bildirimi gönderildi!' };
    }
    return {
      ok: false,
      message: 'Bildirim izni reddedildi — tarayıcı ayarlarından izin verebilirsin.',
    };
  } catch {
    return {
      ok: false,
      message: 'Bildirim gösterilemedi — tarayıcı izinlerini kontrol et.',
    };
  }
}
