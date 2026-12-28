import { afterEach, describe, expect, it } from 'vitest';
import type { VocabWord } from '../../types/vocab';
import {
  MIXED_TYPES,
  buildCloze,
  buildStudiedQueue,
  evaluateClozeAnswer,
  evaluateSentenceAnswer,
  getWrongLanguageNotice,
  pickScopedIds,
  planExerciseTypes,
  planLearnSession,
  repeatQueue,
  sentenceTiles,
  shuffleTiles,
  supportsExercise,
} from '../exercises';
import { PRACTICE_TYPE_GROUPS, PRACTICE_TYPE_META, buildMcqChoices } from '../practiceModes';
import { SEED_WORDS } from '../seedData';
import { DEFAULT_SERVER_URL, getDefaultServerConfig, loadServerConfig } from '../serverSync';

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: 'w',
    english: 'play',
    turkish: 'oynamak',
    exampleSentence: 'The children play in the garden.',
    exampleTranslation: 'Çocuklar bahçede oynuyor.',
    tags: [],
    level: 'A1',
    status: 'learning',
    strength: 100,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: '2026-12-25T12:00:00.000Z',
    updatedAt: '2026-12-25T12:00:00.000Z',
    ...overrides,
  };
}

describe('buildCloze', () => {
  it('blanks the word, its inflections and phrases, but never part of another word', () => {
    expect(buildCloze(makeWord())).toEqual({
      before: 'The children ',
      after: ' in the garden.',
      answer: 'play',
      isBaseForm: true,
    });
    const inflected = (english: string, exampleSentence: string) =>
      buildCloze(makeWord({ english, exampleSentence }));
    expect(inflected('run', 'She is running home.')).toMatchObject({ answer: 'running', isBaseForm: false });
    expect(inflected('try', 'He tried again.')?.answer).toBe('tried');
    expect(inflected('make', 'I am making tea.')?.answer).toBe('making');
    expect(inflected('give up', 'Never give up now.')?.answer).toBe('give up');
    expect(inflected('art', 'We start at nine.')).toBeNull();
    expect(inflected('go', 'She went home.')?.answer).toBe('went');
    expect(inflected('give up', 'He gave up smoking.')?.answer).toBe('gave up');
    expect(inflected('undertake', 'They undertook the work.')?.answer).toBe('undertook');
    expect(inflected('look after', 'She is looking after him.')?.answer).toBe('looking after');
    expect(inflected('take off', 'He took his shoes off.')).toBeNull();
  });

  it('accepts the headword as close when the sentence needs an inflected form', () => {
    const cloze = buildCloze(makeWord({ english: 'run', exampleSentence: 'She is running home.' }))!;
    expect(evaluateClozeAnswer('Running', cloze, 'run', false).result).toBe('exact');
    expect(evaluateClozeAnswer('run', cloze, 'run', false).result).toBe('close');
    expect(evaluateClozeAnswer('walk', cloze, 'run', true).result).toBe('wrong');
  });
});

describe('sentence exercises', () => {
  it('grades written sentences by words, ignoring case, punctuation and apostrophes', () => {
    const sentence = "I don't like cold coffee.";
    expect(evaluateSentenceAnswer('i dont like cold coffee', sentence, true).result).toBe('exact');
    expect(evaluateSentenceAnswer("I don't like coal coffee", sentence, true).result).toBe('close');
    expect(evaluateSentenceAnswer("I don't like coal coffee", sentence, false).result).toBe('wrong');
    expect(evaluateSentenceAnswer('I like tea', sentence, true).result).toBe('wrong');
    expect(evaluateSentenceAnswer('  ', sentence, true).result).toBe('skipped');
  });

  it('makes tiles that rebuild the sentence and never start solved', () => {
    const tiles = sentenceTiles('Wait, is this your book?');
    expect(tiles).toEqual(['Wait', 'is', 'this', 'your', 'book']);
    for (let i = 0; i < 30; i += 1) {
      const shuffled = shuffleTiles(['a', 'b']);
      expect(shuffled).toEqual(['b', 'a']);
      expect([...shuffleTiles(tiles)].sort()).toEqual([...tiles].sort());
    }
    expect(evaluateSentenceAnswer(tiles.join(' '), 'Wait, is this your book?', false).result).toBe('exact');
  });
});

describe('session planning', () => {
  it('gives every repeat of a word a new type in a mixed test and varies neighbours', () => {
    const words = ['play', 'garden', 'window', 'happy'].map((english, i) =>
      makeWord({ id: `w${i}`, english, exampleSentence: `We see the ${english} here now.` }),
    );
    const byId = new Map(words.map((w) => [w.id, w]));
    const ids = repeatQueue(words.map((w) => w.id), 3);
    expect(ids).toHaveLength(12);
    ids.forEach((id, i) => expect(id).not.toBe(ids[i + 1]));

    const plan = planExerciseTypes(ids.map((id) => byId.get(id)!), 'mixed');
    for (const word of words) {
      const types = plan.filter((_, i) => ids[i] === word.id);
      expect(new Set(types).size).toBe(3);
    }
    plan.forEach((type, i) => expect(type).not.toBe(plan[i + 1]));
  });

  it('falls back to a doable exercise when a card has no example sentence', () => {
    const bare = makeWord({ english: 'look after', exampleSentence: undefined });
    expect(planExerciseTypes([bare], 'sentence_dictation')).toEqual(['dictation']);
    expect(planExerciseTypes([bare], 'cloze')).toEqual(['tr_to_en']);
    expect(planExerciseTypes([bare], 'scramble')).toEqual(['tr_to_en']);
    expect(planExerciseTypes([bare], 'mcq')).toEqual(['mcq']);
  });

  it('tests only words answered correctly before, the longest unseen first', () => {
    const words = [
      makeWord({ id: 'unseen' }),
      makeWord({ id: 'old', status: 'known', lastReviewedAt: '2026-12-01T00:00:00.000Z' }),
      makeWord({ id: 'mid', correctCount: 1, lastReviewedAt: '2026-12-10T00:00:00.000Z' }),
      makeWord({ id: 'recent', masteryCount: 2, lastReviewedAt: '2026-12-20T00:00:00.000Z' }),
      makeWord({ id: 'deleted', status: 'known', deletedAt: '2026-12-20T00:00:00.000Z' }),
    ];
    expect(buildStudiedQueue(words, 0).sort()).toEqual(['mid', 'old', 'recent']);
    expect(buildStudiedQueue(words, 2).sort()).toEqual(['mid', 'old']);
  });

  it('lists each exercise type once in the picker', () => {
    const listed = PRACTICE_TYPE_GROUPS.flatMap((g) => g.types);
    expect([...listed].sort()).toEqual(Object.keys(PRACTICE_TYPE_META).sort());
  });
});

describe('English options', () => {
  it('leaves out words that share a meaning with the target', () => {
    const target = makeWord({ id: 't', english: 'big', turkish: 'büyük' });
    const pool = [
      target,
      makeWord({ id: 'syn', english: 'large', turkish: 'geniş, büyük' }),
      makeWord({ id: 'a', english: 'red', turkish: 'kırmızı' }),
      makeWord({ id: 'b', english: 'old', turkish: 'yaşlı' }),
      makeWord({ id: 'c', english: 'cold', turkish: 'soğuk' }),
    ];
    const labels = buildMcqChoices(target, pool, 4, 'en').map((c) => c.label);
    expect(labels.sort()).toEqual(['big', 'cold', 'old', 'red']);
  });
});

describe('catalogue coverage', () => {
  it('offers sentence exercises for most cards, and tiles always rebuild the sentence', () => {
    const words = SEED_WORDS.map((seed, i) => makeWord({ ...seed, id: String(i) } as Partial<VocabWord>));
    const share = (type: (typeof MIXED_TYPES)[number]) =>
      words.filter((w) => supportsExercise(w, type)).length / words.length;
    expect(share('cloze')).toBeGreaterThan(0.8);
    expect(share('cloze_choice')).toBeGreaterThan(0.6);
    expect(share('sentence_order')).toBeGreaterThan(0.8);
    expect(share('sentence_dictation')).toBeGreaterThan(0.8);
    for (const word of words.filter((w) => supportsExercise(w, 'sentence_order'))) {
      const sentence = word.exampleSentence!;
      expect(evaluateSentenceAnswer(sentenceTiles(sentence).join(' '), sentence, false).result).toBe('exact');
    }
  });
});

describe('default server address', () => {
  afterEach(() => localStorage.clear());

  it('uses the home server, also when an empty address was saved', () => {
    expect(DEFAULT_SERVER_URL).toBe('http://100.88.190.73:8080');
    expect(getDefaultServerConfig()).toMatchObject({ serverUrl: DEFAULT_SERVER_URL, enabled: true });
    localStorage.setItem('murekkep_server_config', JSON.stringify({ serverUrl: '', enabled: true }));
    expect(loadServerConfig().serverUrl).toBe(DEFAULT_SERVER_URL);
    localStorage.setItem('murekkep_server_config', JSON.stringify({ serverUrl: 'http://10.0.0.5:8080' }));
    expect(loadServerConfig().serverUrl).toBe('http://10.0.0.5:8080');
  });
});

describe('right word in the wrong language', () => {
  const lighthouse = { english: 'lighthouse', turkish: 'deniz feneri' };

  it('asks for the English word when the Turkish meaning was typed', () => {
    for (const type of ['tr_to_en', 'dictation', 'speaking', 'cloze'] as const) {
      expect(getWrongLanguageNotice('deniz feneri', lighthouse, type)).toContain('İngilizce');
    }
    expect(getWrongLanguageNotice(' Deniz Fenerı', lighthouse, 'dictation')).not.toBeNull();
    expect(
      getWrongLanguageNotice('ev', { english: 'home', turkish: 'yuva, ev' }, 'dictation'),
    ).not.toBeNull();
  });

  it('asks for the meaning when the English word was repeated', () => {
    expect(getWrongLanguageNotice('Lighthouse', lighthouse, 'en_to_tr')).toContain('Türkçe');
  });

  it('leaves real mistakes to the normal check', () => {
    expect(getWrongLanguageNotice('fener', lighthouse, 'dictation')).toBeNull();
    expect(getWrongLanguageNotice('lighthose', lighthouse, 'tr_to_en')).toBeNull();
    expect(getWrongLanguageNotice('pusula', lighthouse, 'en_to_tr')).toBeNull();
    expect(getWrongLanguageNotice('deniz feneri', lighthouse, 'sentence_dictation')).toBeNull();
  });
});

describe('sessions over chosen words', () => {
  it('drills each word for the right answers it still needs, harder every round', () => {
    const words = [makeWord({ id: 'a' }), makeWord({ id: 'b', masteryCount: 2 }), makeWord({ id: 'c' })];
    const { ids, types } = planLearnSession(words, 2);
    expect(ids.filter((id) => id === 'a')).toHaveLength(3);
    expect(ids.filter((id) => id === 'b')).toHaveLength(1);
    expect(ids).not.toContain('c');
    expect(types.filter((_, i) => ids[i] === 'a')).toEqual(['mcq', 'cloze_choice', 'tr_to_en']);
    expect(types[ids.indexOf('b')]).toBe('tr_to_en');
  });

  it('asks only the given words, the longest unseen ones when they are too many', () => {
    const words = [
      makeWord({ id: 'new', lastReviewedAt: '2026-12-25T00:00:00.000Z' }),
      makeWord({ id: 'old', lastReviewedAt: '2026-12-01T00:00:00.000Z' }),
      makeWord({ id: 'never' }),
    ];
    expect(pickScopedIds(words, 0)).toEqual(['new', 'old', 'never']);
    expect(pickScopedIds(words, 2)).toEqual(['never', 'old']);
  });
});
