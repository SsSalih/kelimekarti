import { isToLearn } from './wordState';
import type { WeeklySummary } from './analytics';
import type { VocabWord } from '../types/vocab';

export const PROFILE_NAME_MAX = 40;
/** The photo travels with the settings on every sync, so it stays a small thumbnail. */
const PROFILE_PHOTO_MAX_CHARS = 60_000;
const PROFILE_PHOTO_SIZE = 192;

export function cleanProfileName(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, PROFILE_NAME_MAX).trim()
    : '';
}

/** Only small pictures held in the setting itself, never an address on the web. */
export function cleanProfilePhoto(value: unknown): string {
  return typeof value === 'string' &&
    value.length <= PROFILE_PHOTO_MAX_CHARS &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
    ? value
    : '';
}

/** Cuts the middle square out of a chosen picture and makes it a small JPEG. */
export async function createProfilePhoto(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = PROFILE_PHOTO_SIZE;
    canvas.height = PROFILE_PHOTO_SIZE;
    const context = canvas.getContext('2d');
    if (!context || side === 0) throw new Error('Resim çizilemedi');
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, PROFILE_PHOTO_SIZE, PROFILE_PHOTO_SIZE);
    context.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      PROFILE_PHOTO_SIZE,
      PROFILE_PHOTO_SIZE,
    );
    const photo = cleanProfilePhoto(canvas.toDataURL('image/jpeg', 0.85));
    if (!photo) throw new Error('Resim çok büyük');
    return photo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function countToLearn(words: readonly VocabWord[]): number {
  return words.filter(isToLearn).length;
}

export function buildGreeting(name: string, hour: number): string {
  const greeting =
    hour < 5 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  return name ? `${greeting}, ${name}!` : `${greeting}!`;
}

export interface InsightsStoryInput {
  name: string;
  known: number;
  toLearn: number;
  needsRefresh: number;
  weekly: WeeklySummary;
  streakDays: number;
  remainingToday: number;
  hardestWord?: string;
}

/** The numbers of the page told as a friend would, one short thought per line. */
export function buildInsightsStory(input: InsightsStoryInput): string[] {
  const { name, known, toLearn, needsRefresh, weekly, streakDays, remainingToday, hardestWord } = input;
  // Only ever used to address, so the name needs no Turkish suffix
  const you = name ? `${name}, ` : '';
  const start = (text: string) => (you ? you + text : text[0].toLocaleUpperCase('tr') + text.slice(1));

  if (known === 0 && toLearn === 0 && weekly.reviewsCount === 0 && weekly.prevReviewsCount === 0) {
    return [
      start('daha yolun başındayız ve bu çok heyecanlı.'),
      'Kartlarda bildiklerine Biliyorum, bilmediklerine Öğren de; nasıl ilerlediğini sana burada anlatacağım.',
    ];
  }

  const lines: string[] = [];
  if (weekly.reviewsCount === 0) {
    lines.push(start('bu hafta hiç tekrar yapmadın, seni özledim. Beş dakikalık bir turla dönmeye ne dersin?'));
  } else {
    lines.push(
      start(
        `bu hafta ${weekly.activeDays} gün uğradın, ${weekly.reviewsCount} tekrar yaptın ve cevaplarının %${weekly.accuracyPct} kadarı doğruydu.`,
      ),
    );
    if (weekly.deltaPct !== null && weekly.deltaPct > 0) {
      lines.push(`Geçen haftadan %${weekly.deltaPct} daha çok çalıştın, eline sağlık!`);
    } else if (weekly.deltaPct !== null && weekly.deltaPct < 0) {
      lines.push('Geçen haftaya göre biraz yavaşladın. Olur öyle, küçük bir tur yeter.');
    }
  }
  if (known > 0) {
    lines.push(
      toLearn > 0
        ? `Şimdiye kadar ${known} kelimeyi cebine koydun, ${toLearn} kelime de sırada seni bekliyor.`
        : `Şimdiye kadar ${known} kelimeyi cebine koydun.`,
    );
  } else if (toLearn > 0) {
    lines.push(`Öğrenmek için ${toLearn} kelime seçtin, ilk adım tamam.`);
  }
  if (needsRefresh > 0) {
    lines.push(`${needsRefresh} kelimenin mürekkebi solmaya başlamış; bir göz atarsan hemen canlanırlar.`);
  }
  if (hardestWord) {
    lines.push(`Seni en çok uğraştıran kelime “${hardestWord}”. Merak etme, onu birlikte hallederiz.`);
  }
  if (streakDays > 1) {
    lines.push(
      remainingToday > 0
        ? `${streakDays} günlük serin var! Bugünkü hedefine ${remainingToday} kelime kaldı.`
        : `${streakDays} günlük serin sürüyor ve bugünkü hedefin tamam. Harikasın!`,
    );
  }
  return lines;
}
