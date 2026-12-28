/**
 * Reinforcement for every lesson, in a compact form that `grammarExtras.ts` reads:
 *   #rule-id
 *   English with the {taught part} marked | Türkçesi
 *   ? sentence with ___ | right answer, other options | explanation      (choice)
 *   = sentence with ___ | right answer / also accepted | hint | explanation (typed)
 */
export const GRAMMAR_EXTRA_TEXT = `
#to-be
My name {is} Deniz.|Benim adım Deniz.
You {are} my best friend.|Sen benim en iyi arkadaşımsın.
The shops {aren't} open today.|Dükkânlar bugün açık değil.
{Is} your father a doctor?|Baban doktor mu?
? My cats ___ under the bed.|are,is,am,be|My cats = they, bu yüzden "are".
? I ___ hungry, thank you.|am not,isn't,aren't,not am|I ile yalnızca "am not" kullanılır.
= ___ they from Italy?|Are|Soru, they ile|they ile soru "Are" ile başlar.
= The soup ___ very hot.|is|it yerine geçen tekil isim|The soup = it → is.
#pronouns-possessives
This is {my} brother, and I love {him}.|Bu benim kardeşim ve onu seviyorum.
{Her} house is near the school.|Onun evi okula yakın.
The blue bag is {mine}.|Mavi çanta benim.
They invited {us} to {their} party.|Bizi partilerine davet ettiler.
? Ayşe is my friend. I like ___.|her,she,hers,his|Fiilden sonra nesne zamiri gelir: her.
? This is not your pen. It is ___.|mine,my,me,I|Arkasında isim yoksa "mine" kullanılır.
= We live here. This is ___ house.|our|we → ?|Sahiplik sıfatı: we → our.
= Tom has a dog. ___ dog is black.|His|he → ?|Erkek sahip için "his" kullanılır.
#articles
There is {an} orange and {a} pear on the table.|Masada bir portakal ve bir armut var.
Put {the} keys on {the} table.|Anahtarları masaya koy.
She is {an} engineer.|O bir mühendis.
{The} sun is hot today.|Güneş bugün sıcak.
? He eats ___ egg every morning.|an,a,the,-|egg sesli harfle başlar: an egg.
? I bought a book. ___ book is great.|The,A,An,-|İkinci kez söylenince artık bellidir: the.
= She is ___ teacher.|a|meslek, sessiz harf|Tekil mesleklerin önüne a / an gelir.
= It was ___ honest answer.|an|h okunmaz|honest "onist" diye okunur, sesli sesle başlar: an.
#plurals-there-is
{There is} a bank near my house.|Evimin yakınında bir banka var.
{There are} two {children} in the park.|Parkta iki çocuk var.
{There isn't} any milk in the fridge.|Buzdolabında hiç süt yok.
{Are there} three {boxes} on the table?|Masada üç kutu mu var?
? There ___ five eggs in the box.|are,is,am,be|five eggs çoğuldur: there are.
? I can see two ___ in the street.|women,woman,womans,womens|woman düzensiz çoğul olur: women.
= ___ there a hospital in this town?|Is|tekil soru|a hospital tekildir: Is there ...?
= The baby has two new ___. (tooth)|teeth|düzensiz çoğul|tooth → teeth.
#demonstratives
{This} is my teacher, Mrs Kaya.|Bu benim öğretmenim, Kaya Hanım.
{Those} birds are very big.|Şuradaki kuşlar çok büyük.
{These} shoes are too small for me.|Bu ayakkabılar bana çok küçük.
Who is {that} man near the door?|Kapının yanındaki şu adam kim?
? ___ apples here are sweet.|These,This,That,Those|Yakın ve çoğul: these.
? Look at ___ star in the sky!|that,this,those,these|Uzak ve tekil: that.
= Come here. Is ___ your bag?|this|yakın, tekil|Çanta yakında olduğu için this.
= ___ houses over there are old.|Those|uzak, çoğul|over there uzağı gösterir: those.
#have-got
I {have got} a big family.|Kalabalık bir ailem var.
She {has} a small red car.|Küçük kırmızı bir arabası var.
We {haven't got} any bread.|Hiç ekmeğimiz yok.
{Have} you {got} a pen?|Kalemin var mı?
? My brother ___ got blue eyes.|has,have,is,do|he / she / it ile has.
? They ___ got a garden.|haven't,hasn't,aren't,isn't|they ile haven't got.
= Our house ___ three rooms. (sahip)|has / has got|it → ?|Our house = it → has.
= ___ your mother got a job?|Has|soru, she|she ile soru "Has" ile başlar.
#adjective-basics
It is a {cold} day.|Soğuk bir gün.
They live in a {big white} house.|Büyük beyaz bir evde yaşıyorlar.
The water is {warm}.|Su ılık.
I need two {small} boxes.|İki küçük kutuya ihtiyacım var.
? She has ___ .|long black hair,hair long black,black long hair,long hair black|Sıfat isimden önce gelir; boyut renkten öncedir.
? These are ___ books.|old,olds,an old,the olds|Sıfatlar çoğul eki almaz.
= I want a ___ car, not a slow one. (hızlı)|fast / quick|slow'un zıttı|Sıfat, a ile isim arasında durur.
= The flowers are ___. (güzel)|beautiful / pretty / lovely / nice|bea... ile başlar|be fiilinden sonra sıfat tek başına gelir.
#present-simple
My father {works} in a bank.|Babam bir bankada çalışıyor.
We {don't eat} meat.|Biz et yemeyiz.
{Do} you {like} music?|Müzik sever misin?
The shop {opens} at nine.|Dükkân dokuzda açılır.
? She ___ English every day.|studies,study,studys,studying|he / she / it ile -y → -ies.
? He ___ coffee.|doesn't drink,don't drink,doesn't drinks,not drinks|doesn't fiilin -s ekini üstüne alır.
= ___ your sister live here?|Does|she ile soru|Tekil özneyle soru "Does" ile kurulur.
= My mother ___ TV in the evening. (watch)|watches|-ch sonrası ek|-ch ile biten fiile -es gelir.
#question-words
{Where} is the bus stop?|Otobüs durağı nerede?
{What time} is the lesson?|Ders saat kaçta?
{Who} is your teacher?|Öğretmenin kim?
{How many} books do you have?|Kaç kitabın var?
? ___ is your birthday? - In May.|When,Where,Who,What|Zaman sorulur: when.
? ___ are you sad? - Because I am ill.|Why,Who,Where,When|because ile yanıtlanan soru why'dır.
= ___ old is your brother?|How|yaş sorusu|Yaş "How old" ile sorulur.
= ___ much is this shirt?|How|fiyat sorusu|Fiyat "How much" ile sorulur.
#can-ability
I {can} swim, but I {can't} dive.|Yüzebilirim ama dalamam.
My grandmother {can} speak French.|Büyükannem Fransızca konuşabilir.
{Can} you {ride} a bike?|Bisiklete binebilir misin?
We {can't} see the board.|Tahtayı göremiyoruz.
? She can ___ the piano.|play,plays,playing,to play|can'den sonra fiil yalın gelir.
? He ___ drive. He is only ten.|can't,can,doesn't can,not can|Yapamama: can't.
= ___ your dog swim?|Can|yetenek sorusu|Soru "Can" ile başlar.
= I am sorry, I ___ come today. I am ill.|can't / cannot|olumsuz|Mümkün değil: can't.
#prepositions-place-time
The keys are {on} the table.|Anahtarlar masanın üstünde.
We have English {on} Monday.|Pazartesi İngilizcemiz var.
My birthday is {in} July.|Doğum günüm temmuzda.
The film starts {at} eight o'clock.|Film saat sekizde başlıyor.
? The keys are ___ my pocket.|in,on,at,to|İçinde olma: in.
? I wake up ___ seven.|at,on,in,to|Saatlerle at kullanılır.
= It often snows ___ winter.|in|mevsim|Mevsimlerde in kullanılır.
= She is ___ home now.|at|kalıp|"Evde" kalıbı at home'dur.
#present-continuous
I {am cooking} dinner now.|Şu an akşam yemeği pişiriyorum.
Look! The cat {is climbing} the tree.|Bak! Kedi ağaca tırmanıyor.
They {aren't listening} to me.|Beni dinlemiyorlar.
Where {are} you {going}?|Nereye gidiyorsun?
? Look! The bus ___.|is coming,comes,come,coming|Look! şu anı gösterir: is coming.
? We ___ TV now. We are eating.|aren't watching,don't watch,isn't watching,not watching|we + aren't + -ing.
= She is ___ a letter. (write)|writing|sondaki -e düşer|write → writing.
= ___ he working today?|Is|he ile soru|be fiili başa geçer: Is he ...?
#present-verbs-stative
I {know} the answer.|Cevabı biliyorum.
She {is reading} now, but she usually {watches} TV.|Şu an okuyor ama genellikle televizyon izler.
We {need} some water.|Biraz suya ihtiyacımız var.
He {doesn't understand} the question.|Soruyu anlamıyor.
? I ___ this song!|love,am loving,loving,loves|Duygu fiilleri -ing almaz.
? She ___ to school by bus every day.|goes,is going,go,going|every day alışkanlıktır: geniş zaman.
= Listen! Somebody ___ singing.|is|şu an|Listen! şu anı gösterir: is singing.
= I ___ (want) a glass of water, please.|want|durum fiili|want durum fiilidir, -ing almaz.
#imperatives-lets
{Open} your books, please.|Kitaplarınızı açın, lütfen.
{Don't touch} that! It is hot.|Ona dokunma! Sıcak.
{Let's go} to the cinema tonight.|Bu akşam sinemaya gidelim.
{Turn} left at the bank.|Bankadan sola dön.
? ___ run in the school!|Don't,Not,No,Doesn't|Olumsuz emir "Don't + fiil" ile kurulur.
? It is sunny. ___ go to the beach.|Let's,Let,Lets,Let we|Öneri: Let's + yalın fiil.
= ___ quiet, please! (olmak)|Be|be fiili yalın|be fiilinin emri "Be"dir.
= ___ forget your umbrella!|Don't / Do not|olumsuz emir|Unutma! → Don't forget.
#past-was-were
I {was} at the cinema last night.|Dün gece sinemadaydım.
The rooms {were} very clean.|Odalar çok temizdi.
It {wasn't} cold last night.|Dün gece hava soğuk değildi.
{Were} you at school on Friday?|Cuma günü okulda mıydın?
? My parents ___ in Ankara last week.|were,was,are,is|they → were.
? The film ___ good. I didn't like it.|wasn't,weren't,isn't,aren't|it → wasn't.
= Where ___ you last night?|were|you, geçmiş|you ile were.
= She ___ very tired after work yesterday.|was|she, geçmiş|she ile was.
#past-simple
We {visited} my aunt last Sunday.|Geçen pazar teyzemi ziyaret ettik.
He {went} to bed at ten.|Onda yatmaya gitti.
I {didn't have} breakfast today.|Bugün kahvaltı yapmadım.
{Did} she {call} you?|Seni aradı mı?
? They ___ a new car last month.|bought,buyed,buy,buys|buy düzensizdir: bought.
? Did you ___ the film?|like,liked,likes,liking|did varken fiil yalın kalır.
= I ___ my friend in the park yesterday. (see)|saw|düzensiz|see → saw.
= She ___ go to work yesterday.|didn't / did not|olumsuz geçmiş|Olumsuz geçmiş: didn't + yalın fiil.
#future-will
I {will help} you with your bags.|Çantalarına yardım ederim.
It {will be} sunny tomorrow.|Yarın hava güneşli olacak.
She {won't come} to the party.|Partiye gelmeyecek.
{Will} you {open} the window, please?|Pencereyi açar mısın, lütfen?
? I think they ___ the game.|will win,win will,wills win,will wins|will + yalın fiil.
? Don't worry, I ___ tell anyone.|won't,don't will,willn't,not will|will not = won't.
= The phone is ringing. I ___ answer it.|will / 'll|anlık karar|O an verilen karar: will.
= She will ___ a doctor one day. (olmak)|be / become|yalın fiil|will'den sonra yalın fiil gelir.
#quantifiers
There isn't {much} sugar left.|Pek şeker kalmadı.
I have {a few} good friends in this city.|Bu şehirde birkaç iyi arkadaşım var.
Can I have {some} bread, please?|Biraz ekmek alabilir miyim, lütfen?
We don't have {any} homework today.|Bugün hiç ödevimiz yok.
? How ___ chairs do we need?|many,much,any,some|chairs sayılabilir: many.
? There is ___ milk in the bottle, but not a lot.|a little,a few,many,any|milk sayılamaz: a little.
= Are there ___ shops near here?|any|soru, çoğul|Soruda genellikle any kullanılır.
= I drink a ___ of water every day.|lot|a ... of|a lot of her iki tür isimle de olur.
#frequency-adverbs
He {always} forgets his keys.|Anahtarlarını hep unutur.
I am {never} late for work.|İşe asla geç kalmam.
We {sometimes} have lunch together.|Bazen öğle yemeğini birlikte yeriz.
How {often} do you go to the gym?|Spor salonuna ne sıklıkla gidersin?
? She ___ at home on Sundays.|is usually,usually is at,usually be,are usually|Sıklık zarfı be fiilinden sonra gelir.
? They ___ meat.|never eat,eat never,don't never eat,never eats|Zarf ana fiilden önce gelir; never zaten olumsuzdur.
= I go swimming ___ a week. (iki kez)|twice / two times|tek kelime|İki kez = twice.
= My brother ___ gets up early; he hates mornings. (nadiren)|rarely / seldom|r ile başlar|rarely, ana fiilin önündedir.
#basic-connectors
The bus was late, {so} we walked to school.|Otobüs gecikti, bu yüzden okula yürüdük.
I am happy {because} my friends are here.|Arkadaşlarım burada olduğu için mutluyum.
The hotel is small {but} very comfortable.|Otel küçük ama çok rahat.
We can walk {or} take the bus.|Yürüyebiliriz ya da otobüse binebiliriz.
? It was raining, ___ we took a taxi.|so,because,but,or|Sonuç bildirir: so.
? I like the dress, ___ it is too expensive.|but,so,or,because|Zıtlık: but.
= He can't play ___ his leg hurts.|because|neden|Neden bildirir: because.
= We bought some bread ___ cheese.|and|ekleme|İki şeyi birbirine ekler: and.
#polite-requests
{Could} you {speak} more slowly, please?|Daha yavaş konuşabilir misiniz, lütfen?
I{'d like} a table for two.|İki kişilik bir masa istiyorum.
{May} I {use} your phone for a minute?|Telefonunuzu bir dakika kullanabilir miyim?
{Would} you {like} to sit down?|Oturmak ister misiniz?
? ___ you like something to drink?|Would,Do,Are,Will|Kibar teklif: Would you like ...?
? I would like ___ a room, please.|to book,book,booking,booked|would like + to + fiil.
= ___ I come in, please? (izin)|May / Can / Could|kibar izin|İzin istemek için May / Could / Can.
= Could you ___ me the salt, please?|pass / give|uzatmak, yalın fiil|could'dan sonra fiil yalındır.
#comparatives-superlatives
This exercise is {easier than} the last one.|Bu alıştırma sonuncudan daha kolay.
Istanbul is {the biggest} city in Turkey.|İstanbul Türkiye'nin en büyük şehridir.
My new job is {more interesting than} my old one.|Yeni işim eskisinden daha ilginç.
He is {as tall as} his father.|Babası kadar uzun.
? Today is ___ than yesterday.|hotter,hoter,more hot,hottest|Tek hece, sessiz harf ikizlenir: hotter.
? This is the ___ film I have ever seen.|worst,baddest,worse,most bad|bad → worse → worst.
= A train is ___ than a bus. (fast)|faster|tek hece|Kısa sıfata -er gelir.
= She is the ___ popular singer in the country.|most|uzun sıfat, en üstünlük|Uzun sıfatlarda the most.
#modal-verbs
You {should} drink more water.|Daha çok su içmelisin.
We {must} wear a uniform at school.|Okulda üniforma giymek zorundayız.
You {don't have to} come if you are busy.|Meşgulsen gelmek zorunda değilsin.
You {mustn't} smoke in the hospital.|Hastanede sigara içmemelisin.
? You look ill. You ___ see a doctor.|should,shouldn't,mustn't,don't have to|Öğüt: should.
? It is Sunday. I ___ get up early.|don't have to,mustn't,must,should to|Zorunluluk yok: don't have to.
= She ___ to work on Saturdays. (have)|has|she, zorunluluk|she has to.
= You ___ touch that wire! It is dangerous.|mustn't / must not|yasak|Yasak: mustn't.
#future-going-to
We {are going to paint} the kitchen next week.|Gelecek hafta mutfağı boyayacağız.
Look at those clouds! It {is going to rain}.|Şu bulutlara bak! Yağmur yağacak.
I{'m not going to buy} that car.|O arabayı almayacağım.
{Are} you {going to invite} her?|Onu davet edecek misin?
? She ___ study medicine.|is going to,going to,is going,will going to|be + going to + yalın fiil.
? Be careful! You ___ fall!|are going to,will to,going to,is going to|Görünen kanıta dayalı tahmin.
= Where ___ you going to stay in Rome?|are|you ile|you ile soru "are" ile kurulur.
= They are going to ___ a new house. (build)|build|yalın fiil|to'dan sonra fiil yalın.
#past-continuous
I {was having} a shower when you called.|Sen aradığında duş alıyordum.
The children {were playing} while we were cooking.|Biz yemek yaparken çocuklar oynuyordu.
She {wasn't listening} to the teacher.|Öğretmeni dinlemiyordu.
What {were} you {doing} at nine last night?|Dün gece dokuzda ne yapıyordun?
? He ___ his car when it started to rain.|was washing,washed,is washing,were washing|Süren iş, kısa olayla bölünür.
? While I was walking home, I ___ an old friend.|met,was meeting,meet,meeting|Araya giren kısa olay: past simple.
= They ___ sleeping when the storm began.|were|they|they ile were + -ing.
= It ___ snowing when we left.|was|it|it ile was + -ing.
#indefinite-pronouns
{Somebody} is knocking at the door.|Birisi kapıyı çalıyor.
I don't have {anything} to wear.|Giyecek hiçbir şeyim yok.
{Everyone} in my family likes fish.|Ailemdeki herkes balık sever.
There is {nowhere} to sit here.|Burada oturacak hiçbir yer yok.
? Is there ___ in the kitchen?|anybody,somebody not,nobody not,everybody any|Soruda kişi: anybody.
? I know ___ about cars. I can't help you.|nothing,anything,something,everything|Fiil olumlu, anlam olumsuz: nothing.
= Let's go ___ warm this summer. (bir yer)|somewhere|yer|Olumlu cümlede yer: somewhere.
= Everybody ___ tired after the trip. (be, geçmiş)|was|tekil sayılır|everybody tekil fiil alır.
#too-enough
This bag is {too heavy} for me.|Bu çanta benim için fazla ağır.
You are not {old enough} to drive.|Araba kullanacak yaşta değilsin.
There are {too many} people on this bus.|Bu otobüste çok fazla insan var.
We don't have {enough time} to eat.|Yemek yiyecek kadar vaktimiz yok.
? The soup is ___ hot to eat.|too,enough,very much,too much|too + sıfat + to.
? This box is not ___ for all my books.|big enough,enough big,too big,big too|Sıfat + enough: big enough.
= Is there ___ milk for everyone?|enough|yeterli|enough isimden önce gelir.
= I ate too ___ chocolate and felt sick.|much|sayılamaz|chocolate sayılamaz: too much.
#used-to
I {used to} have long hair.|Eskiden saçım uzundu.
We {didn't use to} live in this city.|Eskiden bu şehirde yaşamazdık.
{Did} you {use to} play football?|Eskiden futbol oynar mıydın?
My father {used to} smoke, but he stopped.|Babam eskiden sigara içerdi ama bıraktı.
? My father ___ smoke, but he stopped.|used to,use to,was use to,is used to|Bırakılmış alışkanlık: used to.
? Did she ___ work here?|use to,used to,uses to,using to|did varken use to.
= I ___ use to like vegetables.|didn't / did not|olumsuz|Olumsuzda didn't use to.
= They used to ___ in a village. (live)|live|yalın fiil|used to + yalın fiil.
#conditional-zero-first
If you {don't water} plants, they {die}.|Bitkileri sulamazsan ölürler.
If you {hurry}, you {will catch} the bus.|Acele edersen otobüse yetişirsin.
You {will be} late if you {don't hurry}.|Acele etmezsen geç kalacaksın.
Where {will} you {stay} if the hotel {is} full?|Otel doluysa nerede kalacaksın?
? If she ___ early, we will eat together.|comes,will come,came,come|If'li yarıda geniş zaman kullanılır.
? If you leave ice in the sun, it ___.|melts,will to melt,melted,melting|Her zaman doğru olan şeyde iki yarı da geniş zamandır.
= If she studies, she ___ pass the exam.|will / 'll|gelecekteki sonuç|1. tip: if + geniş zaman, will.
= We will miss the bus if we ___ leave now.|don't / do not|olumsuz geniş zaman|if bölümünde geniş zaman olumsuzu.
#present-perfect
I {have never eaten} sushi.|Hiç suşi yemedim.
She {has just finished} her homework.|Ödevini az önce bitirdi.
{Have} you {ever broken} your arm?|Hiç kolunu kırdın mı?
We {have lived} here {since} 2015.|2015'ten beri burada yaşıyoruz.
? I ___ my keys. I can't open the door.|have lost,lost have,has lost,am lost|Sonucu şimdi hissediliyor: have + V3.
? They have been married ___ ten years.|for,since,from,during|Süre uzunluğu: for.
= He has ___ to Spain three times. (be)|been|be'nin V3'ü|Gidip dönmüş: has been to.
= Have you finished your report ___? (henüz)|yet|cümle sonu|Soru ve olumsuzda yet sona gelir.
#ed-ing-adjectives-adverbs
The film was so {boring} that we left early.|Film öyle sıkıcıydı ki erken çıktık.
I was {surprised} by her answer.|Cevabına şaşırdım.
He speaks {quietly} but {clearly}.|Alçak sesle ama anlaşılır konuşur.
It was an {exciting} match, and we were all {excited}.|Heyecanlı bir maçtı ve hepimiz heyecanlıydık.
? I am ___ in learning Japanese.|interested,interesting,interest,interestingly|Kişinin duygusu: -ed.
? She sings ___ .|beautifully,beautiful,beauty,more beautiful|Fiili niteleyen zarf: -ly.
= The news was very ___. (shock)|shocking|duyguyu yaratan|Etkiyi yaratan şey: -ing.
= You should drive more ___. (slow)|slowly|zarf|Fiili nitelediği için slowly.
#gerund-vs-infinitive
I enjoy {cooking} for my friends.|Arkadaşlarıma yemek yapmaktan hoşlanırım.
They decided {to sell} their house.|Evlerini satmaya karar verdiler.
She is good at {solving} problems.|Sorun çözmede iyidir.
We stopped {to buy} some water.|Su almak için durduk.
? He promised ___ late again.|not to be,not being,to not being,don't be|promise + (not) to + fiil.
? Would you mind ___ the window?|closing,to close,close,closed|mind + -ing.
= I am looking forward to ___ you. (see)|seeing|to burada edat|look forward to + -ing.
= I would like ___ a complaint. (make)|to make|would like ...|would like + to + fiil.
#future-compare
I{'m meeting} Can at six; we arranged it yesterday.|Altıda Can'la buluşuyorum; dün ayarladık.
That looks heavy. I{'ll carry} it for you.|Ağır görünüyor. Senin için taşırım.
She{'s going to study} law; she has already applied.|Hukuk okuyacak; başvurusunu yaptı bile.
The film {starts} at 7.40 tonight.|Film bu akşam 7.40'ta başlıyor.
? "We have no milk." "OK, I ___ some."|will get,am getting,get,am going get|O an verilen karar: will.
? We ___ to Rome on Friday; I have the tickets here.|are flying,will flying,fly to,flying|Kesinleşmiş düzenleme: be + -ing.
= I've decided. I am going ___ change my job.|to|be going ...|Önceden verilmiş karar: going to.
= What time ___ the film start tonight?|does|program|Programlar geniş zamanla söylenir.
#present-perfect-continuous
I {have been waiting} for you since noon.|Öğlenden beri seni bekliyorum.
She is tired because she {has been working} all night.|Yorgun çünkü bütün gece çalıştı.
What {have} you {been doing} all morning?|Bütün sabah ne yapıyordun?
It {hasn't been raining} long.|Yağmur yağalı çok olmadı.
? Your eyes are red. Have you been ___?|crying,cried,cry,to cry|have been + -ing.
? I have ___ him for years.|known,been knowing,knew,know|know durum fiilidir, -ing almaz.
= They have been playing ___ two hours.|for|süre|Süre uzunluğu: for.
= He ___ been studying since breakfast.|has|he|he ile has been + -ing.
#past-perfect
The film {had started} before we arrived.|Biz varmadan film başlamıştı.
I didn't laugh because I {had heard} the joke before.|Şakayı daha önce duyduğum için gülmedim.
She realised that she {had left} her bag on the train.|Çantasını trende bıraktığını fark etti.
{Had} they {eaten} before you called them?|Sen onları aramadan önce yemek yemişler miydi?
? When I got home, everyone ___ to bed.|had gone,has gone,went before,had went|Önce olan olay: had + V3.
? He was nervous because he ___ flown before.|had never,has never,never did,was never|Geçmişten önceki deneyim: had never.
= By the time the police came, the thief had ___. (escape)|escaped|V3|had + V3.
= I ___ not eaten all day, so I was starving.|had|geçmişten önce|Açlığın nedeni daha önceydi: had not eaten.
#question-tags
The water {is} warm, {isn't it}?|Su ılık, değil mi?
You don't eat meat, {do you}?|Et yemiyorsun, değil mi?
They have finished, {haven't they}?|Bitirdiler, değil mi?
Let's take a break, {shall we}?|Bir mola verelim, olur mu?
? She can drive, ___?|can't she,can she,doesn't she,isn't she|Olumlu cümle, olumsuz ek soru.
? You went to Paris, ___?|didn't you,weren't you,did you,don't you|Geçmiş fiil: didn't.
= He isn't coming, ___ he?|is|olumlu|Olumsuz cümle, olumlu ek soru.
= Nobody called, ___ they?|did|nobody olumsuz sayılır|nobody zaten olumsuzdur: did they?
#modals-deduction
She {must be} at home; her lights are on.|Evde olmalı; ışıkları açık.
He {can't be} a doctor; he is only nineteen.|Doktor olamaz; daha on dokuz yaşında.
She {might} be at the library; I'm not sure.|Kütüphanede olabilir, emin değilim.
This {could be} the key we are looking for.|Bu, aradığımız anahtar olabilir.
? You have worked all day. You ___ be tired.|must,can't,might not,should to|Güçlü çıkarım: must.
? That ___ be Tom. He is in Canada this week.|can't,must,might,mustn't|İmkânsız: can't.
= Take a coat. It ___ rain later. (belki)|might / may / could|olasılık|Belirsiz olasılık: might.
= They ___ know each other; they are hugging. (kesin)|must|güçlü tahmin|Kanıta dayalı çıkarım: must.
#relative-clauses
The woman {who} lives next door is a pilot.|Yan evde yaşayan kadın pilot.
This is the café {where} we first met.|Burası ilk tanıştığımız kafe.
I lost the watch {that} you gave me.|Bana verdiğin saati kaybettim.
He is the man {whose} car was stolen.|Arabası çalınan adam o.
? The book ___ I am reading is about space.|which,who,where,whose|Nesne için which / that.
? That is the hotel ___ we stayed.|where,which,who,that is|Yer: where.
= People ___ smoke get ill more often.|who / that|kişi|Kişi için who / that.
= I have a friend ___ father is a chef.|whose|sahiplik|"Babası" sahiplik bildirir: whose.
#passive-basic
Coffee {is grown} in Brazil.|Kahve Brezilya'da yetiştirilir.
The window {was broken} last night.|Pencere dün gece kırıldı.
These phones {are made} in Korea.|Bu telefonlar Kore'de yapılır.
{Was} the letter {sent} yesterday?|Mektup dün gönderildi mi?
? The museum ___ in 1950.|was built,built,is build,was building|be + V3.
? English ___ in many countries.|is spoken,speaks,is speaking,spoke|Eylemi yapan önemli değil: edilgen.
= The rooms are ___ every day. (clean)|cleaned|V3|are + V3.
= This picture was painted ___ my grandfather.|by|yapan kişi|Eylemi yapan "by" ile söylenir.
#second-conditional
If I {had} more money, I {would travel} more.|Daha çok param olsa daha çok gezerdim.
What {would} you {do} if you {lost} your passport?|Pasaportunu kaybetsen ne yapardın?
If I {were} you, I {wouldn't sign} it.|Yerinde olsam onu imzalamazdım.
She {would be} happier if she {changed} her job.|İşini değiştirse daha mutlu olurdu.
? If we ___ a car, we could go to the beach.|had,have,would have,will have|Hayalî durum: if + past.
? If I won the lottery, I ___ a boat.|would buy,will buy,bought,buy|Sonuçta would + V1.
= If he ___ here, he would help us. (be)|were / was|hayalî be|2. tipte her özneyle were.
= I would buy it if it ___ so expensive. (be, olumsuz)|weren't / wasn't / were not / was not|olumsuz|Hayalî olumsuz: weren't.
#reported-speech
She said that she {was} tired.|Yorgun olduğunu söyledi.
He told me that he {had lost} his job.|Bana işini kaybettiğini söyledi.
They asked me where I {lived}.|Bana nerede yaşadığımı sordular.
The doctor told him {not to eat} salt.|Doktor ona tuz yememesini söyledi.
? "I will call you." She said she ___ call me.|would,will,can,is going|will → would.
? He ___ me that the shop was closed.|told,said,said to,telled|told + kişi; said kişisiz kullanılır.
= She asked me ___ I liked the film. (evet/hayır sorusu)|if / whether|-ıp ...madığı|Evet/hayır sorusu if ile aktarılır.
= "Wait here." He told us ___ wait there.|to|emir aktarımı|Emir "to + fiil" ile aktarılır.
#phrasal-verbs-order
Please {turn off} the lights.|Lütfen ışıkları kapat.
It's cold; {put} your coat {on}.|Hava soğuk; paltonu giy.
She {picked} me {up} from the airport.|Beni havalimanından aldı.
We need to {look after} our grandparents.|Büyükannemize ve büyükbabamıza bakmamız gerek.
? Here is the form. Please ___ .|fill it in,fill in it,it fill in,fill in|Zamir araya girer: fill it in.
? He ___ smoking last year.|gave up,gave up to,up gave,gave off|Bırakmak: give up.
= I don't know this word. I will look it ___.|up|sözlükten bakmak|look up = sözlükten bakmak.
= The plane took ___ an hour late.|off|havalanmak|take off = havalanmak.
#contrast-linkers
{Although} it was expensive, we bought it.|Pahalı olmasına rağmen onu aldık.
{Despite} the noise, the baby slept well.|Gürültüye rağmen bebek iyi uyudu.
The hotel was old; {however}, it was very clean.|Otel eskiydi; ancak çok temizdi.
He went to work {in spite of} feeling ill.|Hasta hissetmesine rağmen işe gitti.
? ___ he is rich, he lives simply.|Although,Despite,However,In spite of|Arkasında tam cümle var: although.
? ___ the heavy rain, the match went on.|Despite,Although,However,Even|Arkasında isim var: despite.
= She studied hard; ___, she failed the exam. (ancak)|however / nevertheless / nonetheless / still|virgülle ayrılır|İki cümleyi zıtlıkla bağlar: however.
= They won in ___ of their mistakes.|spite|in ... of|in spite of = despite.
#get-used-to
I am {used to driving} in heavy traffic.|Yoğun trafikte araba kullanmaya alışkınım.
You will soon {get used to} the weather.|Yakında havaya alışırsın.
She {isn't used to} living alone.|Yalnız yaşamaya alışkın değil.
It took me months to {get used to working} at night.|Gece çalışmaya alışmam aylar sürdü.
? He is not used to ___ early.|getting up,get up,got up,gets up|to burada edattır: -ing.
? We are slowly getting used ___ the new system.|to,with,for,at|used to.
= I grew up here, so I ___ used to the cold.|am / 'm|alışkın olmak|be used to = alışkın olmak.
= Did it take long to ___ used to the food?|get|alışma süreci|Süreç: get used to.
#modal-perfects
You {should have told} me the truth.|Bana gerçeği söylemeliydin.
She {might have missed} the train.|Treni kaçırmış olabilir.
They {can't have finished} already; it's too hard.|Çoktan bitirmiş olamazlar; çok zor.
I {could have helped}, but nobody asked me.|Yardım edebilirdim ama kimse istemedi.
? The streets are flooded. It ___ all night.|must have rained,must rain,should have rained,can't have rained|Geçmişe dair güçlü çıkarım.
? I feel ill. I ___ so much cake.|shouldn't have eaten,shouldn't eat,mustn't have eaten,couldn't have eaten|Pişmanlık: shouldn't have + V3.
= You could have ___ yourself! (hurt)|hurt|V3 aynı|could have + V3.
= She is late. She must ___ got lost.|have|kipten sonra|modal + have + V3.
#third-conditional
If you {had told} me, I {would have met} you at the station.|Söyleseydin seni istasyonda karşılardım.
He {wouldn't have missed} the train if he {had left} earlier.|Daha erken çıksaydı treni kaçırmazdı.
If she {had studied}, she {might have passed}.|Çalışsaydı geçebilirdi.
What {would} you {have done} if they {had refused}?|Reddetselerdi ne yapardın?
? If he ___ slower, he wouldn't have crashed.|had driven,drove,would have driven,has driven|if + had + V3.
= If it had snowed, we ___ have gone skiing.|would|sonuç yarısı|Sonuç: would have + V3.
= If it hadn't rained, we would have ___ out. (go)|gone|V3|would have + V3.
= If they ___ left earlier, they would have caught the bus.|had|geçmiş koşul|if + had + V3.
#wish-if-only
I wish I {spoke} better English.|Keşke daha iyi İngilizce konuşsam.
She wishes she {hadn't said} that.|Keşke onu söylemeseydim diyor.
If only it {would stop} raining!|Keşke yağmur dursa!
I wish we {had} a bigger kitchen.|Keşke daha büyük bir mutfağımız olsa.
? I wish it ___ so cold today.|weren't,isn't,won't be,hasn't been|Şu anki durum için wish + geçmiş zaman.
? He wishes he ___ that car last year.|hadn't bought,didn't buy,doesn't buy,wouldn't buy|Geçmişe pişmanlık: had + V3.
= I wish you ___ stop interrupting me!|would|şikâyet|Rahatsız eden davranış: wish + would.
= If only we ___ earlier! We missed the train. (leave)|had left|geçmiş pişmanlık|Geçmiş için had + V3.
#passive-advanced
The new hospital {will be opened} next month.|Yeni hastane gelecek ay açılacak.
The bridge {is being repaired} at the moment.|Köprü şu anda onarılıyor.
Three suspects {have been arrested} so far.|Şimdiye dek üç şüpheli tutuklandı.
This form {must be signed} by a parent.|Bu form bir ebeveyn tarafından imzalanmalıdır.
? The rooms ___ while we were having lunch.|were being cleaned,were cleaning,have cleaned,are cleaned|Geçmişte süren edilgen: was / were being + V3.
? The report ___ yet.|hasn't been finished,hasn't finished,wasn't being finish,isn't finish|Perfect edilgen: have been + V3.
= The decision will ___ announced tomorrow.|be|will + ? + V3|will be + V3.
= My car is ___ repaired today.|being|şu an sürüyor|is being + V3.
#causative
We {had} the roof {repaired} last summer.|Geçen yaz çatıyı tamir ettirdik.
We are going to {have} the roof {repaired}.|Çatıyı onartacağız.
She {got} her brother {to carry} the boxes.|Kutuları kardeşine taşıttı.
Where do you {get} your suits {cleaned}?|Takımlarını nerede temizletiyorsun?
? He had his car ___ .|stolen,steal,stole,to steal|have + nesne + V3.
? I'll have my assistant ___ you.|call,to call,called,calling|have + kişi + yalın fiil.
= She is having her portrait ___. (paint)|painted|V3|have something done.
= I got him ___ help me with the move.|to|get + kişi + ?|get + kişi + to + fiil.
#future-continuous-perfect
This time tomorrow, I {will be lying} on a beach.|Yarın bu saatte plajda uzanıyor olacağım.
By June, she {will have finished} her course.|Hazirana kadar kursunu bitirmiş olacak.
At noon we {will be driving} to the coast.|Öğlen sahile doğru yolda olacağız.
{Will} you {have left} by the time I arrive?|Ben varana kadar çıkmış olacak mısın?
? By 2030, they ___ the new metro line.|will have completed,will be completing,complete,have completed|Belli bir ana kadar bitecek: will have + V3.
? At ten tonight, I ___ on the plane.|will be sitting,will have sat,sit,am sat|O anda sürüyor olacak: will be + -ing.
= Next week we will ___ been married for twenty years.|have|gelecekte tamamlanma|will have + V3.
= She can't come at noon because she will be ___. (work)|working|sürüyor olacak|will be + -ing.
#mixed-conditionals
If I {had saved} money, I {would be} rich now.|Para biriktirseydim şimdi zengin olurdum.
If she {were} more careful, she {wouldn't have broken} it.|Daha dikkatli biri olsa onu kırmazdı.
We {would be} at home now if we {hadn't missed} the bus.|Otobüsü kaçırmasaydık şimdi evde olurduk.
If he {spoke} Spanish, he {would have got} the job.|İspanyolca bilse işi almış olurdu.
? If I had gone to bed earlier, I ___ so tired now.|wouldn't be,wouldn't have been,won't be,am not|Geçmiş koşul, şimdiki sonuç.
? If she weren't so shy, she ___ to him last night.|would have spoken,would speak,had spoken,will speak|Kalıcı özellik, geçmiş sonuç.
= If we had bought that house, we ___ be living by the sea today.|would|şimdiki sonuç|Sonuç şimdiye ait: would be.
= If I ___ taken your advice, I wouldn't be in trouble now.|had|geçmiş koşul|Koşul geçmişte: had + V3.
#noun-clauses
I have no idea {what he wants}.|Ne istediği hakkında hiçbir fikrim yok.
{That she survived} is a miracle.|Hayatta kalması bir mucize.
The question is {whether we can afford it}.|Sorun, bunu karşılayıp karşılayamayacağımız.
{What surprised me} was his calm reaction.|Beni şaşırtan, sakin tepkisiydi.
? Could you tell me ___?|where the station is,where is the station,where the station,the station is where|Yan cümlede düz sıra: özne + fiil.
? ___ you say will not change my mind.|Whatever,That,Whether,Which|"Ne dersen de": whatever.
= The question is ___ they will accept the offer.|whether|be fiilinden sonra if olmaz|be fiilinden sonra -ıp -madığı için whether kullanılır.
= The fact ___ he apologised means a lot.|that|the fact ...|the fact that + cümle.
#participle-clauses
{Walking} home, I noticed a strange light.|Eve yürürken garip bir ışık fark ettim.
{Built} in 1890, the bridge is still in use.|1890'da yapılan köprü hâlâ kullanılıyor.
{Having lost} his key, he had to wait outside.|Anahtarını kaybettiği için dışarıda beklemek zorunda kaldı.
{Not knowing} what to say, she smiled.|Ne diyeceğini bilemeyince gülümsedi.
? ___ by the news, he sat down in silence.|Shocked,Shocking,Having shock,To shock|Edilgen anlam: V3.
? ___ finished her work, she went for a walk.|Having,Being,Had,Have|Önce biten iş: having + V3.
= ___ from a distance, the rock looks like a face. (see)|Seen|edilgen|Kaya görülür: seen.
= ___ (feel) unwell, he left the meeting early.|Feeling|etken, neden|Neden bildirir: feeling.
#cleft-sentences
{It was} my sister {who} paid the bill.|Hesabı ödeyen kız kardeşimdi.
{What} I need {is} a good night's sleep.|İhtiyacım olan şey iyi bir gece uykusu.
{It is} patience {that} makes a good teacher.|İyi öğretmeni iyi yapan sabırdır.
{All} she wanted {was} an apology.|Tek istediği bir özürdü.
? ___ annoys me is his lack of respect.|What,That,It,Which|What + cümle + is.
? It was my sister ___ found the key.|who,which,what,whom|İnsan için It was ... who / that.
= It ___ the noise that woke me.|was|vurgu kalıbı|It was ... that kalıbı.
= What he did next ___ to call the police.|was|tekil geçmiş|What-cümlesi tekil sayılır.
#reporting-passive
{It is believed that} the painting is a copy.|Tablonun kopya olduğuna inanılıyor.
He {is said to be} the richest man in town.|Kasabanın en zengin adamı olduğu söylenir.
The thieves {are thought to have escaped} by boat.|Hırsızların tekneyle kaçtığı düşünülüyor.
{It has been suggested that} prices will rise.|Fiyatların artacağı öne sürüldü.
? She is reported ___ the country last week.|to have left,to leave,leaving,that she left|Geçmişteki olay: to have + V3.
? It ___ that the talks have failed.|is reported,reports,is reporting,reported is|It is + V3 + that.
= The king is known to ___ loved gardens. (geçmiş)|have|to ? V3|Geçmiş: to have + V3.
= ___ is expected that thousands will attend.|It|boş özne|Boş özne: It.
#subjunctive
The doctor insisted that he {stay} in bed.|Doktor yatakta kalmasında ısrar etti.
It is essential that everyone {be} on time.|Herkesin zamanında gelmesi şarttır.
I suggest that she {apply} for the job.|İşe başvurmasını öneriyorum.
They demanded that the rule {not be} changed.|Kuralın değiştirilmemesini talep ettiler.
? The committee recommended that he ___ the prize.|receive,receives,received to,is receiving|Yalın fiil, -s yok.
? It is vital that she ___ informed at once.|be,is,was,will be|Subjunctive'de be yalın kalır.
= I propose that the meeting ___ postponed. (be)|be|yalın|propose that + yalın fiil.
= She asked that he ___ mention her name. (olumsuz)|not|do kullanılmaz|Olumsuz: not + yalın fiil.
#inversion
{Never have I seen} such courage.|Böyle bir cesareti hiç görmedim.
{Not only did he} forget, but he also lied.|Yalnızca unutmakla kalmadı, yalan da söyledi.
{Rarely does she} raise her voice.|Sesini nadiren yükseltir.
{No sooner had we} sat down than the bell rang.|Daha oturur oturmaz zil çaldı.
? At no time ___ in danger.|were we,we were,we are,are we were|Olumsuz ifade başa gelince özne ile fiil yer değiştirir.
? Little ___ that his life was about to change.|did he know,he knew,he did know,knew he did|Little + did + özne.
= Only then ___ I understand what she meant.|did|geçmiş, devrik|Only then + did + özne.
= Seldom ___ we had such a warm winter.|have|perfect, devrik|Seldom + have + özne.
#inverted-conditionals
{Had I known} the risks, I would have refused.|Riskleri bilseydim reddederdim.
{Should you need} any help, please call this number.|Yardıma ihtiyacınız olursa lütfen bu numarayı arayın.
{Were she} to resign, the project would collapse.|İstifa edecek olsa proje çökerdi.
{Had it not been for} your help, we would have failed.|Yardımın olmasaydı başarısız olurduk.
? ___ they arrived earlier, they would have met her.|Had,If,Were,Should|If düşer, had başa gelir.
? ___ you change your mind, let us know.|Should,Had,Were,Would|If you should → Should you.
= ___ I in your position, I would do the same.|Were|if I were|If I were → Were I.
= Had he ___ been so proud, he would have asked for help. (olumsuz)|not|kısaltma yapılmaz|Devrikte "Hadn't he" denmez: Had he not.
#ellipsis-substitution
She can speak Russian, and {so can} her brother.|Rusça konuşabiliyor, kardeşi de öyle.
"Are we late?" "I'm {afraid so}."|"Geç mi kaldık?" "Korkarım öyle."
I wanted to help, but I wasn't able {to}.|Yardım etmek istedim ama edemedim.
He said he would call, but he {didn't}.|Arayacağını söyledi ama aramadı.
? I haven't seen it, and ___ has she.|neither,so,either,too|Olumsuzda "de öyle": neither.
? "Is she coming?" "I think ___."|so,it,that is,yes so|think so: cümlenin yerini tutar.
= If you don't want to go, you don't have ___.|to|fiil düşer|Fiil atılır, to kalır.
= These shoes are old. I need new ___.|ones|çoğul yerine geçer|Çoğul ismin yerine ones.
#hedging-fronting
{It would appear that} the data are incomplete.|Görünüşe göre veriler eksik.
{Strange as it may seem}, he enjoys paperwork.|Garip görünse de evrak işinden hoşlanır.
The results {tend to} suggest a different cause.|Sonuçlar farklı bir nedene işaret etme eğiliminde.
{On the hill stood} a ruined castle.|Tepede yıkık bir kale duruyordu.
? This is ___ the most difficult question of all.|arguably,argue,arguable to,argued|Yumuşatma: arguably (tartışılsa da).
? Tired ___ she was, she finished the race.|as,so,that,than|Sıfat + as + özne + be: her ne kadar.
= The delay is ___ to be due to the weather. (muhtemelen)|likely|l ile başlar|is likely to: kesin konuşmaktan kaçınır.
= There ___ to be some misunderstanding. (seem)|seems|tekil|There seems to be: yumuşak ifade.
#prepositions-movement
The cat jumped {onto} the table.|Kedi masanın üstüne atladı.
We walked {across} the bridge.|Köprüyü yürüyerek geçtik.
She came {out of} the shop.|Dükkândan çıktı.
They ran {along} the beach.|Sahil boyunca koştular.
? He put the letter ___ his bag.|into,along,across,past|İçine doğru hareket: into.
? The train goes ___ a long tunnel.|through,onto,over to,between|İçinden geçip çıkma: through.
= The children ran ___ the street to the park.|across|karşıdan karşıya|Bir yandan öbür yana: across.
= Go ___ the stairs to the first floor. (yukarı)|up|down'ın zıttı|Yukarı doğru hareket: up.
#be-able-to
I {will be able to} drive next year.|Gelecek yıl araba sürebileceğim.
She {wasn't able to} open the jar.|Kavanozu açamadı.
{Are} you {able to} hear me?|Beni duyabiliyor musunuz?
We {have never been able to} find it.|Onu hiç bulamadık.
? I hope I will ___ help you.|be able to,can,able to,could|will'den sonra can gelmez: will be able to.
? They ___ able to finish on time yesterday.|were,are,did,have|Geçmiş ve çoğul özne: were able to.
= He ___ able to walk yet. (olumsuz, şu an)|isn't / is not / 's not|he + be, olumsuz|be fiili olumsuz yapılır: isn't able to.
= Will you be able ___ come on Sunday?|to|able'dan sonra|able her zaman to + fiil alır.
#reflexive-pronouns
Be careful, or you will cut {yourself}.|Dikkat et, yoksa kendini kesersin.
The children made the cake {themselves}.|Keki çocuklar kendileri yaptı.
He looked at {himself} in the mirror.|Aynada kendine baktı.
We painted the room {ourselves}.|Odayı kendimiz boyadık.
? She taught ___ to play the piano.|herself,her,hers,she|Özne ile nesne aynı kişi: herself.
? I live by ___.|myself,me,my,mine|by myself = tek başıma.
= The cat is washing ___.|itself|it → ?|it için itself kullanılır.
= Boys, please help ___ to some juice.|yourselves|birden çok kişi|Çoğul you için yourselves.
#so-such
It was {so} hot {that} we stayed inside.|Hava o kadar sıcaktı ki içeride kaldık.
It was {such a} good film {that} I watched it twice.|O kadar iyi bir filmdi ki iki kez izledim.
They are {such} kind people.|O kadar kibar insanlar ki.
She speaks {so} quickly.|O kadar hızlı konuşuyor ki.
? He is ___ tall that he cannot use that door.|so,such,such a,too|Yalnız sıfatın önünde so kullanılır.
? We had ___ lovely day.|such a,so,such,so a|a + sıfat + isim: such a.
= There were ___ many people that we could not sit.|so|many'nin önünde|so many / so much denir.
= It was ___ cold weather that the lake froze.|such|sıfat + sayılmayan isim|İsim varsa such; weather sayılmaz, a almaz.
#both-either-neither
{Both} my brothers {are} doctors.|İki erkek kardeşim de doktor.
You can have {either} tea {or} coffee.|Ya çay ya kahve alabilirsin.
{Neither} answer {is} right.|İki cevap da doğru değil.
{Both} Ali {and} Ece speak French.|Hem Ali hem Ece Fransızca konuşur.
? ___ of the two shops was open.|Neither,Both,Either,None|Olumsuz anlam ve iki şey: neither.
? We can go on ___ Saturday or Sunday.|either,both,neither,each|either ... or: ya ... ya da.
= He speaks ___ English and German.|both|ve ile birlikte|both ... and: hem ... hem de.
= I like neither the colour ___ the shape.|nor|neither ... ?|neither ... nor: ne ... ne de.
#had-better-would-rather
You {had better} take a coat.|Bir mont alsan iyi olur.
I {would rather} stay at home tonight.|Bu akşam evde kalmayı tercih ederim.
We {had better not} be late.|Geç kalmasak iyi olur.
She {would rather} walk {than} take the bus.|Otobüse binmektense yürümeyi tercih eder.
? You had better ___ a doctor.|see,to see,seeing,saw|had better + yalın fiil.
? I would rather ___ about it.|not talk,don't talk,not to talk,no talk|would rather not + yalın fiil.
= He would rather read ___ watch television.|than|-mektense|would rather ... than ...
= You'd ___ hurry, the bus is coming.|better|-sen iyi olur|You'd better = You had better.
#past-perfect-continuous
She was tired because she {had been working} all day.|Bütün gün çalıştığı için yorgundu.
They {had been waiting} for an hour when the bus came.|Otobüs geldiğinde bir saattir bekliyorlardı.
The ground was wet; it {had been raining}.|Yer ıslaktı, yağmur yağmıştı.
How long {had} you {been living} there?|Orada ne zamandır yaşıyordunuz?
? His eyes were red because he ___.|had been crying,has been crying,is crying,had been cry|Geçmişteki sonucun öncesinde süren iş: had been + -ing.
? We ___ long when the taxi arrived.|hadn't been waiting,haven't been waiting,didn't been waiting,weren't been waiting|Olumsuzu hadn't been + -ing.
= I had ___ studying for two hours when you called.|been|had ... -ing|had been + -ing.
= They had been ___ for hours, so they stopped to rest. (walk)|walking|-ing|had been'den sonra -ing gelir.
#non-defining-relatives
My uncle, {who} lives in Bursa, is a pilot.|Bursa'da yaşayan amcam pilottur.
The museum, {which} opened in 1920, is closed today.|1920'de açılan müze bugün kapalı.
Ms Aydın, {whose} son is my friend, teaches maths.|Oğlu arkadaşım olan Aydın Hanım matematik öğretir.
We stayed in Kars, {where} it was snowing.|Kar yağan Kars'ta kaldık.
? My car, ___ is very old, still works well.|which,that,who,what|Virgüllü ek bilgide that kullanılmaz: which.
? Mert, ___ sister you met, is here.|whose,who,which,that|Sahiplik: whose.
= Our teacher, ___ is from Canada, loves hockey.|who|kişi, ek bilgi|Kişi için who.
= He passed the exam, ___ surprised everybody.|which|bütün cümleyi anlatır|Önceki cümlenin tamamı için which.
`;
