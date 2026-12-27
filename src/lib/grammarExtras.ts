import type { GrammarExample, GrammarExercise, GrammarRule } from '../types/grammar';
import { GRAMMAR_EXTRA_TEXT } from './grammarRules/extra';

/** Longest sentence that is still pleasant to put together from tiles. */
const MAX_TILES = 14;

export function sentenceWords(sentence: string): string[] {
  return sentence
    .split(/\s+/)
    .map((token) => token.replace(/^["“”(]+|[.,!?;:"“”)…]+$/g, ''))
    .filter(Boolean);
}

function parseExample(line: string): GrammarExample {
  const [marked, turkish] = line.split('|');
  const [highlight, ...moreHighlights] = [...marked.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  return {
    english: marked.replace(/[{}]/g, ''),
    highlight,
    ...(moreHighlights.length > 0 ? { moreHighlights } : {}),
    turkish,
  };
}

function parseExercise(line: string, id: string, seed: number): GrammarExercise {
  const [sentence, answers, ...rest] = line.slice(1).trim().split('|');
  if (line.startsWith('?')) {
    const [answer, ...others] = answers.split(',');
    const options = [...others];
    // A fixed place that differs from question to question
    options.splice(seed % (others.length + 1), 0, answer);
    return {
      id,
      kind: 'choice',
      prompt: 'Boşluğa uygun olanı seç:',
      sentence,
      options,
      answer,
      explanation: rest[0],
    };
  }
  const accepted = answers.split('/').map((text) => text.trim());
  return {
    id,
    kind: 'fill',
    prompt: 'Boşluğu doldur:',
    sentence,
    answer: accepted[0],
    acceptedAnswers: accepted,
    hint: rest[0],
    explanation: rest[1],
  };
}

function buildOrderExercise(example: GrammarExample, id: string): GrammarExercise {
  return {
    id,
    kind: 'order',
    prompt: 'Kelimeleri sıraya koyup cümleyi kur:',
    sentence: example.turkish,
    answer: example.english,
    acceptedAnswers: [sentenceWords(example.english).join(' ')],
    explanation: example.note ?? `Kalıp: ${[example.highlight, ...(example.moreHighlights ?? [])].join(' … ')}`,
  };
}

const EXTRAS: ReadonlyMap<string, { examples: GrammarExample[]; exercises: GrammarExercise[] }> =
  new Map(
    GRAMMAR_EXTRA_TEXT.trim()
      .split(/^#/m)
      .filter(Boolean)
      .map((block, blockIndex) => {
        const [ruleId, ...lines] = block.trim().split('\n');
        const isExercise = (line: string) => /^[?=] /.test(line);
        const examples = lines.filter((line) => !isExercise(line)).map(parseExample);
        const exercises = lines
          .filter(isExercise)
          .map((line, i) => parseExercise(line, `${ruleId}-x${i + 1}`, blockIndex + i * 2 + 1));
        const orders = examples
          .filter((example) => sentenceWords(example.english).length <= MAX_TILES)
          .map((example, i) => buildOrderExercise(example, `${ruleId}-o${i + 1}`));
        return [ruleId, { examples, exercises: [...exercises, ...orders] }] as const;
      }),
  );

/** The lesson with its reinforcement examples and exercises added at the end. */
export function withExtras(rule: GrammarRule): GrammarRule {
  const extra = EXTRAS.get(rule.id);
  if (!extra) return rule;
  return {
    ...rule,
    examples: [...rule.examples, ...extra.examples],
    exercises: [...rule.exercises, ...extra.exercises],
  };
}

export const EXTRA_RULE_IDS: readonly string[] = [...EXTRAS.keys()];
