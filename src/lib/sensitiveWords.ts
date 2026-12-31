import type { VocabWord } from '../types/vocab';

/** Cards about violence, sexuality or swearing, which the user can hide in the settings. */
const SENSITIVE = new Set(
  `rape|suicide|genocide|massacre|torture|atrocity|murder|kill|killing|execute|execution
assassination|bomb|bombing|terrorism|stab|assault|abuse|harass|harassment|sex|sexual|sexuality
sexy|naked|breast|abortion|slave|slavery|drunk|drug|hell|shit!|don't piss me off|bullet|deadly
casualty|gun|weapon|bra
killer|bloody|marijuana|holocaust|lingerie|sperm|mistress`
    .split(/[|\n]/)
    .map((word) => word.trim()),
);

export function isSensitiveWord(word: Pick<VocabWord, 'english'>): boolean {
  return SENSITIVE.has(word.english.trim().toLowerCase().replace(/’/g, "'"));
}
