import { registerPlugin } from '@capacitor/core';
import type { VocabWord } from '../types/vocab';
import { isNativeCapacitor } from './serverSync';
import { buildStudyUnits } from './units';

export interface NextLesson {
  /** Unit code such as A1-4; empty when there are no words. */
  code: string;
  words: Array<{ en: string; tr: string }>;
}

interface MurekkepWidgetPlugin {
  setLesson(options: { title: string; words: NextLesson['words'] }): Promise<void>;
  pin(): Promise<{ requested: boolean }>;
}

const NativeWidget = registerPlugin<MurekkepWidgetPlugin>('MurekkepWidget');

/** The first two meanings without the notes in brackets, short enough for one widget row. */
export function shortMeaning(turkish: string): string {
  const parts = turkish
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;/]/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return parts.slice(0, 2).join(', ') || turkish.trim();
}

/** The first lesson that is not finished; it moves on as soon as every word in it is sorted. */
export function getNextLesson(words: readonly VocabWord[]): NextLesson {
  const unit = buildStudyUnits(words).currentUnit;
  if (!unit) return { code: '', words: [] };
  return {
    code: unit.code,
    words: unit.words.map((word) => ({ en: word.english, tr: shortMeaning(word.turkish) })),
  };
}

/** Hands the lesson to the Android home screen widget. */
export async function updateWordWidget(lesson: NextLesson): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await NativeWidget.setLesson({
      title: lesson.code ? `Sıradaki ders · ${lesson.code}` : '',
      words: lesson.words,
    });
  } catch {
    // An older APK has no widget
  }
}

/** Asks the launcher to place the widget; false when it has to be added by hand. */
export async function pinWordWidget(): Promise<boolean> {
  try {
    return (await NativeWidget.pin()).requested;
  } catch {
    return false;
  }
}
