import type { VocabWord, WordLevel } from '../types/vocab';

export interface ParsedTabularWord {
  english: string;
  turkish: string;
  level?: WordLevel;
  exampleSentence?: string;
  tags?: string[];
}

const VALID_LEVELS = new Set<WordLevel>(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const HEADER_EN = new Set(['english', 'ingilizce', 'word', 'term', 'front', 'kelime']);
const HEADER_TR = new Set(['turkish', 'turkce', 'türkçe', 'meaning', 'anlam', 'back', 'translation']);

function detectDelimiter(sampleLines: readonly string[]): '\t' | ';' | ',' {
  let tabs = 0;
  let semis = 0;
  let commas = 0;
  for (const line of sampleLines.slice(0, 10)) {
    tabs += (line.match(/\t/g) ?? []).length;
    semis += (line.match(/;/g) ?? []).length;
    commas += (line.match(/,/g) ?? []).length;
  }
  if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
  if (semis > commas && semis > 0) return ';';
  return ',';
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && ch === delimiter) {
      fields.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  fields.push(current.trim());
  return fields;
}

export function parseTabularWords(rawText: string): {
  rows: ParsedTabularWord[];
  skippedLines: number;
} {
  const clean = rawText.replace(/^\uFEFF/, '');
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { rows: [], skippedLines: 0 };
  }

  const delimiter = detectDelimiter(lines);
  const rows: ParsedTabularWord[] = [];
  let skippedLines = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('#')) {
      skippedLines += 1;
      continue;
    }

    const cols = splitDelimitedLine(line, delimiter);
    if (cols.length < 2) {
      skippedLines += 1;
      continue;
    }

    const english = cols[0].trim();
    const turkish = cols[1].trim();
    if (!english || !turkish) {
      skippedLines += 1;
      continue;
    }

    if (
      i === 0 &&
      HEADER_EN.has(english.toLowerCase()) &&
      HEADER_TR.has(turkish.toLocaleLowerCase('tr-TR'))
    ) {
      skippedLines += 1;
      continue;
    }

    const rawLevel = (cols[2] ?? '').trim().toUpperCase();
    const level = VALID_LEVELS.has(rawLevel as WordLevel)
      ? (rawLevel as WordLevel)
      : undefined;

    const exampleSentence = (cols[3] ?? '').trim() || undefined;
    const rawTags = (cols[4] ?? '').trim();
    const tags = rawTags
      ? rawTags
          .split(/[|;]/)
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;

    rows.push({
      english,
      turkish,
      level,
      exampleSentence,
      tags,
    });
  }

  return { rows, skippedLines };
}

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportWordsToCsv(words: readonly VocabWord[]): string {
  const header = 'english,turkish,level,wordType,status,exampleSentence,tags';
  const lines = [header];

  for (const w of words) {
    if (w.deletedAt) continue;
    lines.push(
      [
        csvEscape(w.english),
        csvEscape(w.turkish),
        csvEscape(w.level ?? ''),
        csvEscape(w.wordType ?? ''),
        csvEscape(w.status),
        csvEscape(w.exampleSentence ?? ''),
        csvEscape(w.tags.join('|')),
      ].join(','),
    );
  }

  return `\uFEFF${lines.join('\n')}`;
}
