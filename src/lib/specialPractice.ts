import { COLLOCATIONS, CONFUSED_WORDS, WORD_FAMILIES } from '../data/wordPractice';
import { IRREGULAR_VERBS } from './irregularVerbs';
import { shuffleArray } from './sessionEngine';

export type PracticeSetId = 'irregular' | 'confused' | 'collocations' | 'families';

export interface PracticeQuestion {
  id: string;
  prompt: string;
  /** The sentence or word that is asked about, with ___ for the gap. */
  text: string;
  turkish: string;
  /** Options to choose from; without them the answer is typed. */
  options?: string[];
  answers: string[];
  explanation: string;
  /** What is read aloud after the answer. */
  spoken: string;
}

const lines = (text: string) => text.split('\n').map((line) => line.split('|'));

const irregular: PracticeQuestion[] = IRREGULAR_VERBS.flatMap(({ base, past, participle, turkish }) => {
  const explanation = `${base} – ${past.join(' / ')} – ${participle.join(' / ')}`;
  const spoken = `${base}, ${past[0]}, ${participle[0]}`;
  return [
    {
      id: `irregular-${base}-2`,
      prompt: 'Fiilin 2. hâlini (geçmiş zaman) yaz:',
      text: base,
      turkish,
      // "was/were" is one answer in two halves, so both together are also right
      answers: [...past, past.join(' '), past.join('/')],
      explanation,
      spoken,
    },
    {
      id: `irregular-${base}-3`,
      prompt: 'Fiilin 3. hâlini (past participle) yaz:',
      text: base,
      turkish,
      answers: [...participle, participle.join('/')],
      explanation,
      spoken,
    },
  ];
});

const confused: PracticeQuestion[] = lines(CONFUSED_WORDS).map(([right, wrong, text, turkish, explanation], i) => ({
  id: `confused-${i}`,
  prompt: 'Hangisi doğru?',
  text,
  turkish,
  options: [right, wrong],
  answers: [right],
  explanation,
  spoken: text.replace('___', right),
}));

const collocations: PracticeQuestion[] = lines(COLLOCATIONS).map(([right, wrong, text, turkish, expression], i) => ({
  id: `collocation-${i}`,
  prompt: 'Boşluğa hangi kelime gelir?',
  text,
  turkish,
  options: [right, ...wrong.split(',')],
  answers: [right],
  explanation: `Kalıp olarak öğren: ${expression}`,
  spoken: text.replace('___', right),
}));

const FORM_LABELS = ['isim', 'fiil', 'sıfat', 'zarf'] as const;

const families: PracticeQuestion[] = lines(WORD_FAMILIES).flatMap(([turkish, ...forms]) => {
  const known = forms
    .map((form, i) => ({ form, label: FORM_LABELS[i] }))
    .filter(({ form }) => form !== '-');
  const explanation = known.map(({ form, label }) => `${label}: ${form}`).join(' · ');
  return known
    .map(({ form, label }) => ({
      id: `family-${forms[0]}-${label}`,
      prompt: `Bu ailenin ${label} hâli hangisi?`,
      text: known.find((other) => other.form !== form)!.form,
      turkish,
      options: [...new Set(known.map((other) => other.form))],
      answers: known.filter((other) => other.label === label).map((other) => other.form),
      explanation,
      spoken: form,
    }))
    .filter((question) => question.options.length >= 3);
});

export const PRACTICE_SETS: Record<PracticeSetId, { title: string; description: string; questions: PracticeQuestion[] }> = {
  irregular: {
    title: 'Düzensiz Fiiller',
    description: 'go – went – gone: 2. ve 3. hâlleri yazarak çalış.',
    questions: irregular,
  },
  confused: {
    title: 'Karıştırılan Kelimeler',
    description: 'borrow mu lend mi? Birbirine benzeyenleri ayır.',
    questions: confused,
  },
  collocations: {
    title: 'Birlikte Kullanılanlar',
    description: 'make a decision, heavy rain: kelimeler kiminle gezer?',
    questions: collocations,
  },
  families: {
    title: 'Kelime Aileleri',
    description: 'success, succeed, successful: aynı kökün hâlleri.',
    questions: families,
  },
};

export const PRACTICE_ROUND = 10;

export function buildPracticeRound(set: PracticeSetId, missedIds: ReadonlySet<string> = new Set()): PracticeQuestion[] {
  const shuffled = shuffleArray(PRACTICE_SETS[set].questions);
  // Questions that went wrong earlier come first
  const ordered = [
    ...shuffled.filter((question) => missedIds.has(question.id)),
    ...shuffled.filter((question) => !missedIds.has(question.id)),
  ].slice(0, PRACTICE_ROUND);
  return shuffleArray(ordered).map((question) => ({
    ...question,
    options: question.options && shuffleArray(question.options),
  }));
}

export function isPracticeAnswerRight(question: PracticeQuestion, answer: string): boolean {
  const clean = (text: string) => text.trim().toLowerCase().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ');
  return question.answers.some((right) => clean(right) === clean(answer));
}
