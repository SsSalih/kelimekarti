import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { enrichWithSeedMeta, refreshSyncedCatalogContent } from '../../context/VocabContext';
import type { VocabWord } from '../../types/vocab';
import { SEED_WORDS } from '../seedData';
import { remoteRowToWord, syncWithSupabase, wordToRemoteRow, type RemoteWordRow } from '../sync';

const seed = SEED_WORDS.find((item) => item.english === 'until')!;
const OLD_SENTENCE = 'Until, we continued reading quietly until dusk.';

const oldCard: VocabWord = {
  ...remoteRowToWord({
    id: 'w1',
    user_id: 'u1',
    english: 'Until',
    turkish: seed.turkish,
    status: 'learning',
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  } as RemoteWordRow),
  exampleSentence: OLD_SENTENCE,
  exampleTranslation: 'eski çeviri',
};

/** Progress made on the other device, which still runs the old app version. */
const reviewedElsewhere: VocabWord = {
  ...oldCard,
  status: 'known',
  correctCount: 7,
  streak: 5,
  lastReviewedAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
};

function fakeClient(rows: Map<string, RemoteWordRow>): SupabaseClient {
  return {
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        range: async () => ({ data: table === 'words' ? [...rows.values()] : [], error: null }),
        upsert: async (chunk: RemoteWordRow[]) => {
          if (table === 'words') chunk.forEach((row) => rows.set(row.id, row));
          return { error: null };
        },
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

async function openAndSync(stored: VocabWord, rows: Map<string, RemoteWordRow>) {
  const onDevice = enrichWithSeedMeta(stored, seed) ?? stored;
  const result = await syncWithSupabase({
    client: fakeClient(rows),
    userId: 'u1',
    localWords: [onDevice],
    localLogs: [],
    lastSyncedAt: null,
  });
  return refreshSyncedCatalogContent(result.mergedWords, [onDevice])[0];
}

describe('a device that was closed for a while', () => {
  it('takes newer progress from the server instead of overwriting it', async () => {
    const rows = new Map([['w1', wordToRemoteRow(reviewedElsewhere, 'u1')]]);
    const card = await openAndSync(oldCard, rows);

    expect(rows.get('w1')).toMatchObject({ status: 'known', correct_count: 7, streak: 5 });
    expect(card).toMatchObject({ status: 'known', correctCount: 7, streak: 5 });
    expect(card.exampleSentence).toBe(seed.exampleSentence);
    expect(card.exampleTranslation).toBe(seed.exampleTranslation);
    expect(card.updatedAt).toBe(reviewedElsewhere.updatedAt);
  });

  it('still pushes its own progress when that is newer', async () => {
    const rows = new Map([['w1', wordToRemoteRow(oldCard, 'u1')]]);
    await openAndSync(reviewedElsewhere, rows);
    expect(rows.get('w1')).toMatchObject({
      status: 'known',
      correct_count: 7,
      example_sentence: seed.exampleSentence,
    });
  });
});

describe('refreshSyncedCatalogContent', () => {
  it('leaves deleted cards and cards that match this device alone', () => {
    const deleted = { ...oldCard, deletedAt: '2026-12-21T00:00:00.000Z' };
    expect(refreshSyncedCatalogContent([deleted], [])[0]).toBe(deleted);

    const picked = { ...oldCard, imageUrl: 'https://upload.wikimedia.org/picked.jpg' };
    expect(refreshSyncedCatalogContent([picked], [{ ...picked }])[0]).toBe(picked);
  });
});
