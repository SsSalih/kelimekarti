export interface IrregularVerb {
  base: string;
  /** Accepted past forms, the usual one first. */
  past: string[];
  participle: string[];
  turkish: string;
}

const TABLE = `be|was/were|been|olmak
beat|beat|beaten|yenmek, dövmek
become|became|become|olmak, haline gelmek
begin|began|begun|başlamak
bend|bent|bent|eğmek
bet|bet|bet|bahse girmek
bite|bit|bitten|ısırmak
bleed|bled|bled|kanamak
blow|blew|blown|üflemek, esmek
break|broke|broken|kırmak
bring|brought|brought|getirmek
build|built|built|inşa etmek
burn|burnt/burned|burnt/burned|yakmak, yanmak
buy|bought|bought|satın almak
catch|caught|caught|yakalamak
choose|chose|chosen|seçmek
come|came|come|gelmek
cost|cost|cost|mal olmak
creep|crept|crept|sessizce ilerlemek
cut|cut|cut|kesmek
deal|dealt|dealt|ilgilenmek
dig|dug|dug|kazmak
do|did|done|yapmak
draw|drew|drawn|çizmek
dream|dreamt/dreamed|dreamt/dreamed|rüya görmek
drink|drank|drunk|içmek
drive|drove|driven|araba sürmek
eat|ate|eaten|yemek
fall|fell|fallen|düşmek
feed|fed|fed|beslemek
feel|felt|felt|hissetmek
fight|fought|fought|savaşmak, dövüşmek
find|found|found|bulmak
flee|fled|fled|kaçmak
fly|flew|flown|uçmak
forbid|forbade|forbidden|yasaklamak
forget|forgot|forgotten|unutmak
forgive|forgave|forgiven|affetmek
freeze|froze|frozen|donmak
get|got|got/gotten|almak, elde etmek
give|gave|given|vermek
go|went|gone|gitmek
grow|grew|grown|büyümek, yetiştirmek
hang|hung|hung|asmak
have|had|had|sahip olmak
hear|heard|heard|duymak
hide|hid|hidden|saklamak
hit|hit|hit|vurmak
hold|held|held|tutmak
hurt|hurt|hurt|incitmek
keep|kept|kept|saklamak, sürdürmek
kneel|knelt/kneeled|knelt/kneeled|diz çökmek
know|knew|known|bilmek
lay|laid|laid|sermek, koymak
lead|led|led|yol göstermek
learn|learnt/learned|learnt/learned|öğrenmek
leave|left|left|ayrılmak, bırakmak
lend|lent|lent|ödünç vermek
let|let|let|izin vermek
lie|lay|lain|uzanmak
light|lit/lighted|lit/lighted|yakmak, aydınlatmak
lose|lost|lost|kaybetmek
make|made|made|yapmak
mean|meant|meant|anlamına gelmek
meet|met|met|tanışmak, buluşmak
pay|paid|paid|ödemek
put|put|put|koymak
quit|quit|quit|bırakmak
read|read|read|okumak
ride|rode|ridden|binmek, sürmek
ring|rang|rung|çalmak (zil)
rise|rose|risen|yükselmek
run|ran|run|koşmak
say|said|said|söylemek
see|saw|seen|görmek
seek|sought|sought|aramak
sell|sold|sold|satmak
send|sent|sent|göndermek
set|set|set|kurmak, ayarlamak
sew|sewed|sewn/sewed|dikmek (dikiş)
shake|shook|shaken|sallamak
shine|shone|shone|parlamak
shoot|shot|shot|ateş etmek
show|showed|shown|göstermek
shrink|shrank|shrunk|küçülmek, çekmek
shut|shut|shut|kapatmak
sing|sang|sung|şarkı söylemek
sink|sank|sunk|batmak
sit|sat|sat|oturmak
sleep|slept|slept|uyumak
slide|slid|slid|kaymak
smell|smelt/smelled|smelt/smelled|koklamak, kokmak
speak|spoke|spoken|konuşmak
speed|sped/speeded|sped/speeded|hızla gitmek
spell|spelt/spelled|spelt/spelled|harf harf söylemek
spend|spent|spent|harcamak
spill|spilt/spilled|spilt/spilled|dökmek
spin|spun|spun|döndürmek
split|split|split|bölmek
spoil|spoilt/spoiled|spoilt/spoiled|bozmak, şımartmak
spread|spread|spread|yaymak
stand|stood|stood|ayakta durmak
steal|stole|stolen|çalmak (hırsızlık)
stick|stuck|stuck|yapıştırmak
strike|struck|struck|vurmak
swear|swore|sworn|yemin etmek
sweep|swept|swept|süpürmek
swim|swam|swum|yüzmek
swing|swung|swung|sallanmak
take|took|taken|almak
teach|taught|taught|öğretmek
tear|tore|torn|yırtmak
tell|told|told|anlatmak
think|thought|thought|düşünmek
throw|threw|thrown|atmak
understand|understood|understood|anlamak
wake|woke|woken|uyanmak
wear|wore|worn|giymek
weave|wove|woven|dokumak
weep|wept|wept|ağlamak
win|won|won|kazanmak
wind|wound|wound|sarmak, kıvrılmak
withdraw|withdrew|withdrawn|geri çekmek
write|wrote|written|yazmak`;

export const IRREGULAR_VERBS: readonly IrregularVerb[] = TABLE.split('\n').map((line) => {
  const [base, past, participle, turkish] = line.split('|');
  return { base, past: past.split('/'), participle: participle.split('/'), turkish };
});

const BY_BASE = new Map(IRREGULAR_VERBS.map((verb) => [verb.base, verb]));

/** The past forms of an irregular verb; "undertake" follows "take". Empty for regular verbs. */
export function irregularForms(verb: string): string[] {
  const own = BY_BASE.get(verb);
  if (own) return [...new Set([...own.past, ...own.participle])];
  const prefix = /^(under|over|with|for|fore|mis|out|re|up)(?=[a-z]{3})/.exec(verb)?.[0];
  const stem = prefix ? BY_BASE.get(verb.slice(prefix.length)) : undefined;
  return stem ? [...new Set([...stem.past, ...stem.participle])].map((form) => prefix + form) : [];
}
