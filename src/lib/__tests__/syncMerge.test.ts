import { describe, expect, it } from 'vitest';
import type { GrammarProgress } from '../../types/grammar';
import type { ReviewLog, VocabWord } from '../../types/vocab';
import {
  isSameWord,
  keepGrammarChangedDuringSync,
  keepLogsAddedDuringSync,
  keepWordsChangedDuringSync,
} from '../syncMerge';

const word = (id: string, updatedAt: string, status = 'learning') =>
  ({ id, english: id, updatedAt, status }) as VocabWord;
const log = (id: string) => ({ id }) as ReviewLog;
const rule = (updatedAt: string, status: string) =>
  ({ updatedAt, status }) as GrammarProgress;

const OLD = '2026-12-01T00:00:00.000Z';
const NEW = '2026-12-02T00:00:00.000Z';
const NEWER = '2026-12-03T00:00:00.000Z';

describe('changes made while a sync is running', () => {
  it('keeps a word answered after the request was sent', () => {
    const sent = [word('a', OLD), word('b', OLD)];
    const answered = word('b', NEW, 'known');
    const result = keepWordsChangedDuringSync([word('a', OLD), word('b', OLD)], sent, [sent[0], answered]);
    expect(result).toHaveLength(2);
    expect(result[1]).toBe(answered);
  });

  it('still takes a newer version from another device', () => {
    const sent = [word('a', OLD)];
    const remote = word('a', NEWER, 'known');
    expect(keepWordsChangedDuringSync([remote], sent, sent)[0]).toBe(remote);
    expect(keepWordsChangedDuringSync([remote], sent, [word('a', NEW)])[0]).toBe(remote);
  });

  it('keeps a word added meanwhile and drops one the server merged away', () => {
    const sent = [word('a', OLD), word('copy', OLD)];
    const added = word('new', NEW);
    const result = keepWordsChangedDuringSync([word('a', OLD)], sent, [...sent, added]);
    expect(result.map((item) => item.id)).toEqual(['new', 'a']);
  });

  it('keeps logs and grammar progress from the same window', () => {
    const logs = keepLogsAddedDuringSync([log('1'), log('9')], [log('1')], [log('2'), log('1')]);
    expect(logs.map((item) => item.id)).toEqual(['2', '1', '9']);

    const sent = { r1: rule(OLD, 'learning'), r2: rule(OLD, 'learning') };
    const now = { ...sent, r2: rule(NEW, 'mastered'), r3: rule(NEW, 'learning') };
    const merged = keepGrammarChangedDuringSync({ r1: rule(NEWER, 'mastered'), r2: rule(OLD, 'learning') }, sent, now);
    expect(merged.r1.status).toBe('mastered');
    expect(merged.r2.status).toBe('mastered');
    expect(Object.keys(merged)).toHaveLength(3);
  });
});

describe('isSameWord', () => {
  it('compares values, so an unchanged card from the server is not stored again', () => {
    const card = { ...word('a', OLD), tags: ['x'], learnListAt: null } as VocabWord;
    const fromServer = { ...word('a', OLD), tags: ['x'] } as VocabWord;
    expect(isSameWord(card, fromServer)).toBe(true);
    expect(isSameWord(card, { ...fromServer, tags: ['y'] })).toBe(false);
    expect(isSameWord(card, { ...fromServer, learnListAt: NEW })).toBe(false);
  });
});
