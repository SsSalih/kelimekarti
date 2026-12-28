/** Practice sets that compare words with each other. One line per question, split by "|". */

/** Correct word | wrong word | sentence | Turkish sentence | difference */
export const CONFUSED_WORDS = `borrow|lend|Can I ___ your pen for a minute?|Kalemini bir dakikalığına ödünç alabilir miyim?|borrow: ödünç almak, lend: ödünç vermek
lend|borrow|Could you ___ me ten pounds?|Bana on sterlin ödünç verebilir misin?|lend: ödünç vermek, borrow: ödünç almak
affect|effect|The rain did not ___ our plans.|Yağmur planlarımızı etkilemedi.|affect: etkilemek (fiil), effect: etki (isim)
effect|affect|The medicine had no ___ on him.|İlacın onun üzerinde hiç etkisi olmadı.|effect: etki (isim), affect: etkilemek (fiil)
advice|advise|She gave me some good ___.|Bana iyi tavsiyeler verdi.|advice: tavsiye (isim), advise: tavsiye etmek (fiil)
advise|advice|I ___ you to see a doctor.|Bir doktora görünmeni tavsiye ederim.|advise: tavsiye etmek (fiil), advice: tavsiye (isim)
lose|loose|Do not ___ your keys again.|Anahtarlarını yine kaybetme.|lose: kaybetmek, loose: bol, gevşek
loose|lose|These trousers are too ___ for me.|Bu pantolon bana çok bol.|loose: bol, gevşek, lose: kaybetmek
quite|quiet|The film was ___ long.|Film oldukça uzundu.|quite: oldukça, quiet: sessiz
quiet|quite|Please be ___ in the library.|Kütüphanede lütfen sessiz olun.|quiet: sessiz, quite: oldukça
rise|raise|Prices ___ every winter.|Fiyatlar her kış yükselir.|rise: kendisi yükselmek, raise: bir şeyi yükseltmek
raise|rise|Please ___ your hand before you speak.|Konuşmadan önce lütfen elini kaldır.|raise: bir şeyi kaldırmak, rise: kendisi yükselmek
say|tell|What did she ___ about the exam?|Sınav hakkında ne söyledi?|say: söylemek, tell: birine söylemek, anlatmak
tell|say|Can you ___ me the time?|Bana saati söyler misin?|tell kişi alır: tell me; say almaz: say to me
make|do|I always ___ mistakes when I am tired.|Yorgunken hep hata yaparım.|make a mistake, do homework denir
do|make|I must ___ my homework tonight.|Bu akşam ödevimi yapmalıyım.|do homework, make a mistake denir
sensitive|sensible|My skin is very ___ to the sun.|Cildim güneşe karşı çok hassas.|sensitive: hassas, sensible: mantıklı
sensible|sensitive|Taking a taxi was a ___ decision.|Taksiye binmek mantıklı bir karardı.|sensible: mantıklı, sensitive: hassas
economic|economical|The country has serious ___ problems.|Ülkenin ciddi ekonomik sorunları var.|economic: ekonomiyle ilgili, economical: tutumlu
economical|economic|This small car is very ___.|Bu küçük araba çok az yakar.|economical: tutumlu, economic: ekonomiyle ilgili
historic|historical|It was a ___ moment for the whole world.|Bütün dünya için tarihî bir andı.|historic: tarihe geçen, önemli, historical: tarihle ilgili
hard|hardly|She works very ___.|Çok sıkı çalışır.|hard: sıkı, çok, hardly: neredeyse hiç
hardly|hard|I could ___ hear him in the crowd.|Kalabalıkta onu neredeyse hiç duyamadım.|hardly: neredeyse hiç, hard: sıkı
late|lately|He arrived ten minutes ___.|On dakika geç geldi.|late: geç, lately: son zamanlarda
lately|late|Have you seen Can ___?|Son zamanlarda Can'ı gördün mü?|lately: son zamanlarda, late: geç
besides|beside|What do you do ___ painting?|Resim yapmanın dışında ne yaparsın?|besides: -den başka, beside: yanında
beside|besides|Come and sit ___ me.|Gel, yanıma otur.|beside: yanında, besides: -den başka
remind|remember|Please ___ me to call the bank.|Lütfen bankayı aramamı bana hatırlat.|remind: birine hatırlatmak, remember: kendisi hatırlamak
principal|principle|The ___ spoke to all the students.|Müdür bütün öğrencilerle konuştu.|principal: müdür, ana, principle: ilke
principle|principal|He would not lie; it was a matter of ___.|Yalan söylemezdi; bu bir ilke meselesiydi.|principle: ilke, principal: müdür
desert|dessert|It hardly ever rains in the ___.|Çölde neredeyse hiç yağmur yağmaz.|desert: çöl, dessert: tatlı
dessert|desert|We had ice cream for ___.|Tatlı olarak dondurma yedik.|dessert: tatlı, desert: çöl
accept|except|I am happy to ___ your offer.|Teklifinizi memnuniyetle kabul ediyorum.|accept: kabul etmek, except: hariç
except|accept|Everyone came ___ Deniz.|Deniz hariç herkes geldi.|except: hariç, accept: kabul etmek
job|work|She has a new ___ at the hospital.|Hastanede yeni bir işi var.|job sayılır: a job; work sayılmaz
work|job|I have a lot of ___ to do today.|Bugün yapacak çok işim var.|work sayılmaz: a lot of work; job sayılır
journey|travel|The ___ to Kars took twenty hours.|Kars yolculuğu yirmi saat sürdü.|journey: tek bir yolculuk, travel: genel olarak seyahat etmek
their|there|They forgot ___ tickets at home.|Biletlerini evde unuttular.|their: onların, there: orada
there|their|Put the box over ___.|Kutuyu şuraya koy.|there: orada, their: onların
its|it's|The dog hurt ___ leg.|Köpek bacağını incitti.|its: onun, it's: it is
than|then|My bag is heavier ___ yours.|Çantam seninkinden daha ağır.|than: -den, then: sonra
then|than|We ate first and ___ watched a film.|Önce yedik, sonra film izledik.|then: sonra, than: -den
whether|weather|I do not know ___ he will come.|Gelip gelmeyeceğini bilmiyorum.|whether: olup olmadığı, weather: hava
ensure|insure|Please ___ that the door is locked.|Lütfen kapının kilitli olduğundan emin olun.|ensure: garanti altına almak, insure: sigortalamak
adopt|adapt|They decided to ___ a child.|Bir çocuk evlat edinmeye karar verdiler.|adopt: evlat edinmek, benimsemek, adapt: uyum sağlamak
adapt|adopt|It takes time to ___ to a new school.|Yeni bir okula uyum sağlamak zaman alır.|adapt: uyum sağlamak, adopt: evlat edinmek
bring|take|Please ___ your book here tomorrow.|Yarın kitabını buraya getir lütfen.|bring: buraya getirmek, take: oraya götürmek
fun|funny|We had a lot of ___ at the party.|Partide çok eğlendik.|fun: eğlence, funny: komik
funny|fun|He told a ___ joke.|Komik bir fıkra anlattı.|funny: komik, fun: eğlence
interested|interesting|I am ___ in old maps.|Eski haritalara ilgi duyuyorum.|interested: ilgilenen kişi, interesting: ilgi çeken şey`;

/** Missing word | three wrong words | sentence | Turkish sentence | expression */
export const COLLOCATIONS = `make|do,take,give|I need to ___ a decision today.|Bugün bir karar vermem gerekiyor.|make a decision
take|make,do,have|Let's ___ a break for ten minutes.|On dakika ara verelim.|take a break
do|make,take,give|He never wants to ___ the dishes.|Bulaşıkları hiç yıkamak istemez.|do the dishes
pay|give,do,make|Please ___ attention to the road.|Lütfen yola dikkat et.|pay attention
catch|take,hold,have|Wear a coat or you will ___ a cold.|Mont giy, yoksa üşütürsün.|catch a cold
heavy|strong,big,hard|There was ___ rain all night.|Bütün gece şiddetli yağmur vardı.|heavy rain
strong|heavy,powerful,hard|I would like a cup of ___ tea.|Bir fincan demli çay istiyorum.|strong tea
fast|quick,rapid,speedy|We only had time for ___ food.|Yalnızca hazır yemeğe vaktimiz vardı.|fast food
quick|fast,rapid,hasty|I took a ___ shower and left.|Çabucak duş alıp çıktım.|a quick shower
keep|hold,save,stay|Can you ___ a secret?|Sır tutabilir misin?|keep a secret
tell|say,speak,talk|Always ___ the truth.|Her zaman doğruyu söyle.|tell the truth
break|crack,destroy,cut|He did not mean to ___ his promise.|Sözünü tutmamak istemedi.|break a promise
save|keep,win,hold|Take this road to ___ time.|Zaman kazanmak için bu yolu kullan.|save time
have|do,make,take|We usually ___ breakfast at eight.|Genellikle sekizde kahvaltı ederiz.|have breakfast
make|do,give,take|The children ___ too much noise.|Çocuklar çok gürültü yapıyor.|make noise
do|make,play,go|I ___ yoga every morning.|Her sabah yoga yaparım.|do yoga
play|do,make,go|They ___ chess after school.|Okuldan sonra satranç oynarlar.|play chess
go|do,play,make|We ___ swimming on Saturdays.|Cumartesileri yüzmeye gideriz.|go swimming
take|do,make,give|You must ___ this medicine twice a day.|Bu ilacı günde iki kez almalısın.|take medicine
give|make,do,tell|She will ___ a speech at the wedding.|Düğünde bir konuşma yapacak.|give a speech
make|do,take,find|It is easy to ___ friends at camp.|Kampta arkadaş edinmek kolaydır.|make friends
run|do,make,drive|They ___ a small hotel by the sea.|Deniz kenarında küçük bir otel işletiyorlar.|run a hotel
meet|catch,reach,find|We worked all night to ___ the deadline.|Son teslim tarihine yetişmek için bütün gece çalıştık.|meet a deadline
reach|arrive,catch,come|Did you ___ an agreement?|Bir anlaşmaya vardınız mı?|reach an agreement
raise|rise,lift,grow|The concert will ___ money for the school.|Konser okul için para toplayacak.|raise money
commit|make,do,perform|He did not ___ the crime.|Suçu o işlemedi.|commit a crime
set|put,give,lay|You should ___ yourself a goal.|Kendine bir hedef koymalısın.|set a goal
take|make,get,do|You should ___ advantage of the sale.|İndirimden yararlanmalısın.|take advantage of
make|do,take,get|Please ___ sure the lights are off.|Lütfen ışıkların kapalı olduğundan emin ol.|make sure
deep|strong,heavy,hard|The baby fell into a ___ sleep.|Bebek derin bir uykuya daldı.|a deep sleep
bright|strong,open,light|She has a ___ future ahead of her.|Önünde parlak bir gelecek var.|a bright future
high|big,tall,large|The train travels at ___ speed.|Tren yüksek hızla gidiyor.|high speed
bitterly|strongly,heavily,highly|I was ___ disappointed with the result.|Sonuç beni fena hâlde hayal kırıklığına uğrattı.|bitterly disappointed
highly|strongly,deeply,heavily|It is ___ unlikely that he will come.|Gelmesi pek olası değil.|highly unlikely
deeply|highly,strongly,heavily|We are ___ sorry for the delay.|Gecikme için çok özür dileriz.|deeply sorry
strongly|highly,deeply,heavily|I ___ recommend this book.|Bu kitabı kesinlikle öneririm.|strongly recommend
heavily|strongly,highly,deeply|The town depends ___ on tourism.|Kasaba büyük ölçüde turizme bağlı.|depend heavily on
draw|make,do,take|It is too early to ___ a conclusion.|Sonuç çıkarmak için henüz çok erken.|draw a conclusion
pose|make,do,put|Old batteries ___ a threat to nature.|Eski piller doğa için tehdit oluşturur.|pose a threat
conduct|make,give,hold|They will ___ a survey next month.|Gelecek ay bir anket yapacaklar.|conduct a survey`;

/** Turkish root | noun | verb | adjective | adverb ("-" when there is none) */
export const WORD_FAMILIES = `başarı|success|succeed|successful|successfully
karar|decision|decide|decisive|decisively
yaratma|creation|create|creative|creatively
güzellik|beauty|beautify|beautiful|beautifully
düşünce|thought|think|thoughtful|thoughtfully
güç|strength|strengthen|strong|strongly
eğitim|education|educate|educational|-
umut|hope|hope|hopeful|hopefully
rekabet|competition|compete|competitive|competitively
dikkat, özen|care|care|careful|carefully
tehlike|danger|endanger|dangerous|dangerously
çekicilik|attraction|attract|attractive|attractively
bilgi verme|information|inform|informative|informatively
üretim|production|produce|productive|productively
fark|difference|differ|different|differently
özgürlük|freedom|free|free|freely
korunma|protection|protect|protective|protectively
kolaylık|ease|ease|easy|easily
açıklama|explanation|explain|explanatory|-
hayal|imagination|imagine|imaginative|imaginatively
keyif|enjoyment|enjoy|enjoyable|enjoyably
güven|reliance|rely|reliable|reliably
uzunluk|length|lengthen|long|-
genişlik|width|widen|wide|widely
derinlik|depth|deepen|deep|deeply
zenginlik|riches|enrich|rich|richly
sinir, öfke|anger|anger|angry|angrily
sessizlik|silence|silence|silent|silently
zarar|harm|harm|harmful|harmfully
karşılaştırma|comparison|compare|comparative|comparatively
ikna|persuasion|persuade|persuasive|persuasively
artış|increase|increase|increasing|increasingly
gereklilik|necessity|necessitate|necessary|necessarily
çeşitlilik|variety|vary|various|variously
ekonomi|economy|economize|economical|economically
güvenlik|safety|save|safe|safely
varsayım|assumption|assume|assumed|-
hayranlık|admiration|admire|admirable|admirably
sağlık|health|heal|healthy|healthily
kesinlik|certainty|ascertain|certain|certainly`;
