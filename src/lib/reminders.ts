import { registerPlugin } from '@capacitor/core';
import type { NextLesson } from './nextLesson';
import { toLocalDateKey } from './roadmap';
import { isNativeCapacitor } from './serverSync';

interface MurekkepReminderPlugin {
  requestPermission(): Promise<{ granted: boolean }>;
  schedule(options: {
    times: string[];
    messages: ReminderMessage[];
    doneDate: string;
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

export const DEFAULT_REMINDER_TIMES = ['10:00', '15:00', '20:00'] as const;
export const MAX_REMINDER_TIMES = 6;

/** Valid times in day order, each once. */
export function cleanReminderTimes(times: readonly unknown[]): string[] {
  const valid = times
    .filter((time): time is string => typeof time === 'string' && isValidReminderTime(time))
    .map((time) => time.trim());
  return [...new Set(valid)].sort().slice(0, MAX_REMINDER_TIMES);
}

export interface ReminderMessage {
  title: string;
  body: string;
}

/** The notifications take turns, so the same sentence does not come every time. */
export function buildReminderMessages(
  dailyGoal: number,
  lesson: NextLesson = { code: '', words: [] },
): ReminderMessage[] {
  const goal = Math.max(3, Math.round(dailyGoal || 10));
  const general: ReminderMessage[] = [
    { title: 'Kısa bir tekrar zamanı', body: `Bugünkü ${goal} kelimelik hedefin seni bekliyor.` },
    { title: 'Beş dakikan var mı?', body: 'Birkaç kartla serini canlı tut.' },
    { title: 'Mürekkebin kurumasın', body: 'Öğrendiklerin solmadan küçük bir tur at.' },
    { title: 'Kelimelerin seni özledi', body: 'Bir çay molası kadar çalışmak yeter.' },
    { title: 'Bugün de bir adım at', body: `${goal} kelime, düşündüğünden daha çabuk biter.` },
  ];
  const wordMessages: ReminderMessage[] = [];
  for (let i = 0; i < lesson.words.length; i += 3) {
    wordMessages.push({
      title: `Sıradaki dersinden · ${lesson.code}`,
      body: lesson.words
        .slice(i, i + 3)
        .map((word) => `${word.en} → ${word.tr}`)
        .join('\n'),
    });
  }
  const mixed: ReminderMessage[] = [];
  for (let i = 0; i < Math.max(general.length, wordMessages.length); i += 1) {
    if (general[i]) mixed.push(general[i]);
    if (wordMessages[i]) mixed.push(wordMessages[i]);
  }
  return mixed;
}

export interface ReminderPlan {
  enabled: boolean;
  times: readonly string[];
  dailyGoal: number;
  lesson: NextLesson;
  /** Day whose goal is already met: no more reminders on that day. */
  doneDate: string;
}

function scheduleWebTimer(plan: ReminderPlan, times: readonly string[]): void {
  clearWebReminderTimer();
  if (typeof window === 'undefined') return;
  const delayMs = Math.min(...times.map((time) => computeNextReminderDelayMs(time)));
  webReminderTimer = window.setTimeout(() => {
    webReminderTimer = null;
    try {
      if (
        plan.doneDate !== toLocalDateKey(new Date()) &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        const messages = buildReminderMessages(plan.dailyGoal, plan.lesson);
        const message = messages[Math.floor(Math.random() * messages.length)];
        new Notification(message.title, { body: message.body });
      }
    } catch {
      // Ignore notification errors in restricted browser contexts
    }
    scheduleWebTimer(plan, times);
  }, delayMs);
}

/** The schedule is renewed after every answer; the permission is asked once per app start. */
let permissionAsked = false;

export async function syncReminderSchedule(
  plan: ReminderPlan,
): Promise<{ mode: 'native' | 'web' | 'off' }> {
  const cleaned = cleanReminderTimes(plan.times);
  const times = cleaned.length > 0 ? cleaned : [...DEFAULT_REMINDER_TIMES];

  if (isNativeCapacitor()) {
    clearWebReminderTimer();
    try {
      if (!plan.enabled) {
        await NativeReminder.cancel();
        return { mode: 'off' };
      }
      if (!permissionAsked) {
        permissionAsked = true;
        await NativeReminder.requestPermission();
      }
      await NativeReminder.schedule({
        times,
        messages: buildReminderMessages(plan.dailyGoal, plan.lesson),
        doneDate: plan.doneDate,
      });
      return { mode: 'native' };
    } catch {
      return { mode: 'off' };
    }
  }

  if (!plan.enabled) {
    clearWebReminderTimer();
    return { mode: 'off' };
  }
  scheduleWebTimer(plan, times);
  return { mode: 'web' };
}

export async function sendTestReminderNotification(
  dailyGoal: number,
): Promise<{ ok: boolean; message: string }> {
  const title = 'Mürekkep · Test Bildirimi';
  const { body } = buildReminderMessages(dailyGoal)[0];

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
