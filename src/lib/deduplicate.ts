import type { VocabWord } from '../types/vocab';
import { parseTimestamp } from './sync';
import { hasPhoto } from './wordVisuals';

export function normalizeDuplicateKey(english: string): string {
  return english.trim().toLowerCase().replace(/\s+/g, ' ');
}

function scoreWordCandidate(word: VocabWord): number {
  let score = 0;
  if (word.status === 'known') score += 1000;
  else if (word.status === 'learning') score += 500;

  score +=
    (Math.max(0, word.correctCount) +
      Math.max(0, word.masteryCount ?? 0) * 3 +
      Math.max(0, word.srsRepetitions ?? 0) * 2) *
    10;

  if (word.inNotebook) score += 120;
  if (hasPhoto(word.imageUrl)) score += 40;
  if (word.exampleSentence?.trim()) score += 20;
  if (word.mnemonic?.trim()) score += 15;
  if (word.phonetic?.trim()) score += 10;
  if (word.level) score += 10;
  if (word.wordType) score += 5;

  return score;
}

function compareWinner(a: VocabWord, b: VocabWord): number {
  const scoreDiff = scoreWordCandidate(b) - scoreWordCandidate(a);
  if (scoreDiff !== 0) return scoreDiff;

  const createdDiff = parseTimestamp(a.createdAt) - parseTimestamp(b.createdAt);
  if (createdDiff !== 0) return createdDiff;

  return a.id.localeCompare(b.id);
}

export interface DuplicateSummary {
  duplicateGroups: number;
  removableCount: number;
  uniqueCount: number;
}

export function findDuplicateSummary(words: readonly VocabWord[]): DuplicateSummary {
  const groups = new Map<string, number>();
  for (const word of words) {
    if (word.deletedAt) continue;
    const key = normalizeDuplicateKey(word.english);
    if (!key) continue;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }

  let duplicateGroups = 0;
  let removableCount = 0;
  for (const count of groups.values()) {
    if (count > 1) {
      duplicateGroups += 1;
      removableCount += count - 1;
    }
  }

  return {
    duplicateGroups,
    removableCount,
    uniqueCount: groups.size,
  };
}

export interface DeduplicateResult {
  words: VocabWord[];
  changedWords: VocabWord[];
  removedCount: number;
  remainingCount: number;
}

export function deduplicateWords(
  words: readonly VocabWord[],
  nowIso: string = new Date().toISOString(),
): DeduplicateResult {
  const groups = new Map<string, VocabWord[]>();
  const nextById = new Map<string, VocabWord>();
  for (const w of words) {
    nextById.set(w.id, w);
    if (w.deletedAt) continue;
    const key = normalizeDuplicateKey(w.english);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(w);
    groups.set(key, list);
  }

  const changedWords: VocabWord[] = [];
  let removedCount = 0;

  for (const group of groups.values()) {
    if (group.length <= 1) continue;

    const sorted = [...group].sort(compareWinner);
    const winner = sorted[0];
    const losers = sorted.slice(1);

    const tagSet = new Set<string>(winner.tags);
    let inNotebook = Boolean(winner.inNotebook);
    let notebookAddedAt = winner.notebookAddedAt ?? null;
    let learnListAt = winner.learnListAt ?? null;
    let imageUrl = winner.imageUrl;
    let visualMotif = winner.visualMotif;
    let exampleSentence = winner.exampleSentence;
    let exampleTranslation = winner.exampleTranslation;
    let mnemonic = winner.mnemonic;
    let phonetic = winner.phonetic;
    let level = winner.level;
    let wordType = winner.wordType;
    let changedWinner = false;

    for (const loser of losers) {
      for (const tag of loser.tags) {
        if (!tagSet.has(tag)) {
          tagSet.add(tag);
          changedWinner = true;
        }
      }
      if (loser.inNotebook) {
        if (!inNotebook) {
          inNotebook = true;
          changedWinner = true;
        }
        if (
          loser.notebookAddedAt &&
          (!notebookAddedAt || parseTimestamp(loser.notebookAddedAt) < parseTimestamp(notebookAddedAt))
        ) {
          notebookAddedAt = loser.notebookAddedAt;
          changedWinner = true;
        }
      }
      if (loser.learnListAt && !learnListAt && winner.status !== 'known') {
        learnListAt = loser.learnListAt;
        changedWinner = true;
      }
      if (!hasPhoto(imageUrl) && hasPhoto(loser.imageUrl)) {
        imageUrl = loser.imageUrl;
        changedWinner = true;
      }
      if (!visualMotif && loser.visualMotif) {
        visualMotif = loser.visualMotif;
        changedWinner = true;
      }
      if (!exampleSentence && loser.exampleSentence) {
        exampleSentence = loser.exampleSentence;
        changedWinner = true;
      }
      if (!exampleTranslation && loser.exampleTranslation) {
        exampleTranslation = loser.exampleTranslation;
        changedWinner = true;
      }
      if (!mnemonic && loser.mnemonic) {
        mnemonic = loser.mnemonic;
        changedWinner = true;
      }
      if (!phonetic && loser.phonetic) {
        phonetic = loser.phonetic;
        changedWinner = true;
      }
      if (!level && loser.level) {
        level = loser.level;
        changedWinner = true;
      }
      if (!wordType && loser.wordType) {
        wordType = loser.wordType;
        changedWinner = true;
      }

      const tombstone: VocabWord = {
        ...loser,
        deletedAt: nowIso,
        updatedAt: nowIso,
      };
      nextById.set(loser.id, tombstone);
      changedWords.push(tombstone);
      removedCount += 1;
    }

    if (changedWinner) {
      const mergedWinner: VocabWord = {
        ...winner,
        tags: Array.from(tagSet),
        inNotebook,
        notebookAddedAt,
        learnListAt,
        listsUpdatedAt: nowIso,
        imageUrl,
        visualMotif,
        exampleSentence,
        exampleTranslation,
        mnemonic,
        phonetic,
        level,
        wordType,
        updatedAt: nowIso,
      };
      nextById.set(winner.id, mergedWinner);
      changedWords.push(mergedWinner);
    }
  }

  const nextWords = Array.from(nextById.values());
  const remainingCount = nextWords.filter((w) => !w.deletedAt).length;

  return {
    words: nextWords,
    changedWords,
    removedCount,
    remainingCount,
  };
}
