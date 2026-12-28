import type { WordLevel } from '../types/vocab';
import { A1_STORIES_TEXT } from './stories/a1';
import { A2_STORIES_TEXT } from './stories/a2';
import { B_STORIES_TEXT } from './stories/b';
import { C_STORIES_TEXT } from './stories/c';
import { withParsedStories } from './stories/parseStories';

export interface StoryLine {
  /** Empty for the narrator. */
  speaker: string;
  english: string;
  turkish: string;
}

export interface StoryKeyWord {
  english: string;
  turkish: string;
  level: WordLevel;
}

export interface StoryQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface MiniStory {
  id: string;
  level: WordLevel;
  title: string;
  /** The Turkish name, shown as the name of the book. */
  titleTr: string;
  subtitle: string;
  setting: string;
  lines: StoryLine[];
  keyWords: StoryKeyWord[];
  questions: StoryQuestion[];
}

const DIALOGUES: readonly MiniStory[] = [
  {
    id: 'story-a1-bakery',
    level: 'A1',
    title: 'Morning at the Bakery',
    titleTr: 'Fırında Bir Sabah',
    subtitle: 'Fırında sıcak bir sabah diyaloğu',
    setting: 'Mahalle fırını · Sabah 08:15',
    lines: [
      {
        speaker: 'Elif',
        english: 'Good morning! The bread smells wonderful today.',
        turkish: 'Günaydın! Ekmek bugün harika kokuyor.',
      },
      {
        speaker: 'Baker',
        english: 'Thank you! It is fresh from the oven.',
        turkish: 'Teşekkür ederim! Fırından yeni çıktı.',
      },
      {
        speaker: 'Elif',
        english: 'Can I have two loaves of bread and one warm muffin?',
        turkish: 'İki somun ekmek ve bir sıcak kek alabilir miyim?',
      },
      {
        speaker: 'Baker',
        english: 'Of course. Would you like a cup of coffee too?',
        turkish: 'Elbette. Bir fincan kahve de ister misiniz?',
      },
      {
        speaker: 'Elif',
        english: 'Yes, please. I usually drink coffee on the balcony.',
        turkish: 'Evet, lütfen. Genellikle kahveyi balkonda içerim.',
      },
      {
        speaker: 'Baker',
        english: 'That sounds peaceful. Here is your bag. Have a nice day!',
        turkish: 'Kulağa çok huzurlu geliyor. İşte poşetiniz. İyi günler!',
      },
    ],
    keyWords: [
      { english: 'bakery', turkish: 'fırın', level: 'A1' },
      { english: 'fresh', turkish: 'taze', level: 'A1' },
      { english: 'bread', turkish: 'ekmek', level: 'A1' },
      { english: 'warm', turkish: 'ılık, sıcak', level: 'A1' },
      { english: 'balcony', turkish: 'balkon', level: 'A1' },
    ],
    questions: [
      {
        prompt: 'Elif kaç somun ekmek istiyor?',
        options: ['Bir', 'İki', 'Üç', 'Dört'],
        correctIndex: 1,
        explanation: '"Can I have two loaves of bread" cümlesinde iki somun istiyor.',
      },
      {
        prompt: 'Elif kahvesini genellikle nerede içer?',
        options: ['Fırının önünde', 'Ofiste', 'Balkonda', 'Parkta'],
        correctIndex: 2,
        explanation: '"I usually drink coffee on the balcony" diyor.',
      },
      {
        prompt: '"Fresh from the oven" ne anlama gelir?',
        options: ['Dünden kalma', 'Fırından yeni çıkmış', 'Soğumuş', 'Şekerli'],
        correctIndex: 1,
        explanation: 'Fresh "taze", oven ise "fırın" demektir.',
      },
    ],
  },
  {
    id: 'story-a2-train',
    level: 'A2',
    title: 'The Delayed Train',
    titleTr: 'Geciken Tren',
    subtitle: 'Geciken trende yeni bir tanışma',
    setting: 'İstasyon peronu · Yağmurlu akşam',
    lines: [
      {
        speaker: 'Deniz',
        english: 'Excuse me, is this the train to Ankara?',
        turkish: 'Affedersiniz, bu Ankara treni mi?',
      },
      {
        speaker: 'Mark',
        english: 'Yes, it is, but the board says there is a twenty-minute delay.',
        turkish: 'Evet öyle ama pano yirmi dakika gecikme olduğunu gösteriyor.',
      },
      {
        speaker: 'Deniz',
        english: 'Oh no! I forgot my umbrella and it started raining.',
        turkish: 'Hay aksi! Şemsiyemi unuttum ve yağmur başladı.',
      },
      {
        speaker: 'Mark',
        english: 'Don’t worry, we can wait under the roof on the platform.',
        turkish: 'Endişelenme, perondaki çatının altında bekleyebiliriz.',
      },
      {
        speaker: 'Deniz',
        english: 'That is very kind of you. Are you traveling for work?',
        turkish: 'Çok naziksiniz. İş için mi seyahat ediyorsunuz?',
      },
      {
        speaker: 'Mark',
        english: 'No, I am visiting an old friend for the weekend.',
        turkish: 'Hayır, hafta sonu eski bir arkadaşımı ziyaret ediyorum.',
      },
    ],
    keyWords: [
      { english: 'delay', turkish: 'gecikme', level: 'A2' },
      { english: 'umbrella', turkish: 'şemsiye', level: 'A2' },
      { english: 'platform', turkish: 'peron', level: 'A2' },
      { english: 'travel', turkish: 'seyahat etmek', level: 'A2' },
      { english: 'visit', turkish: 'ziyaret etmek', level: 'A2' },
    ],
    questions: [
      {
        prompt: 'Tren ne kadar gecikmiş?',
        options: ['10 dakika', '15 dakika', '20 dakika', '1 saat'],
        correctIndex: 2,
        explanation: 'Mark "a twenty-minute delay" diyor.',
      },
      {
        prompt: 'Deniz neyini unutmuş?',
        options: ['Tren biletini', 'Şemsiyesini', 'Telefonunu', 'Çantasını'],
        correctIndex: 1,
        explanation: '"I forgot my umbrella" ifadesi şemsiyeyi unuttuğunu söyler.',
      },
      {
        prompt: 'Mark neden seyahat ediyor?',
        options: [
          "Ankara'daki önemli bir iş toplantısı için",
          'Hafta sonu eski bir arkadaşını görmek için',
          'Üniversite sınavı için',
          'Tatile gitmek için',
        ],
        correctIndex: 1,
        explanation: '"I am visiting an old friend for the weekend" diyor.',
      },
    ],
  },
  {
    id: 'story-b1-remote-job',
    level: 'B1',
    title: 'A New Remote Job',
    titleTr: 'Evden Çalışmak',
    subtitle: 'Uzaktan çalışma üzerine bir kahve sohbeti',
    setting: 'Kütüphane kafesi · Öğleden sonra',
    lines: [
      {
        speaker: 'Selin',
        english: 'I finally accepted the remote position I told you about last week.',
        turkish: 'Geçen hafta bahsettiğim uzaktan çalışma pozisyonunu sonunda kabul ettim.',
      },
      {
        speaker: 'Can',
        english: 'Congratulations! How do you plan to manage your daily routine?',
        turkish: 'Tebrikler! Günlük rutinini nasıl yönetmeyi planlıyorsun?',
      },
      {
        speaker: 'Selin',
        english: 'I will set clear boundaries so work doesn’t spill into my evenings.',
        turkish: 'İşin akşamlarıma taşmaması için net sınırlar koyacağım.',
      },
      {
        speaker: 'Can',
        english: 'That’s smart. Working from home gives flexibility, but it requires discipline.',
        turkish: 'Akıllıca. Evden çalışmak esneklik sağlar ama disiplin gerektirir.',
      },
      {
        speaker: 'Selin',
        english: 'Exactly. Plus, saving two hours of commuting every day is a huge relief.',
        turkish: 'Kesinlikle. Ayrıca her gün iki saat yol süresinden tasarruf etmek büyük bir rahatlama.',
      },
      {
        speaker: 'Can',
        english: 'Let’s celebrate this weekend with dinner!',
        turkish: 'Bu hafta sonu akşam yemeğiyle kutlayalım!',
      },
    ],
    keyWords: [
      { english: 'accept', turkish: 'kabul etmek', level: 'B1' },
      { english: 'routine', turkish: 'rutin, düzen', level: 'B1' },
      { english: 'boundary', turkish: 'sınır', level: 'B1' },
      { english: 'flexibility', turkish: 'esneklik', level: 'B1' },
      { english: 'commute', turkish: 'işe gidiş geliş', level: 'B1' },
      { english: 'relief', turkish: 'rahatlama', level: 'B1' },
    ],
    questions: [
      {
        prompt: 'Selin neden net sınırlar koymak istiyor?',
        options: [
          'Daha fazla mesai yapmak için',
          'İşin akşamlarına taşmasını önlemek için',
          'Aynı anda iki ayrı şirkette birden çalışabilmek için',
          'Ofise erken gitmek için',
        ],
        correctIndex: 1,
        explanation: '"so work doesn’t spill into my evenings" diyor.',
      },
      {
        prompt: 'Selin her gün kaç saatlik yoldan tasarruf ediyor?',
        options: ['Yarım saat', 'Bir saat', 'İki saat', 'Üç saat'],
        correctIndex: 2,
        explanation: '"saving two hours of commuting every day" diyor.',
      },
      {
        prompt: 'Can’a göre evden çalışmak ne gerektirir?',
        options: ['Disiplin', 'Yeni bir bilgisayar', 'Daha fazla tatil', 'Yüksek maaş'],
        correctIndex: 0,
        explanation: '"it requires discipline" cümlesinde disiplini vurguluyor.',
      },
    ],
  },
  {
    id: 'story-b2-smart-cities',
    level: 'B2',
    title: 'Debating Smart Cities',
    titleTr: 'Akıllı Şehirler Tartışması',
    subtitle: 'Teknoloji ve mahalle yaşamı dengesi',
    setting: 'Üniversite semineri · Soru-cevap bölümü',
    lines: [
      {
        speaker: 'Dr. Kaya',
        english: 'Smart traffic sensors can dramatically reduce urban congestion and emissions.',
        turkish: 'Akıllı trafik sensörleri kentsel sıkışıklığı ve emisyonları ciddi şekilde azaltabilir.',
      },
      {
        speaker: 'Maya',
        english: 'True, yet citizens remain concerned about constant surveillance and data privacy.',
        turkish: 'Doğru, ancak vatandaşlar sürekli gözetim ve veri gizliliği konusunda endişeli.',
      },
      {
        speaker: 'Dr. Kaya',
        english: 'That’s why transparent governance must accompany any technological rollout.',
        turkish: 'Bu yüzden şeffaf yönetim her teknolojik uygulamaya eşlik etmelidir.',
      },
      {
        speaker: 'Maya',
        english: 'Could we invest in greener public spaces rather than just automated systems?',
        turkish: 'Sadece otomatik sistemler yerine daha yeşil kamusal alanlara yatırım yapabilir miyiz?',
      },
      {
        speaker: 'Dr. Kaya',
        english: 'Ideally, both complement each other. Efficiency should serve human well-being.',
        turkish: 'İdeal olarak ikisi birbirini tamamlar. Verimlilik insan refahına hizmet etmelidir.',
      },
    ],
    keyWords: [
      { english: 'congestion', turkish: 'yoğunluk, sıkışıklık', level: 'B2' },
      { english: 'surveillance', turkish: 'gözetim, izleme', level: 'B2' },
      { english: 'transparent', turkish: 'şeffaf', level: 'B2' },
      { english: 'accompany', turkish: 'eşlik etmek', level: 'B2' },
      { english: 'complement', turkish: 'tamamlamak', level: 'B2' },
    ],
    questions: [
      {
        prompt: 'Maya’nın dile getirdiği temel endişe nedir?',
        options: [
          'Trafik ışıklarının maliyeti',
          'Sürekli gözetim ve veri gizliliği',
          'Otobüs saatleri',
          'İnternet bağlantısının yavaş olması',
        ],
        correctIndex: 1,
        explanation: '"constant surveillance and data privacy" konusunu öne çıkarıyor.',
      },
      {
        prompt: 'Dr. Kaya’ya göre teknolojik dönüşüme ne eşlik etmeli?',
        options: ['Daha fazla kamera', 'Şeffaf yönetim', 'Özel şirketler', 'Yüksek vergiler'],
        correctIndex: 1,
        explanation: '"transparent governance must accompany any technological rollout" diyor.',
      },
      {
        prompt: '"Complement each other" ne anlama gelir?',
        options: [
          'Birbirini engellemek',
          'Birbirini tamamlamak',
          'Birbirini kopyalamak',
          'Birbirinden kaçınmak',
        ],
        correctIndex: 1,
        explanation: 'Complement "tamamlamak" demektir.',
      },
    ],
  },
  {
    id: 'story-c1-quiet-algorithm',
    level: 'C1',
    title: 'The Quiet Algorithm',
    titleTr: 'Sessiz Algoritma',
    subtitle: 'Seçimlerimizi sessizce şekillendiren öneri sistemleri',
    setting: 'Kitap kulübü tartışması',
    lines: [
      {
        speaker: 'Arda',
        english: 'What fascinates me is how subtly recommendation engines narrow our curiosity.',
        turkish: 'Beni etkileyen şey, öneri motorlarının merakımızı ne kadar ince bir şekilde daralttığı.',
      },
      {
        speaker: 'Claire',
        english: 'Yes, they optimize for familiarity rather than genuine serendipity.',
        turkish: 'Evet, gerçek bir tesadüfi keşiften ziyade aşinalık için optimizasyon yapıyorlar.',
      },
      {
        speaker: 'Arda',
        english: 'Over time, convenience becomes a catalyst for intellectual complacency.',
        turkish: 'Zamanla kolaylık, entelektüel rehavet için bir katalizöre dönüşüyor.',
      },
      {
        speaker: 'Claire',
        english: 'Still, a resilient reader deliberately seeks viewpoints that challenge their assumptions.',
        turkish: 'Yine de dirençli bir okur, varsayımlarını sorgulayan bakış açılarını bilinçli olarak arar.',
      },
      {
        speaker: 'Arda',
        english: 'Perhaps friction isn’t a flaw in learning; it’s the very mechanism that deepens it.',
        turkish: 'Belki de zorluk öğrenmede bir kusur değildir; onu derinleştiren mekanizmanın ta kendisidir.',
      },
    ],
    keyWords: [
      { english: 'subtle', turkish: 'ince, belli belirsiz', level: 'C1' },
      { english: 'serendipity', turkish: 'mutlu tesadüf', level: 'C1' },
      { english: 'catalyst', turkish: 'katalizör, hızlandırıcı', level: 'C1' },
      { english: 'resilient', turkish: 'dirençli, çabuk toparlanan', level: 'C1' },
      { english: 'assumption', turkish: 'varsayım', level: 'C1' },
    ],
    questions: [
      {
        prompt: 'Claire’e göre öneri motorları neyi optimize eder?',
        options: ['Aşinalığı', 'Zorluğu', 'Rastgeleliği', 'Hızı'],
        correctIndex: 0,
        explanation: '"optimize for familiarity rather than genuine serendipity" diyor.',
      },
      {
        prompt: 'Arda’nın son cümlesindeki ana fikir nedir?',
        options: [
          'Zorluk öğrenmeyi tamamen durdurur',
          'Zorluk öğrenmeyi derinleştiren mekanizmadır',
          'Okumak, artık vakit kaybettiren bir alışkanlıktır',
          'Algoritmalar her zaman doğrudur',
        ],
        correctIndex: 1,
        explanation: '"friction isn’t a flaw in learning; it’s the very mechanism that deepens it."',
      },
      {
        prompt: '"Catalyst" bu bağlamda ne anlama gelir?',
        options: ['Engel', 'Hızlandırıcı etken', 'Kaçınılmaz sonuç', 'İstisna'],
        correctIndex: 1,
        explanation: 'Catalyst bir süreci başlatan veya hızlandıran etken demektir.',
      },
    ],
  },
  {
    id: 'story-c2-paradox-memory',
    level: 'C2',
    title: 'The Paradox of Memory',
    titleTr: 'Belleğin Paradoksu',
    subtitle: 'Unutmanın yaratıcı ve koruyucu yönü üzerine',
    setting: 'Radyo röportajı · Edebiyat ve biliş',
    lines: [
      {
        speaker: 'Host',
        english: 'We treat forgetting as a defect, yet you argue it is indispensable for clarity.',
        turkish: 'Unutmayı bir kusur olarak görüyoruz ama siz bunun berraklık için vazgeçilmez olduğunu savunuyorsunuz.',
      },
      {
        speaker: 'Prof. Demir',
        english: 'Indeed. An infallible memory would drown us in trivial, ephemeral details.',
        turkish: 'Gerçekten de. Yanılmaz bir hafıza bizi önemsiz, geçici ayrıntılar içinde boğardı.',
      },
      {
        speaker: 'Host',
        english: 'So selective retention lets us distill patterns out of raw experience?',
        turkish: 'Yani seçici hatırlama, ham deneyimden örüntüler süzmemizi mi sağlıyor?',
      },
      {
        speaker: 'Prof. Demir',
        english: 'Precisely. Abstraction hinges on discarding noise while preserving enduring meaning.',
        turkish: 'Tam olarak öyle. Soyutlama, kalıcı anlamı korurken gürültüyü elemeye dayanır.',
      },
      {
        speaker: 'Host',
        english: 'That reframes spaced repetition not as clinging to everything, but curating what matters.',
        turkish: 'Bu, aralıklı tekrarı her şeye tutunmak değil, önemli olanı özenle seçmek olarak yeniden tanımlıyor.',
      },
    ],
    keyWords: [
      { english: 'indispensable', turkish: 'vazgeçilmez', level: 'C2' },
      { english: 'ephemeral', turkish: 'geçici, kısa ömürlü', level: 'C2' },
      { english: 'distill', turkish: 'süzmek, damıtmak', level: 'C2' },
      { english: 'abstraction', turkish: 'soyutlama', level: 'C2' },
      { english: 'enduring', turkish: 'kalıcı, uzun ömürlü', level: 'C2' },
    ],
    questions: [
      {
        prompt: 'Prof. Demir’e göre "yanılmaz bir hafıza" neye yol açardı?',
        options: [
          'Bizi önemsiz ayrıntılar içinde boğardı',
          'Bizi her zaman haklı ve mutlu kılardı, hiç üzülmezdik',
          'Dil öğrenmeyi tamamen bitirirdi',
          'Uyku ihtiyacını azaltırdı',
        ],
        correctIndex: 0,
        explanation: '"drown us in trivial, ephemeral details" diyor.',
      },
      {
        prompt: '"Soyutlama" (abstraction) neye dayanır?',
        options: [
          'Her ayrıntıyı ezberlemeye',
          'Gürültüyü eleyip kalıcı anlamı korumaya',
          'Hiçbir şey hatırlamamaya',
          'Duyulan sesleri tekrar ederek ezberde tutmaya',
        ],
        correctIndex: 1,
        explanation: '"discarding noise while preserving enduring meaning" diyor.',
      },
      {
        prompt: '"Indispensable" kelimesinin en yakın karşılığı nedir?',
        options: ['Önemsiz', 'Vazgeçilmez', 'Geçici', 'Karmaşık'],
        correctIndex: 1,
        explanation: 'Indispensable "vazgeçilmez, olmazsa olmaz" anlamına gelir.',
      },
    ],
  },
];

/** The dialogues and the retold public-domain tales, from A1 to C2. */
export const MINI_STORIES: readonly MiniStory[] = withParsedStories(DIALOGUES, [
  A1_STORIES_TEXT,
  A2_STORIES_TEXT,
  B_STORIES_TEXT,
  C_STORIES_TEXT,
]);
