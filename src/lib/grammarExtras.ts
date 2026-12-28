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

/** How many sentences of each lesson are met first as an ordering exercise. */
const HELD_BACK = 2;

const TIME =
  "(?:(?:on|in|at) (?:the )?(?:morning|afternoon|evening|night|weekend|moment|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|spring|summer|autumn|winter|\\d{4})|every (?:day|week|month|year|morning|evening|night|summer|winter)|last (?:night|week|month|year|summer|winter)|next (?:week|month|year|summer)|this (?:morning|week|evening|year)|today|tonight|tomorrow|yesterday|now|sometimes|usually|please)";
const TIME_FIRST = new RegExp(`^(${TIME}),? (.+)$`, 'i');
const TIME_LAST = new RegExp(`^(.+?),? (${TIME})$`, 'i');
const CLAUSE_FIRST = /^((?:if|when|while|after|before|because|although|unless|as soon as|until|since) [^,]+), ([^,]+)$/i;
const CLAUSE_LAST = /^([^,]+?),? ((?:if|when|while|after|before|because|although|unless|as soon as|until) [^,]+)$/i;

/** Every order of the words that is also correct: time words and side clauses can move. */
export function orderAlternatives(sentence: string): string[] {
  const text = sentence.trim().replace(/[.!?]+$/, '');
  const isQuestion = /\?$/.test(sentence.trim());
  const orders = [text];
  const add = (match: RegExpExecArray | null) => {
    if (match) orders.push(`${match[2]} ${match[1]}`);
  };
  if (isQuestion) {
    const please = /^(.+?),? (please)$/i.exec(text);
    if (please) orders.push(please[1] + ' please');
  } else {
    add(TIME_FIRST.exec(text));
    add(TIME_LAST.exec(text));
    add(CLAUSE_FIRST.exec(text));
    add(CLAUSE_LAST.exec(text));
  }
  return [...new Set(orders.map((order) => sentenceWords(order).join(' ')))];
}

function buildOrderExercise(example: GrammarExample, id: string): GrammarExercise {
  return {
    id,
    kind: 'order',
    prompt: 'Kelimeleri sıraya koyup cümleyi kur:',
    sentence: example.turkish,
    answer: example.english,
    acceptedAnswers: orderAlternatives(example.english),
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
        // These sentences are kept out of the lesson, so ordering them is not just copying
        const held = examples
          .filter((example) => sentenceWords(example.english).length <= MAX_TILES)
          .slice(-HELD_BACK);
        const shown = examples.filter((example) => !held.includes(example));
        const orders = held.map((example, i) => buildOrderExercise(example, `${ruleId}-o${i + 1}`),
        );
        return [ruleId, { examples: shown, exercises: [...exercises, ...orders] }] as const;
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
