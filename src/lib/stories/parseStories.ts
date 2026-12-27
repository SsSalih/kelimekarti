import type { WordLevel } from '../../types/vocab';
import type { MiniStory, StoryKeyWord, StoryLine, StoryQuestion } from '../storiesData';

/*
 * Compact story text:
 *   #id|level|English title|Turkish title|subtitle|setting   a new story
 *   +story-id                                                 more text for an existing story
 *   Speaker: English|Turkish                                  a spoken line
 *   English|Turkish                                           told by the narrator (speaker '')
 *   *english=turkish;…                                        key words
 *   ?question|right answer|other|other|other|explanation
 */

const SPEAKER = /^([A-Z][A-Za-z.\- ]{0,24}(?: \(thinking\))?): /;

function parseLine(line: string): StoryLine {
  const cut = line.indexOf('|');
  const english = line.slice(0, cut);
  const speaker = SPEAKER.exec(english);
  return {
    speaker: speaker?.[1] ?? '',
    english: speaker ? english.slice(speaker[0].length) : english,
    turkish: line.slice(cut + 1),
  };
}

function parseQuestion(line: string, seed: number): StoryQuestion {
  const [prompt, answer, ...rest] = line.slice(1).split('|');
  const explanation = rest.pop() ?? '';
  // The right answer stands at a different place from question to question
  const correctIndex = (seed * 3 + 1) % (rest.length + 1);
  const options = [...rest];
  options.splice(correctIndex, 0, answer);
  return { prompt, options, correctIndex, explanation };
}

function parseKeyWords(line: string, level: WordLevel): StoryKeyWord[] {
  return line
    .slice(1)
    .split(';')
    .map((pair) => {
      const [english, turkish] = pair.split('=');
      return { english, turkish, level };
    });
}

/** Adds the stories of the text to `base`, lengthening the ones it continues. */
export function withParsedStories(base: readonly MiniStory[], texts: readonly string[]): MiniStory[] {
  const stories = base.map((story) => ({ ...story }));
  for (const block of texts.join('\n').split(/^(?=[#+])/m)) {
    const [header, ...body] = block.trim().split('\n').filter(Boolean);
    if (!header) continue;
    let story: MiniStory | undefined;
    if (header.startsWith('+')) {
      story = stories.find((item) => item.id === header.slice(1));
    } else {
      const [id, level, title, titleTr, subtitle, setting] = header.slice(1).split('|');
      story = {
        id: `story-${id}`,
        level: level as WordLevel,
        title,
        titleTr,
        subtitle,
        setting,
        lines: [],
        keyWords: [],
        questions: [],
      };
      stories.push(story);
    }
    if (!story) throw new Error(`Unknown story: ${header}`);
    const text = body.filter((line) => !/^[*?]/.test(line));
    const questions = body.filter((line) => line.startsWith('?'));
    const words = body.find((line) => line.startsWith('*'));
    const offset = stories.indexOf(story);
    story.lines = [...story.lines, ...text.map(parseLine)];
    story.questions = [...story.questions, ...questions.map((q, i) => parseQuestion(q, i + offset))];
    if (words) story.keyWords = [...story.keyWords, ...parseKeyWords(words, story.level)];
  }
  const order: WordLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  return stories.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
}
