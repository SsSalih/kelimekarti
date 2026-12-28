import type { GrammarCategory, GrammarExample, GrammarRule } from '../../types/grammar';
import type { WordLevel } from '../../types/vocab';

/** English | highlighted part | Turkish | note */
type ExampleLine = readonly [english: string, highlight: string, turkish: string, note: string];

function lesson(
  id: string,
  order: number,
  category: GrammarCategory,
  level: WordLevel,
  texts: Pick<
    GrammarRule,
    'title' | 'subtitle' | 'summary' | 'whenToUse' | 'formula' | 'signalWords' | 'commonMistake' | 'tip'
  >,
  lines: readonly ExampleLine[],
): GrammarRule {
  const examples: GrammarExample[] = lines.map(([english, highlight, turkish, note]) => ({
    english,
    highlight,
    turkish,
    note,
  }));
  // The exercises come from `extra.ts`
  return { id, order, category, level, ...texts, examples, exercises: [] };
}

/** Lessons added later. A half number puts a lesson between two older ones. */
export const MORE_GRAMMAR_RULES: GrammarRule[] = [
  lesson(
    'prepositions-movement',
    20.5,
    'nouns',
    'A2',
    {
      title: 'Into, Across, Through',
      subtitle: 'Hareket Bildiren Edatlar',
      summary:
        'Bir şeyin nereye ve nereden geçerek gittiğini anlatır. in ve on durağan yeri, into ve onto oraya doğru hareketi gösterir.',
      whenToUse: [
        'İçine girerken into, içinden çıkarken out of',
        'Karşıya geçerken across, içinden geçerken through',
        'Bir çizgi boyunca giderken along, önünden geçerken past',
      ],
      formula: {
        affirmative: 'Özne + hareket fiili + into / across / through + yer',
        negative: "Özne + don't / didn't + fiil + into / across + yer",
        question: 'Did + özne + fiil + into / across + yer?',
      },
      signalWords: ['into', 'out of', 'onto', 'across', 'through', 'along', 'past', 'up', 'down'],
      commonMistake: {
        wrong: 'She went to home.',
        right: 'She went home.',
        explanation: 'home kelimesinin önüne to gelmez; go to school ama go home.',
      },
      tip: 'Across düz bir yüzeyi keser (yol, köprü), through ise içi olan bir şeyi (tünel, orman).',
    },
    [
      ['He went into the kitchen.', 'into', 'Mutfağa girdi.', 'İçine doğru hareket.'],
      ['We drove through the forest.', 'through', 'Ormanın içinden geçtik.', 'İçinden geçip çıkma.'],
      ['Walk past the bank and turn left.', 'past', 'Bankanın önünden geç ve sola dön.', 'Önünden geçme.'],
      ['She ran down the stairs.', 'down', 'Merdivenlerden aşağı koştu.', 'Aşağı doğru.'],
      ["Don't swim across the river.", 'across', 'Nehri yüzerek geçme.', 'Bir kıyıdan öbürüne.'],
    ],
  ),
  lesson(
    'be-able-to',
    24.5,
    'verbs',
    'A2',
    {
      title: 'Be Able To',
      subtitle: 'Her Zamanda "-ebilmek"',
      summary:
        "can yalnızca şimdi, could ise geçmişteki genel yetenek için vardır. Öbür bütün zamanlarda ve başka bir yardımcı fiilden sonra be able to kullanılır.",
      whenToUse: [
        'Gelecekte: will be able to',
        'Perfect zamanlarda: have been able to',
        'Geçmişte bir kez başarılan şey için: was / were able to',
      ],
      formula: {
        affirmative: 'Özne + be (am / was / will be) + able to + V1',
        negative: "Özne + be + not able to + V1 (wasn't able to)",
        question: 'Be + özne + able to + V1?',
      },
      signalWords: ['will be able to', 'was able to', 'have been able to', 'might be able to'],
      commonMistake: {
        wrong: 'I will can come tomorrow.',
        right: 'I will be able to come tomorrow.',
        explanation: 'İki yardımcı fiil yan yana gelmez; will can yerine will be able to denir.',
      },
      tip: 'can yazmak istediğin yerde önünde will, might ya da have varsa be able to kullan.',
    },
    [
      ['You will be able to see the sea from here.', 'will be able to', 'Buradan denizi görebileceksin.', 'Gelecek zaman.'],
      ['The firefighters were able to save the cat.', 'were able to', 'İtfaiyeciler kediyi kurtarabildi.', 'Bir kez başarılan iş.'],
      ["I haven't been able to sleep well.", "haven't been able to", 'İyi uyuyamıyorum.', 'Present perfect.'],
      ['She might be able to help us.', 'might be able to', 'Bize yardım edebilir belki.', 'Başka bir yardımcı fiilden sonra.'],
    ],
  ),
  lesson(
    'reflexive-pronouns',
    26.5,
    'nouns',
    'A2',
    {
      title: 'Myself, Yourself, Themselves',
      subtitle: 'Dönüşlülük Zamirleri',
      summary:
        'İşi yapan ile etkilenen aynı kişiyse "kendi" anlamı veren bu zamirler kullanılır. "Kendisi yaptı" diye vurgulamak için de cümle sonuna gelir.',
      whenToUse: [
        'Özne ile nesne aynı kişiyken: I hurt myself',
        'İşi başkasının yapmadığını vurgularken: I did it myself',
        'by ile "tek başına" derken: by herself',
      ],
      formula: {
        affirmative: 'Özne + fiil + myself / yourself / himself / herself / itself',
        negative: "Özne + don't / didn't + fiil + themselves",
        question: 'Did + özne + fiil + yourself / yourselves?',
      },
      signalWords: ['myself', 'yourself', 'himself', 'herself', 'ourselves', 'themselves', 'by myself'],
      commonMistake: {
        wrong: 'He made it hisself.',
        right: 'He made it himself.',
        explanation: 'Doğru biçimler himself ve themselves; hisself ve theirselves yoktur.',
      },
      tip: 'Tekiller -self, çoğullar -selves ile biter.',
    },
    [
      ['I hurt myself in the garden.', 'myself', 'Bahçede kendimi yaraladım.', 'Özne ve nesne aynı kişi.'],
      ['She lives by herself.', 'by herself', 'Tek başına yaşıyor.', 'by + zamir = tek başına.'],
      ['Did you make this yourself?', 'yourself', 'Bunu kendin mi yaptın?', 'Vurgu.'],
      ['They introduced themselves to the class.', 'themselves', 'Sınıfa kendilerini tanıttılar.', 'Çoğul: -selves.'],
    ],
  ),
  lesson(
    'so-such',
    33.5,
    'adjectives',
    'B1',
    {
      title: 'So / Such ... That',
      subtitle: '"O Kadar ... ki"',
      summary:
        'İkisi de "o kadar" demektir. so yalnız başına duran sıfat veya zarftan önce, such ise içinde isim olan gruptan önce gelir. that ile sonuç eklenir.',
      whenToUse: [
        'so + sıfat / zarf: so tired, so quickly',
        'such + (a / an) + sıfat + isim: such a nice day',
        'so many / so few + çoğul isim, so much / so little + sayılmayan isim',
      ],
      formula: {
        affirmative: 'so + sıfat + that ...  |  such (a) + sıfat + isim + that ...',
        negative: "Özne + be + not so + sıfat (It isn't so hard)",
        question: 'Why + be + özne + so + sıfat?',
      },
      signalWords: ['so ... that', 'such a ... that', 'so many', 'so much'],
      commonMistake: {
        wrong: 'It was a so beautiful day.',
        right: 'It was such a beautiful day.',
        explanation: 'Sıfattan sonra isim varsa so değil, such a kullanılır.',
      },
      tip: 'İsim var mı diye bak: isim varsa such, yoksa so.',
    },
    [
      ['I was so tired that I fell asleep.', 'so', 'O kadar yorgundum ki uyuyakaldım.', 'so + sıfat + that.'],
      ['It is such a small town that everyone is a friend.', 'such a', 'O kadar küçük bir kasaba ki herkes arkadaş.', 'such a + sıfat + isim.'],
      ['Why are you so angry?', 'so', 'Neden bu kadar kızgınsın?', 'that olmadan da kullanılır.'],
      ['He has so much work this week.', 'so much', 'Bu hafta o kadar çok işi var ki.', 'work sayılmaz: so much.'],
    ],
  ),
  lesson(
    'both-either-neither',
    35.5,
    'sentences',
    'B1',
    {
      title: 'Both, Either, Neither',
      subtitle: 'İki Şeyden Söz Etmek',
      summary: 'Yalnızca iki kişi ya da şey için kullanılır. both "ikisi de", either "ikisinden biri", neither "hiçbiri" demektir.',
      whenToUse: [
        'İkisi de derken both ... and',
        'Seçenek sunarken either ... or',
        'İkisi de değil derken neither ... nor (fiil olumlu kalır)',
      ],
      formula: {
        affirmative: 'both A and B  |  either A or B',
        negative: 'neither A nor B + olumlu fiil',
        question: 'Do you want either of them?',
      },
      signalWords: ['both ... and', 'either ... or', 'neither ... nor', 'both of', 'neither of'],
      commonMistake: {
        wrong: "Neither of them didn't come.",
        right: 'Neither of them came.',
        explanation: 'neither zaten olumsuzdur; fiil bir daha olumsuz yapılmaz.',
      },
      tip: 'both çoğul, either ve neither tekil fiil ister: both are, neither is.',
    },
    [
      ['Both hotels are near the sea.', 'Both', 'İki otel de denize yakın.', 'both + çoğul.'],
      ['Either day is fine for me.', 'Either', 'İki gün de bana uyar.', 'either + tekil.'],
      ['Neither my mum nor my dad drives.', 'Neither', 'Ne annem ne babam araba kullanır.', 'Fiil olumlu.'],
      ['I like both of them.', 'both of', 'İkisini de seviyorum.', 'of + zamir.'],
    ],
  ),
  lesson(
    'had-better-would-rather',
    37.5,
    'verbs',
    'B1',
    {
      title: 'Had Better / Would Rather',
      subtitle: '"-sen İyi Olur" ve "Tercih Ederim"',
      summary:
        "had better güçlü bir tavsiye ya da uyarıdır, would rather ise tercih bildirir. İkisinden sonra da fiil yalın gelir.",
      whenToUse: [
        'Uyarı içeren tavsiyede had better',
        'İki şeyden birini yeğlerken would rather ... than',
        'Olumsuzda not fiilden hemen önce gelir',
      ],
      formula: {
        affirmative: "Özne + had better / would rather + V1 ('d better, 'd rather)",
        negative: 'Özne + had better not / would rather not + V1',
        question: 'Would you rather + V1 ... or ...?',
      },
      signalWords: ['had better', "'d better", 'would rather', "'d rather", 'than'],
      commonMistake: {
        wrong: 'You had better to go now.',
        right: 'You had better go now.',
        explanation: "had better'dan sonra to kullanılmaz.",
      },
      tip: "'d kısaltmasını arkasındaki kelimeden tanırsın: better varsa had, rather varsa would.",
    },
    [
      ["You'd better lock the door.", "'d better", 'Kapıyı kilitlesen iyi olur.', 'had better.'],
      ["I'd rather have tea.", "'d rather", 'Çay içmeyi tercih ederim.', 'would rather.'],
      ["You'd better not tell him.", 'better not', 'Ona söylemesen iyi olur.', 'Olumsuz: not + V1.'],
      ['Would you rather eat in or go out?', 'Would you rather', 'Evde mi yemek istersin, dışarı mı çıkmak?', 'Soru.'],
    ],
  ),
  lesson(
    'past-perfect-continuous',
    45.5,
    'past',
    'B2',
    {
      title: 'Past Perfect Continuous',
      subtitle: 'Geçmişte Bir Ana Kadar Süren İş',
      summary:
        'Geçmişteki bir olaydan önce başlayıp bir süre devam etmiş işi anlatır. Sonucun kendisine değil, işin ne kadar sürdüğüne bakar.',
      whenToUse: [
        'Geçmişteki bir ana kadar süren iş: had been waiting for an hour',
        'Geçmişteki bir durumun nedeni: was tired because ...',
        'for ve since ile süre söylerken',
      ],
      formula: {
        affirmative: 'Özne + had been + V-ing',
        negative: "Özne + hadn't been + V-ing",
        question: 'Had + özne + been + V-ing?',
      },
      signalWords: ['for', 'since', 'all day', 'how long', 'when', 'before'],
      commonMistake: {
        wrong: 'I had been knowing him for years.',
        right: 'I had known him for years.',
        explanation: 'know, like, have gibi durum fiilleri -ing almaz; Past Perfect kullanılır.',
      },
      tip: "Present Perfect Continuous'un bir adım geçmişe gitmiş hâlidir: have been → had been.",
    },
    [
      ['He had been driving for six hours before he stopped.', 'had been driving', 'Durmadan önce altı saattir araba kullanıyordu.', 'Süre vurgusu.'],
      ['The garden was a mess because the dogs had been playing.', 'had been playing', 'Köpekler oynadığı için bahçe dağınıktı.', 'Neden.'],
      ["I hadn't been sleeping well, so I saw a doctor.", "hadn't been sleeping", 'İyi uyuyamıyordum, bu yüzden doktora gittim.', 'Olumsuz.'],
      ['Had she been working there long?', 'been working', 'Uzun süredir mi orada çalışıyordu?', 'Soru.'],
    ],
  ),
  lesson(
    'non-defining-relatives',
    47.5,
    'sentences',
    'B2',
    {
      title: 'My Brother, Who ...',
      subtitle: 'Virgüllü İlgi Cümleleri',
      summary:
        'Kimden söz edildiği zaten bellidir; ilgi cümlesi yalnızca ek bilgi verir. İki virgül arasına girer ve çıkarılırsa cümle bozulmaz.',
      whenToUse: [
        'Özel isimlerden sonra ek bilgi verirken',
        'Tek olan kişi ve şeyler için: my mother, the sun',
        'Önceki cümlenin tamamını yorumlarken: , which was great',
      ],
      formula: {
        affirmative: 'İsim, + who / which / whose / where ... , + fiil',
        negative: "İsim, + who / which + doesn't / didn't + V1 ... , + fiil",
        question: '(Bu yapı soruda aynı kalır)',
      },
      signalWords: [', who', ', which', ', whose', ', where'],
      commonMistake: {
        wrong: 'My father, that is a cook, is 50.',
        right: 'My father, who is a cook, is 50.',
        explanation: 'Virgüllü ilgi cümlesinde that kullanılmaz ve zamir atılmaz.',
      },
      tip: 'Virgülleri parantez gibi düşün: içindekini sil, cümle hâlâ tamam mı?',
    },
    [
      ['Paris, which I visited in May, is beautiful.', 'which', "Mayısta gezdiğim Paris çok güzel.", 'Özel isim, ek bilgi.'],
      ['My mother, who is sixty, runs every day.', 'who', 'Altmış yaşındaki annem her gün koşar.', 'Kişi: who.'],
      ['She lent me her car, which was very kind.', 'which', 'Bana arabasını ödünç verdi, bu çok nazikti.', 'which bütün cümleyi anlatır.'],
      ['Our neighbour, whose dog is huge, is very quiet.', 'whose', 'Köpeği kocaman olan komşumuz çok sessizdir.', 'Sahiplik.'],
    ],
  ),
];
