import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewLog, VocabWord } from '../../types/vocab';

const T1 = '2026-12-01T00:00:00.000Z';
const T2 = '2026-12-02T00:00:00.000Z';
const word = (id: string, updatedAt = T1, turkish = id) =>
  ({ id, english: id, turkish, tags: [], createdAt: T1, updatedAt }) as unknown as VocabWord;
const log = (id: string) => ({ id, wordId: 'a', reviewedAt: T1 }) as unknown as ReviewLog;

let answers: object[];
let requests: Array<{ words: VocabWord[]; reviewLogs: ReviewLog[]; cursor?: string }>;
let sync: (words: VocabWord[], logs?: ReviewLog[], serverUrl?: string) => Promise<{ mergedWords: VocabWord[]; mergedLogs: ReviewLog[] }>;

beforeEach(async () => {
  answers = [];
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify(answers.shift()), {
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  vi.resetModules();
  const { syncWithSelfHostedServer } = await import('../serverSync');
  sync = (localWords, localLogs = [], serverUrl = 'http://sunucu') =>
    syncWithSelfHostedServer({ config: { serverUrl, apiKey: '', enabled: true }, localWords, localLogs });
});
afterEach(() => vi.unstubAllGlobals());

const byId = (words: VocabWord[]) =>
  Object.fromEntries(words.map((item) => [item.id, item.turkish]));

describe('exchanging only changes with the server', () => {
  it('sends everything once, then only what differs, and keeps full lists', async () => {
    answers = [
      { words: [word('a'), word('b')], reviewLogs: [log('l1')], cursor: 'e:2:1' },
      { delta: true, cursor: 'e:4:2', words: [word('a', T2, 'yeni'), word('d', T2)], reviewLogs: [log('l3')], missingIds: ['c'] },
    ];
    const first = await sync([word('a'), word('b')], [log('l1')]);
    const second = await sync([...first.mergedWords, word('c')], [...first.mergedLogs, log('l2')]);

    expect(requests[0]).toMatchObject({ words: [{ id: 'a' }, { id: 'b' }] });
    expect(requests[0].cursor).toBeUndefined();
    expect(requests[1].cursor).toBe('e:2:1');
    expect(requests[1].words.map((item) => item.id)).toEqual(['c']);
    expect(requests[1].reviewLogs.map((item) => item.id)).toEqual(['l2']);
    expect(byId(second.mergedWords)).toEqual({ a: 'yeni', b: 'b', d: 'd' });
    expect(second.mergedLogs.map((item) => item.id).sort()).toEqual(['l1', 'l2', 'l3']);
  });

  it('sends everything again when the server no longer knows the cursor', async () => {
    answers = [
      { words: [word('a')], reviewLogs: [], cursor: 'e:1:0' },
      { resync: true },
      { words: [word('a'), word('b')], reviewLogs: [], cursor: 'f:1:0' },
    ];
    await sync([word('a')]);
    const result = await sync([word('a'), word('b')]);
    expect(requests[2].cursor).toBeUndefined();
    expect(requests[2].words).toHaveLength(2);
    expect(result.mergedWords).toHaveLength(2);
  });

  it('syncs fully when the device lost words, after an error and for another server', async () => {
    const full = { words: [word('a'), word('b')], reviewLogs: [], cursor: 'e:2:0' };
    answers = [full, full, full, {}, full];
    await sync([word('a'), word('b')]);
    expect((await sync([word('a')])).mergedWords).toHaveLength(2);
    await sync([word('a'), word('b')], [], 'http://baska');
    vi.mocked(fetch).mockRejectedValueOnce(new Error('koptu'));
    await expect(sync([word('a'), word('b')], [], 'http://baska')).rejects.toThrow();
    answers = [full];
    await sync([word('a'), word('b')], [], 'http://baska');
    expect(requests.map((request) => request.cursor)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('works with an older server that always answers in full', async () => {
    answers = [{ words: [word('a')], reviewLogs: [] }, { words: [word('a')], reviewLogs: [] }];
    await sync([word('a')]);
    await sync([word('a')]);
    expect(requests[1].words).toHaveLength(1);
  });
});

describe('sending a large sync', () => {
  it('packs it, and sends it plain to a server that cannot unpack it', async () => {
    const words = Array.from({ length: 2000 }, (_, i) => word(`kelime-${i}`));
    const sent: Array<{ type: string; body: unknown }> = [];
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      const type = (init?.headers as Record<string, string>)['Content-Type'];
      sent.push({ type, body: init?.body });
      return type === 'application/gzip'
        ? new Response('{}', { status: 400, headers: { 'content-type': 'application/json' } })
        : new Response(JSON.stringify({ words, reviewLogs: [] }), {
            headers: { 'content-type': 'application/json' },
          });
    });
    expect((await sync(words)).mergedWords).toHaveLength(2000);
    expect(sent.map((item) => item.type)).toEqual(['application/gzip', 'application/json']);
    expect((sent[0].body as Blob).size).toBeLessThan(String(sent[1].body).length / 4);
  });
});
