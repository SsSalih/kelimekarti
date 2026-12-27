/**
 * Filler sentences the first catalog reused for about 1600 cards ("_" is the word).
 * They are kept only to recognise them on cards that users already have stored.
 */
const TEMPLATE_EXAMPLES = [
  'He packed his favorite _ before the trip.',
  'Understanding "_" adds clarity to everyday reading.',
  'We spotted a small _ near the garden wall.',
  'She handled the task _ and stayed calm.',
  'In daily conversation, people naturally say: "_"',
  'The result looks remarkably _ in this context.',
  'She chose a soft _ notebook for her desk.',
  'We try to _ carefully in our daily routine.',
  'In this situation, it is best to _ calmly.',
  'We arranged our meeting around _.',
  'The _ explained every step politely.',
  '_, we continued reading quietly until dusk.',
];

function normalize(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** True only for an untouched filler sentence, never for one the user wrote or edited. */
export function isTemplateExample(english: string, sentence: string | undefined): boolean {
  if (!sentence) return false;
  const current = normalize(sentence);
  const word = normalize(english);
  return TEMPLATE_EXAMPLES.some(
    (template) => normalize(template.split('_').join(word)) === current,
  );
}
