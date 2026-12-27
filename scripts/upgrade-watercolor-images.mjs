import fs from 'node:fs';
import path from 'node:path';
import { buildSearchPlan, scoreImageCandidate } from '../server/wordImageService.mjs';

const DEFAULT_AUDIT_DIR =
  'C:\\Users\\ahmet\\.gemini\\antigravity\\brain\\56616a18-a9e4-437d-9ade-34a81be06ec6\\scratch\\audit';
const DEFAULT_OUT_DIR =
  'C:\\Users\\ahmet\\.gemini\\antigravity\\brain\\56616a18-a9e4-437d-9ade-34a81be06ec6\\scratch\\resolved';
const DEFAULT_MIRROR_DIR = path.join(process.cwd(), '.tmp-image-patches', 'resolved');

const USER_AGENT = 'MurekkepApp/1.3 (https://github.com/SsSalih/kelimekarti)';
const THUMB_SIZE = 500;
const BATCH_SIZE = 50;
const OPENVERSE_COOLDOWN_MS = 3 * 60 * 1000;
const ALL_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'to', 'for', 'with', 'by', 'at', 'from',
  'as', 'or', 'and', 'be', 'is', 'are', 'was', 'were', 'it', 'its', 'that', 'this',
  'you', 'your', 'my', 'his', 'her', 'their', 'our', 'me', 'him', 'us', 'them',
  'i', 'we', 'he', 'she', 'they', 'not', 'no', 'so', 'up', 'out', 'off', 'down',
  'over', 'under', 'into', 'than', 'then', 'when', 'where', 'what', 'who', 'why',
  'how', 'all', 'any', 'some', 'can', 'will', 'do', 'does', 'did', 'have', 'has',
  'had', 'get', 'got', 'go', 'goes', 'went', 'make', 'made', 'take', 'took', 'put',
  'sb', 'sth', 'somebody', 'someone', 'something', 'anything', 'anyone', 'nothing',
  'everything', 'everyone', 'very', 'more', 'most', 'much', 'many', 'also', 'just',
  'only', 'even', 'still', 'always', 'never', 'often', 'sometimes', 'usually',
  'already', 'almost', 'perhaps', 'maybe', 'however', 'although', 'because',
  'therefore', 'instead', 'otherwise', 'meanwhile', 'one', 'two', 'three', 'thing',
  'way', 'really', 'quite', 'rather', 'too', 'enough', 'about', 'like', 'back',
  'before', 'after', 'until', 'till', 'since', 'while', 'during', 'between',
]);

// Hard-reject URL extensions (catches .svg.png, .tif.jpg, .pdf.jpg, .djvu.jpg, .gif.png)
const BAD_URL_EXT_REGEX =
  /\.(svg|tif|tiff|pdf|djvu|gif|ogv|ogg|webm|mp4|mp3|wav|xcf|psd|eps|ai)\b/i;

// Unconditional NSFW / graphic / medical pathology / gore / violence / drug / shock / archive-junk rejection
const HARD_NSFW_GRAPHIC_REGEX =
  /\b(penis|vulva|vagina|scrotum|testicle|nipple|buttock|anus|genital|sexual|intercourse|erotic|porn|pornokrates|bdsm|bondage|fetish|strap[ _-]?on|crossdresser|nude|naked|nudity|nullification|circumcision|flaccid|erect|trucknuts|fuck|shit|bitch|dick|cock|pussy|boob|wet[ _-]?t-?shirt|stocking[ _-]?pull|lingerie|bikini|swearing|profanity|kristallnacht|synagogue|holocaust|nazi|hitler|menahem[ _-]?begin|murder|massacre|genocide|bombing|bombardment|airstrike|execution|corpse|cadaver|dead[ _-]?body|autopsy|dissection|gore|ulcer|abscess|furoncle|furuncle|pustule|lesion|keloid|dermatophagia|earwax|ohrenschmalz|cocaine|heroin|methamphetamine|needle[ _-]?exchange|drug[ _-]?addiction|embolism|amyloidosis|pancreatitis|bronchiectasis|harnverhalt|heart[ _-]?attack|carcinoma|melanoma|sarcoma|histology|biopsy|medical[ _-]?animation|hand2ndburn|suicid|wellcome[ _-]?l\d+|diagnosed[ _-]?as|protest|political[ _-]?rally|elbriot|takedown|jiayou|warp[ _-]?drive|abbr[ _-]?gw|rocketships|epicanthic|hiv[ _-]?infection|biohazard|location[ _-]?map|sociogram|chrome[ _-]?on[ _-]?linux|vector[ _-]?2022|pcb[ _-]?copper|btv1b|cast[ _-]?interview|battle[ _-]?of[ _-]|be[ _-]?stupid)\b/i;

const BAD_FILE_OR_TITLE_REGEX =
  /\b(manuscript|notebook|field[ _-]?notes|diary|journal[ _-]?page|folio|handwrit|newspaper|magazine[ _-]?cover|book[ _-]?cover|title[ _-]?page|sheet[ _-]?music|patent|certificate|diploma|gravestone|tombstone|headstone|coat[ _-]?of[ _-]?arms|heraldry|blazon|seal[ _-]?of|flag[ _-]?of|map[ _-]?of|locator[ _-]?map|blank[ _-]?map|world[ _-]?map|distribution[ _-]?map|range[ _-]?map|choropleth|signature|autograph|logo|icon|pictogram|emoticon|emoji|twemoji|openmoji|noto[ _-]?emoji|crystal[ _-]?clear|nuvola|tango[ _-]?|diagram|flowchart|venn|chart|graph|histogram|scatter[ _-]?plot|bar[ _-]?plot|pie[ _-]?chart|formula|equation|chemical[ _-]?structure|skeletal[ _-]?formula|molecular[ _-]?structure|3d[ _-]?vdw|chromosome|ideogram|simple[ _-]?reflex|busy[ _-]?beaver|concept\.png|screenshot|screen[ _-]?shot|interface|toolbar|stamp|postage|coin|banknote|plaque|poster|memorial|obituary|census|receipt|invoice|postcard|timetable|schedule|barcode|qr[ _-]?code|wiki[ _-]?logo|commons[ _-]?logo|stub[ _-]?icon|edit[ _-]?icon|flag[ _-]?icon|page\s*\d+|psm[ _-]?v\d+|eb1911|meyers|nordisk[ _-]?familjebok|brockhaus|diderot|encyclopedie|popular[ _-]?science[ _-]?monthly|punch[ _-]?cartoon|caricature|comic[ _-]?strip|bhl|archive\.org|commons[ _-]?scan|black[ _-]?and[ _-]?white|grayscale|greyscale|monochrome|silhouette|woodcut|engraving|etching|mezzotint|line[ _-]?drawing|pen[ _-]?and[ _-]?ink|indian[ _-]?ink|india[ _-]?ink|charcoal[ _-]?drawing|graphite[ _-]?drawing|pencil[ _-]?drawing|pencil[ _-]?sketch|silverpoint|floor[ _-]?plan|ground[ _-]?plan|elevation[ _-]?drawing|cross[ _-]?section|anatomical[ _-]?diagram|x-ray|radiograph|mri[ _-]?scan|ultrasound|mugshot|gustave[ _-]?dore|bundesarchiv|fotothek|nara[ _-]|lccn\d+|gray\d+|uss[ _-]|thumbnail\.jpg|quarto|manzanar|\(psf\)|_psf_|tvshow|concert[ _-]?photo|d-day|snuffbox|diptych|19[0-4]\d|18\d\d)\b/i;

const WATERCOLOR_POSITIVE_REGEX =
  /\b(watercolor|watercolour|water-color|water-colour|aquarelle|aquarell|gouache|acquerello|acuarela|suluboya)\b/i;

const COMMONS_REJECT_META_REGEX =
  /\b(monochrome|grisaille|black[ _-]?and[ _-]?white|grayscale|greyscale|engraving|woodcut|etching|coat[ _-]?of[ _-]?arms|heraldry|escutcheon|armorial|flag[ _-]?of|map[ _-]?of|cadastral|topographic[ _-]?map|military[ _-]?map|floor[ _-]?plan|ground[ _-]?plan|architectural[ _-]?plan|cross-section|diagram|chart|graph|caricature|satire|comic|cartoon|book[ _-]?cover|title[ _-]?page|manuscript|handwritten|postcard|postage[ _-]?stamp|banknote|screenshot|heavy[ _-]?metal|rock[ _-]?band|warship|battleship|destroyer|rally|demonstration)\b/i;

const TR_JUNK_DESC_REGEX =
  /\b(anlam ayrımı|doğumlu|siyasetçi|futbolcu|oyuncu|şarkıcı|müzisyen|yazar|şair|ressam|yönetmen|film|albüm|şarkı|dizi|şehir|kent|ilçe|ilçesi|köy|köyü|mahalle|mahallesi|belde|beldesi|belediye|belediyesi|eyalet|bölge|soyadı|şirket|takım|kulüp|kulübü|bürokrat|basketbolcu|voleybolcu|gazeteci|milletvekili|bakan|başbakan|cumhurbaşkanı|roman|romanı|kitap|gazete|dergi|oyun|video oyunu|havalimanı|istasyon|köprü|baraj|üniversite|hastalık|sendrom|kanser|katliam|savaş|saldırı)\b/i;

const EN_BIO_MEDIA_REGEX =
  /\b(politician|prime minister|president|minister|senator|governor|mayor|diplomat|general|admiral|king|queen|prince|princess|emperor|bishop|saint|author|writer|poet|novelist|actor|actress|director|singer|musician|composer|rapper|band|heavy metal|rock group|footballer|soccer|basketball|baseball|cricketer|athlete|swimmer|boxer|cyclist|painter|sculptor|philosopher|economist|journalist|businessman|entrepreneur|municipality|village in|town in|city in|commune in|county in|district in|suburb of|province in|river in|surname|given name|family name|disambiguation|video game|television series|tv series|film series|animated film|short film|documentary film|feature film|studio album|debut album|live album|compilation album|soundtrack album|single by|song by|episode of|comic book|manga|anime|company|corporation|organization|coalition|political party|sports club|airline|record label|newspaper|magazine|warship|battleship|destroyer|frigate|born\s+\d{4}|medical condition|disease|disorder|syndrome|infection|inflammation|massacre|bombing|murder|drug)\b/i;

const ALLOW_SELF_JUNK = new Set([
  'map', 'flag', 'coin', 'stamp', 'book', 'newspaper', 'magazine', 'letter',
  'notebook', 'diary', 'signature', 'poster', 'postcard', 'blueprint', 'diagram',
  'chart', 'graph', 'logo', 'icon', 'certificate', 'diploma', 'patent', 'receipt',
  'invoice', 'schedule', 'timetable', 'envelope', 'painting', 'drawing', 'sketch',
  'museum', 'gallery', 'library', 'paper', 'water', 'paint', 'brush', 'color',
  'colour', 'portrait', 'film', 'album', 'song', 'novel', 'company', 'city',
  'town', 'village', 'river', 'king', 'queen', 'author', 'writer', 'poet',
  'actor', 'painter', 'singer', 'musician', 'politician', 'uniform', 'battle',
]);

// Curated high-relevance concrete visual queries for common words, core SVG words, and flagged homonyms
const VISUAL_CUE_OVERRIDES = {
  // Core SVG & DB-only words
  'undartake': ['Handshake', 'Mountain trail'],
  'undertake': ['Handshake', 'Mountain trail'],
  'harvest': ['Wheat harvest', 'Combine harvester'],
  'blueprint': ['Blueprint', 'Architectural drawing'],
  'labyrinth': ['Hedge maze', 'Labyrinth'],
  'curious': ['Meerkat', 'Red fox'],
  'deadline': ['Alarm clock', 'Desk calendar'],
  'petrichor': ['Rain', 'Raindrop'],
  'melancholy': ['Wanderer above the Sea of Fog', 'Rainy window'],
  'nostalgia': ['Pocket watch', 'Vintage photograph'],
  'resilient': ['Oak tree', 'Pine tree cliff'],
  'ephemeral': ['Soap bubble', 'Cherry blossom'],
  'paradox': ['Penrose stairs', 'Mobius strip'],
  'eloquent': ['Public speaking', 'Amphitheatre'],
  'lucid': ['Mountain lake reflection', 'Crystal clear water'],

  // Flagged homonyms / NSFW / graphic replacements
  'accept': ['Handshake', 'Gift giving'],
  'add': ['Calculator', 'Soroban'],
  'answer': ['Classroom raised hand', 'Letter envelope'],
  'bake': ['Baking bread', 'Artisan bread oven'],
  'compare': ['Weighing scale', 'Balance scale'],
  'damage': ['Broken glass', 'Storm damaged tree'],
  'drive': ['Driving car road', 'Steering wheel road'],
  'wrong': ['Road signpost', 'Crossroads'],
  'friday': ['Outdoor cafe', 'Friday evening market'],
  'as soon as': ['Stopwatch', 'Starting blocks'],
  'boil': ['Kettle', 'Boiling water pot'],
  'crack': ['Mudcrack', 'Cracked ice'],
  'cut down on': ['Pruning shears', 'Garden scissors'],
  'friendly': ['Golden Retriever', 'Smiling friends'],
  'unlock': ['Padlock', 'Skeleton key'],
  'acute': ['Alpine peak', 'Mountain ridge'],
  'assert': ['Podium microphone', 'Lecture hall'],
  'burn bridges': ['Wooden footbridge', 'Covered bridge'],
  'harm': ['Rose thorn', 'Broken branch'],
  'if i were you...': ['Mirror reflection', 'Compass road'],
  'pick up your ears.': ['Red fox ears', 'Fennec fox'],
  'you are nuts!': ['Walnut', 'Hazelnut'],
  'compulsive': ['Clockwork', 'Metronome'],
  'decadent': ['Baroque palace', 'Chocolate cake'],
  'deliberate': ['Chess game', 'Chessboard'],
  'dependence': ['Ivy climbing tree', 'Anchor chain'],
  'inevitably': ['Ocean tide', 'Hourglass sand'],
  'obstructive': ['Fallen tree path', 'Roadblock barrier'],
  'outrageous': ['Ocean storm waves', 'Volcanic lightning'],
  'relentless': ['Crashing waves cliff', 'Waterfall cascade'],
  'restrictive': ['Wrought iron gate', 'Stone wall'],
  'retention': ['Hydroelectric dam', 'Water reservoir'],
  'rule out': ['Magnifying glass', 'Checklist notebook'],
  'submissive': ['Fawn deer', 'Puppy'],
  'take care of': ['Watering can garden', 'Planting sapling'],
  'unstable': ['Rock balancing', 'Suspension bridge'],
  'at all costs': ['Mountaineering', 'Alpine climbing'],
  'despair': ['Stormy sea', 'Foggy pier'],
  'superficially': ['Water surface ripples', 'Pond reflection'],

  // Common A1/A2 concrete/polysemous words
  'paper': ['Paper', 'Stationery'],
  'water': ['Water', 'Mountain stream'],
  'color': ['Color wheel', 'Rainbow'],
  'colour': ['Color wheel', 'Rainbow'],
  'paint': ['Paint', 'Paintbrush'],
  'spring': ['Spring (season)', 'Wildflower'],
  'fall': ['Autumn', 'Autumn leaf color'],
  'autumn': ['Autumn', 'Autumn leaf color'],
  'winter': ['Winter', 'Snow'],
  'summer': ['Summer', 'Sunflower'],
  'light': ['Sunlight', 'Lantern'],
  'dark': ['Night sky', 'Milky Way'],
  'white': ['Lilium candidum', 'White dove'],
  'black': ['Common raven', 'Obsidian'],
  'red': ['Papaver rhoeas', 'Red rose'],
  'blue': ['Blue sky', 'Eastern bluebird'],
  'green': ['Green leaf', 'Forest'],
  'yellow': ['Sunflower', 'Narcissus (plant)'],
  'brown': ['Coffee bean', 'Acorn'],
  'grey': ['Cumulus cloud', 'Pebble'],
  'gray': ['Cumulus cloud', 'Pebble'],
  'orange': ['Orange (fruit)', 'Citrus'],
  'pink': ['Cherry blossom', 'Peony'],
  'purple': ['Lavandula', 'Iris (plant)'],
  'cold': ['Icicle', 'Snowflake'],
  'hot': ['Campfire', 'Desert'],
  'warm': ['Fireplace', 'Sunrise'],
  'wet': ['Raindrop', 'Dew'],
  'dry': ['Sand dune', 'Desert'],
  'fast': ['Cheetah', 'High-speed rail'],
  'slow': ['Garden snail', 'Tortoise'],
  'big': ['African bush elephant', 'Sequoiadendron giganteum'],
  'small': ['Coccinellidae', 'Hummingbird'],
  'tall': ['Giraffe', 'Sequoia sempervirens'],
  'short': ['Bonsai', 'Welsh Corgi'],
  'old': ['Pocket watch', 'Ancient tree'],
  'new': ['Seedling', 'Sprout'],
  'young': ['Fawn', 'Duckling'],
  'happy': ['Sunflower', 'Rainbow'],
  'sad': ['Rain', 'Weeping willow'],
  'angry': ['Lightning', 'Thunderstorm'],
  'tired': ['Hammock', 'Cat sleeping'],
  'hungry': ['Bread', 'Breakfast'],
  'thirsty': ['Drinking water', 'Glass of water'],
  'clean': ['Soap bubble', 'Mountain spring'],
  'dirty': ['Mud', 'Hiking boot'],
  'open': ['Open door', 'Open book'],
  'close': ['Wooden door', 'Padlock'],
  'full': ['Full moon', 'Fruit basket'],
  'empty': ['Empty room', 'Mason jar'],
  'heavy': ['Anvil', 'Boulder'],
  'soft': ['Feather', 'Cotton'],
  'hard': ['Diamond', 'Granite'],
  'sweet': ['Honeycomb', 'Strawberry'],
  'sour': ['Lemon', 'Lime (fruit)'],
  'bitter': ['Coffee bean', 'Cocoa bean'],
  'salty': ['Sea salt', 'Salt evaporation pond'],
  'spicy': ['Chili pepper', 'Spice'],
  'eat': ['Meal', 'Breakfast'],
  'drink': ['Tea', 'Orange juice'],
  'sleep': ['Bed', 'Pillow'],
  'wake': ['Sunrise', 'Alarm clock'],
  'walk': ['Hiking', 'Footpath'],
  'run': ['Running', 'Sprint (running)'],
  'jump': ['High jump', 'Bottlenose dolphin'],
  'swim': ['Swimming', 'Green sea turtle'],
  'fly': ['Bird flight', 'Hot air balloon'],
  'read': ['Reading', 'Book'],
  'write': ['Fountain pen', 'Calligraphy'],
  'listen': ['Headphones', 'Phonograph'],
  'speak': ['Microphone', 'Public speaking'],
  'talk': ['Conversation', 'Coffeehouse'],
  'see': ['Binoculars', 'Human eye'],
  'look': ['Telescope', 'Magnifying glass'],
  'hear': ['Acoustic guitar', 'Seashell'],
  'cook': ['Cooking', 'Frying pan'],
  'buy': ['Farmers market', 'Shopping basket'],
  'sell': ['Market stall', 'Bakery'],
  'pay': ['Wallet', 'Cash register'],
  'give': ['Gift', 'Flower bouquet'],
  'help': ['Lifebuoy', 'Lighthouse'],
  'wait': ['Train station', 'Hourglass'],
  'work': ['Workbench', 'Desk'],
  'play': ['Chess', 'Kite'],
  'learn': ['Classroom', 'Library'],
  'teach': ['Blackboard', 'Classroom'],
  'think': ['Owl', 'Light bulb'],
  'know': ['Encyclopedia', 'Globe'],
  'remember': ['Photo album', 'Myosotis'],
  'love': ['Red rose', 'Mute swan'],
  'hope': ['Sunrise', 'Rainbow'],
  'dream': ['Crescent moon', 'Starry sky'],
  'morning': ['Sunrise', 'Morning mist'],
  'afternoon': ['Park bench', 'Afternoon tea'],
  'evening': ['Sunset', 'Dusk'],
  'night': ['Night sky', 'Full moon'],
  'time': ['Hourglass', 'Clock'],
  'hour': ['Clock face', 'Pocket watch'],
  'bad': ['Thunderstorm', 'Storm cloud'],
  'good': ['Harvest', 'Orchard'],
  'family': ['Family', 'Bird nest'],
  'friend': ['Coffee cup', 'Park bench'],
  'home': ['Cottage', 'Living room'],
  'house': ['House', 'Cottage'],
  'room': ['Living room', 'Bedroom'],
  'city': ['Skyline', 'Cityscape'],
  'town': ['Town square', 'Main street'],
  'village': ['Village', 'Countryside'],
  'country': ['Countryside', 'Landscape'],
  'world': ['Globe', 'Earth'],
  'school': ['Schoolhouse', 'Classroom'],
  'job': ['Briefcase', 'Desk'],
  'money': ['Piggy bank', 'Gold coin'],
  'food': ['Food', 'Bread'],
  'clothes': ['Clothing', 'Wardrobe'],
  'travel': ['Suitcase', 'Passenger train'],
  'holiday': ['Beach', 'Sailboat'],
  'party': ['Birthday cake', 'Paper lantern'],
  'gift': ['Gift', 'Ribbon'],
  'music': ['Violin', 'Grand piano'],
  'game': ['Chess', 'Board game'],
  'sport': ['Cycling', 'Rowing'],
  'weather': ['Rainbow', 'Cumulus cloud'],
  'health': ['Fresh fruit', 'Herbal tea'],

  // Additional A1/A2 audited homonym fixes
  'bite': ['Apple', 'Biting'],
  'bone': ['Human skeleton', 'Dog biscuit'],
  'boring': ['Yawn', 'Waiting room'],
  'bounce': ['Basketball', 'Trampoline'],
  'break': ['Broken glass', 'Shattered pottery'],
  'bring': ['Delivery box', 'Wicker basket'],
  'build': ['Construction', 'Bricklaying'],
  'climb': ['Rock climbing', 'Mountaineering'],
  'come': ['Doorway', 'Garden gate'],
  'copy': ['Photocopier', 'Printer (computing)'],
  'curly': ['Curly hair', 'Corkscrew'],
  'cut': ['Scissors', 'Cutting board'],
  'dead': ['Dead tree', 'Autumn leaf'],
  'do': ['Checklist', 'Task'],
  'draw': ['Colored pencil', 'Sketchbook'],
  'early': ['Sunrise', 'Morning dew'],
  'eye': ['Human eye', 'Iris (anatomy)'],
  'fat': ['Butter', 'Hippopotamus'],
  'feel': ['Touch', 'Hands'],
  'float': ['Rubber duck', 'Water lily'],
  'fold': ['Origami', 'Folded laundry'],
  'future': ['Observatory', 'Skyline'],
  'hair': ['Human hair', 'Hairbrush'],
  'have': ['Gift wrapping', 'Picnic basket'],
  'hit': ['Baseball bat', 'Drum'],
  'knock': ['Door knocker', 'Wooden door'],
  'laugh': ['Laughter', 'Smile'],
  'lead': ['Compass', 'Conducting'],
  'leg': ['Jogging', 'Human leg'],
  'lift': ['Weightlifting', 'Crane (machine)'],
  'light': ['Feather', 'Dandelion'],
  'live': ['Cottage', 'House'],
  'lock': ['Padlock', 'Door lock'],
  'long': ['Suspension bridge', 'Highway'],
  'lose': ['Maze', 'Compass'],
  'mix': ['Whisk', 'Mixing bowl'],
  'mouth': ['Smile', 'Human mouth'],
  'necklace': ['Pearl necklace', 'Jewelry'],
  'noisy': ['Drum kit', 'Traffic jam'],
  'normal': ['Street', 'Desk'],
  'nose': ['Human nose', 'Profile portrait'],
  'outgoing': ['Dinner party', 'Picnic'],
  'pack': ['Suitcase', 'Backpack'],
  'past': ['Antique clock', 'Ancient ruins'],
  'paste': ['Glue stick', 'Adhesive'],
  'pet': ['Golden Retriever', 'Tabby cat'],
  'pick': ['Apple picking', 'Strawberry'],
  'point': ['Signpost', 'Compass'],
  'price': ['Price tag', 'Farmers market'],
  'quiet': ['Mountain lake', 'Snowy forest'],
  'rake': ['Rake (tool)', 'Autumn leaves'],
  'raw': ['Vegetables', 'Salad'],
  'roll': ['Rolling pin', 'Cinnamon roll'],
  'row': ['Rowing', 'Rowboat'],
  'scrub': ['Dishwashing', 'Scrub brush'],
  'search': ['Magnifying glass', 'Binoculars'],
  'set': ['Table setting', 'Clock'],
  'sing': ['Choir', 'Microphone'],
  'single': ['Solitary tree', 'Hiking'],
  'slide': ['Playground slide', 'Ice skating'],
  'smell': ['Perfume', 'Rose'],
  'special': ['Diamond', 'Gift'],
  'start': ['Starting blocks', 'Sunrise'],
  'stomach': ['Breakfast bowl', 'Oatmeal'],
  'stop': ['Stop sign', 'Traffic light'],
  'straight': ['Ruler', 'Highway'],
  't-shirt': ['T-shirt', 'Cotton'],
  'take': ['Camera', 'Hand'],
  'taste': ['Wooden spoon', 'Cooking'],
  'throat': ['Scarf', 'Herbal tea'],
  'ticket': ['Train ticket', 'Cinema'],
  'tie': ['Necktie', 'Shoelaces'],
  'tooth': ['Toothbrush', 'Smile'],
  'affordable': ['Piggy bank', 'Farmers market'],
  'argue': ['Debate', 'Discussion'],
  'august': ['Wheat field', 'Sunflower'],
  'baker': ['Bakery', 'Bread'],
  'best': ['Gold medal', 'Trophy'],
  'boyfriend': ['Holding hands', 'Couple'],
  'brother': ['Sibling', 'Child'],
  'carpenter': ['Carpentry', 'Woodworking'],
  'certain': ['Lighthouse', 'Compass'],
  'cleaner': ['Broom', 'Vacuum cleaner'],
  'comfortable': ['Armchair', 'Couch'],
  'cousin': ['Picnic', 'Family picnic'],
  'dangerous': ['Volcano', 'Lightning'],
  'december': ['Snowman', 'Christmas tree'],
  'deep': ['Grand Canyon', 'Ocean'],
  'difficult': ['Mountaineering', 'Rock climbing'],
  'discount': ['Price tag', 'Shopping'],
  'expensive': ['Diamond ring', 'Jewelry'],
  'february': ['Galanthus', 'Winter'],
  'female': ['Woman', 'Portrait'],
  'flexible': ['Gymnastics', 'Bamboo'],
  'free': ['Seagull', 'Wild horse'],
  'fresh': ['Vegetables', 'Fruit'],
  'girlfriend': ['Couple', 'Flower bouquet'],
  'grandfather': ['Grandparent', 'Rocking chair'],
  'half': ['Orange (fruit)', 'Half moon'],
  'handle': ['Briefcase', 'Desk'],
  'high': ['Mountain peak', 'Skyscraper'],
  'honest': ['Handshake', 'Weighing scale'],
  'import': ['Container ship', 'Cargo port'],
  'important': ['Key (lock)', 'Compass'],
  'intelligent': ['Chess', 'Owl'],
  'interesting': ['Telescope', 'Microscope'],
  'invent': ['Incandescent light bulb', 'Workshop'],
  'january': ['Snow', 'Pine'],
  'keep': ['Treasure chest', 'Mason jar'],
  'large': ['Blue whale', 'Elephant'],
  'last': ['Sunset', 'Finish line'],
  'left': ['Direction sign', 'Compass'],
  'low': ['Valley', 'Low tide'],
  'male': ['Man', 'Suit'],
  'match': ['Jigsaw puzzle', 'Dominoes'],
  'may': ['Cherry blossom', 'Meadow'],
  'member': ['Team', 'Club'],
  'much': ['Harvest', 'Crowd'],
  'nice': ['Garden', 'Meadow'],
  'notice': ['Bulletin board', 'Binoculars'],
  'october': ['Pumpkin', 'Autumn'],
  'president': ['White House', 'Oval Office'],
  'receipt': ['Cash register', 'Shopping'],
  'sack': ['Cardboard box', 'Office desk'],
  'sad - unhappy': ['Rain', 'Weeping willow'],
  'schedule': ['Calendar', 'Planner'],
  'sign': ['Fountain pen', 'Contract'],
  'son': ['Father', 'Boy'],
  'strong': ['Oak', 'Weightlifting'],
  'symptom': ['Thermometer', 'Stethoscope'],
  'uncle': ['Barbecue', 'Garden party'],
  'waiter': ['Waiter', 'Restaurant'],
  'workmates': ['Office', 'Meeting'],
  'erase': ['Eraser', 'Pencil'],
  'book': ['Hotel reception', 'Passport'],
  'count': ['Soroban', 'Counting'],
  'couple': ['Mute swan', 'Couple'],
  'crowded': ['Street market', 'Crowd'],
  'define': ['Dictionary', 'Encyclopedia'],
  'bright': ['Sunlight', 'Light bulb'],
  'clear': ['Mountain lake', 'Blue sky'],
  'busy': ['Beehive', 'Street market'],
  'expect': ['Hourglass', 'Train station'],
  'late': ['Night sky', 'Moon'],
  'niece': ['Girl', 'Child'],

  // Concrete A1/A2 unmatched rescue cues (keeping truly abstract words for watercolor fallback!)
  'trade': ['Barter', 'Spice market'],
  'wave': ['Hand waving', 'Greeting'],
  'alive': ['Monarch butterfly', 'Sprout'],
  'borrow': ['Public library', 'Bookshelf'],
  'bottom': ['Seabed', 'Coral reef'],
  'call': ['Telephone', 'Rotary dial'],
  'cancel': ['Rubber stamp', 'Calendar'],
  'careful': ['Tightrope walking', 'Rock balancing'],
  'carry': ['Porter (carrier)', 'Hiking backpack'],
  'chase': ['Cheetah', 'Greyhound racing'],
  'cheap': ['Flea market', 'Piggy bank'],
  'choose': ['Crossroads', 'Fork in the road'],
  'delete': ['Computer keyboard', 'Shredder'],
  'dig': ['Shovel', 'Gardening'],
  'easy': ['Hammock', 'Calm lake'],
  'end': ['Finish line', 'Sunset'],
  'energic': ['Wind turbine', 'Solar panel'],
  'enter': ['Door', 'Archway'],
  'exit': ['Exit sign', 'Doorway'],
  'find': ['Compass', 'Metal detector'],
  'follow': ['Hiking trail', 'Footprints'],
  'great': ['Grand Canyon', 'Matterhorn'],
  'hide': ['Hide-and-seek', 'Chameleon'],
  'juggle': ['Juggling', 'Juggling ball'],
  'kick': ['Association football', 'Soccer ball'],
  'make': ['Pottery', 'Woodworking'],
  'narrow': ['Alley', 'Slot canyon'],
  'push': ['Wheelbarrow', 'Shopping cart'],
  'ready': ['Starting blocks', 'Sprinter'],
  'rich': ['Gold bar', 'Treasure'],
  'right': ['Traffic sign', 'Compass rose'],
  'say': ['Megaphone', 'Speech'],
  'sew': ['Sewing', 'Sewing machine'],
  'shout': ['Megaphone', 'Bullhorn'],
  'spin': ['Spinning top', 'Pinwheel'],
  'stand': ['Standing', 'Podium'],
  'stay': ['Hotel', 'Cabin'],
  'strange': ['Fungus', 'Mushroom'],
  'thin': ['Sewing needle', 'Thread (yarn)'],
  'ugly': ['Blobfish', 'Warthog'],
  'use': ['Hand tool', 'Toolbox'],
  'useful': ['Swiss Army knife', 'Multitool'],
  'afford': ['Coin', 'Wallet'],
  'beg': ['Golden Retriever puppy', 'Puppy'],
  'better': ['Trophy', 'Medal'],
  'bored': ['Yawn', 'Waiting room'],
  'boss': ['Office chair', 'Executive desk'],
  'different': ['Wildflower', 'Autumn leaves'],
  'few': ['Pebble', 'Acorn'],
  'first': ['Podium', 'Gold medal'],
  'grandchildren': ['Playground', 'Swing (seat)'],
  'handsome': ['Indian peafowl', 'Peacock'],
  'hardworking': ['Western honey bee', 'Ant'],
  'join': ['Chain', 'Jigsaw puzzle'],
  'little': ['Hummingbird', 'Ladybug'],
  'move': ['Moving company', 'Cardboard box'],
  'nephew': ['Boy', 'Skateboarding'],
  'perfect': ['Snowflake', 'Diamond'],
  'quick': ['Peregrine falcon', 'Gazelle'],
  'remind': ['Post-it Note', 'Alarm clock'],
  'reply': ['Envelope', 'Postbox'],
  'save': ['Savings', 'Lifebuoy'],
  'shave': ['Shaving', 'Safety razor'],
  'simple': ['Zen garden', 'Pebble'],
  'solve': ['Rubik\'s Cube', 'Crossword'],
  'spell': ['Scrabble', 'Letterpress'],
  'thick': ['Tree trunk', 'Baobab'],
  'thursday': ['Oak', 'Forest'],
  'train': ['Dog training', 'Gymnasium'],
  'verify': ['Magnifying glass', 'Check mark'],
  'weak': ['Dandelion', 'Spider web'],
};

const NO_LY_STEM = new Set([
  'early', 'curly', 'ugly', 'holy', 'only', 'silly', 'belly', 'jelly', 'rally',
  'daily', 'bully', 'lily', 'ally', 'family', 'supply', 'reply', 'apply', 'rely',
  'imply', 'comply', 'fly', 'ply', 'july', 'italy', 'emily', 'molly', 'dolly',
  'folly', 'jolly', 'gully', 'tally', 'hilly', 'chilly', 'billy', 'willy', 'oily',
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeKey(english) {
  return String(english || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeUrlKey(url) {
  if (!url || typeof url !== 'string') return '';
  const stripped = url.trim().split('?')[0].split('#')[0];
  return stripped.replace(/^https:\/\/thumb\.wikimedia\.org\//i, 'https://upload.wikimedia.org/');
}

function slugify(english) {
  return (
    String(english || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'word'
  );
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function isStrictValidUrl(url, queryWord = '') {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!/^https:\/\//i.test(trimmed)) return false;

  let decoded = trimmed.toLowerCase();
  try {
    decoded = decodeURIComponent(trimmed).toLowerCase();
  } catch {
    // keep raw lower
  }

  // Reject any vector/document/animated/TIFF/SVG-rendered-as-PNG URLs
  if (BAD_URL_EXT_REGEX.test(decoded)) return false;
  if (/\/svg\b|image\/svg|image\/tiff|image\/gif/i.test(decoded)) return false;

  const filePart = decoded.split('?')[0].split('/').pop()?.replace(/[_-]+/g, ' ') || '';
  if (HARD_NSFW_GRAPHIC_REGEX.test(filePart) || HARD_NSFW_GRAPHIC_REGEX.test(decoded)) {
    return false;
  }

  // Reject junk filename tokens unless query explicitly asks for them
  const qLower = String(queryWord || '').toLowerCase();
  const junkMatch = filePart.match(BAD_FILE_OR_TITLE_REGEX);
  if (junkMatch) {
    const matched = junkMatch[1].toLowerCase().replace(/[_-]+/g, ' ').trim();
    const allowSelf =
      ALLOW_SELF_JUNK.has(qLower) &&
      (qLower.includes(matched) || matched.includes(qLower));
    if (!allowSelf) return false;
  }

  return true;
}

function isStrictValidMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (!m) return true;
  if (!m.startsWith('image/')) return false;
  if (/(svg|tiff|gif|pdf|djvu|x-icon|vnd\.microsoft)/i.test(m)) return false;
  return true;
}

function isValidDimensions(width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w > 0 && h > 0) {
    if (w < 220 || h < 145) return false;
    const ratio = w / h;
    if (ratio > 2.65 || ratio < 0.48) return false;
  }
  return true;
}

let openverseCooldownUntil = 0;

async function fetchJson(url, retries = 3, timeoutMs = 10000) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        if (url.includes('api.openverse.org') && res.status === 429) {
          openverseCooldownUntil = Date.now() + OPENVERSE_COOLDOWN_MS;
          return null;
        }
        if (attempt < retries) {
          await sleep(1600 * (attempt + 1));
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (attempt < retries) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      return null;
    }
  }
  return null;
}

function extractTurkishCandidates(turkish) {
  return String(turkish || '')
    .split(/[,;/]/)
    .map((p) =>
      p
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[!?.:"“”'’]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((p) => p.length >= 2 && p.length <= 45)
    .slice(0, 2);
}

function extractStemsAndCues(item, plan) {
  const out = [];
  const push = (t) => {
    const clean = String(t || '').trim();
    if (clean.length < 3) return;
    if (STOP_WORDS.has(clean.toLowerCase())) return;
    if (!out.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      out.push(clean);
    }
  };

  const lowerRaw = normalizeKey(item.english);
  const lowerClean = plan.cleanWord.toLowerCase();

  if (VISUAL_CUE_OVERRIDES[lowerRaw]) {
    for (const cue of VISUAL_CUE_OVERRIDES[lowerRaw]) push(cue);
  } else if (VISUAL_CUE_OVERRIDES[lowerClean]) {
    for (const cue of VISUAL_CUE_OVERRIDES[lowerClean]) push(cue);
  }

  const base = plan.cleanWord
    .replace(/[!?.:"“”'’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = base.split(/\s+/).filter(Boolean);

  if (tokens.length > 1) {
    const content = tokens
      .map((t) => t.replace(/[^a-zA-Z-]/g, ''))
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t.toLowerCase()));
    if (content.length >= 2) push(content.slice(0, 2).join(' '));
    for (const t of [...content].reverse()) push(t);
  } else if (tokens.length === 1) {
    const w = tokens[0].toLowerCase().replace(/[^a-z-]/g, '');
    if (w.endsWith('ing') && w.length > 5) {
      const stem = w.slice(0, -3);
      push(stem);
      push(`${stem}e`);
      if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
        push(stem.slice(0, -1));
      }
    }
    if (w.endsWith('ed') && w.length > 4) {
      const stem = w.slice(0, -2);
      push(stem);
      push(`${stem}e`);
      if (stem.endsWith('i')) push(`${stem.slice(0, -1)}y`);
    }
    if (w.endsWith('ly') && w.length > 5 && !NO_LY_STEM.has(w)) {
      const stem = w.slice(0, -2);
      if (stem.length >= 4) {
        push(stem);
        if (stem.endsWith('i')) push(`${stem.slice(0, -1)}y`);
      }
    }
    if (w.endsWith('ness') && w.length > 6) {
      const stem = w.slice(0, -4);
      push(stem);
      if (stem.endsWith('i')) push(`${stem.slice(0, -1)}y`);
    }
    if (w.endsWith('ment') && w.length > 6) push(w.slice(0, -4));
    if (w.endsWith('ation') && w.length > 7) {
      push(`${w.slice(0, -5)}e`);
      push(`${w.slice(0, -5)}ate`);
    }
    if (w.endsWith('tion') && w.length > 6) {
      push(`${w.slice(0, -4)}t`);
      push(`${w.slice(0, -4)}te`);
    }
    if (w.endsWith('ies') && w.length > 4) push(`${w.slice(0, -3)}y`);
    if (w.endsWith('es') && w.length > 4) push(w.slice(0, -2));
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) push(w.slice(0, -1));
    if (w.endsWith('er') && w.length > 4) push(w.slice(0, -2));
    if (w.endsWith('est') && w.length > 5) push(w.slice(0, -3));
    if (w.endsWith('ful') && w.length > 5) push(w.slice(0, -3));
    if (w.endsWith('less') && w.length > 6) push(w.slice(0, -4));
    if (w.endsWith('ous') && w.length > 5) push(w.slice(0, -3));
    if (w.endsWith('al') && w.length > 4) push(w.slice(0, -2));
    if (w.endsWith('ive') && w.length > 5) push(`${w.slice(0, -3)}e`);
    if (w.endsWith('y') && w.length > 4) push(w.slice(0, -1));
  }

  return out;
}

async function fetchWikiBatch(lang, rawTitles) {
  const results = new Map();
  const unique = [];
  const seen = new Set();
  for (const t of rawTitles) {
    const clean = String(t || '').trim().replace(/\s+/g, ' ');
    if (!clean || clean.length > 120) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }

  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const batch = unique.slice(i, i + BATCH_SIZE);
    const apiUrl =
      `https://${lang}.wikipedia.org/w/api.php?action=query&redirects=1` +
      `&titles=${encodeURIComponent(batch.join('|'))}` +
      `&prop=pageimages|description|pageprops&pithumbsize=${THUMB_SIZE}&piprop=thumbnail` +
      `&ppprop=disambiguation&format=json`;

    const data = await fetchJson(apiUrl, 3, 10000);
    if (data?.query) {
      const normalizedMap = new Map();
      for (const n of data.query.normalized || []) {
        normalizedMap.set(n.to, [...(normalizedMap.get(n.to) || []), n.from]);
      }
      const redirectMap = new Map();
      for (const r of data.query.redirects || []) {
        redirectMap.set(r.to, [...(redirectMap.get(r.to) || []), r.from]);
      }
      const pages = data.query.pages ? Object.values(data.query.pages) : [];
      for (const page of pages) {
        if (!page || page.missing !== undefined || !page.thumbnail?.source) continue;
        const pageTitle = page.title;
        const isDisambig = Boolean(
          page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation'),
        );
        const info = {
          url: page.thumbnail.source,
          title: pageTitle,
          pageDescription: String(page.description || ''),
          isDisambiguation: isDisambig,
          width: Number(page.thumbnail.width) || 0,
          height: Number(page.thumbnail.height) || 0,
          source: 'wikipedia',
        };
        const visited = new Set([pageTitle]);
        const stack = [pageTitle];
        while (stack.length > 0) {
          const cur = stack.pop();
          results.set(cur.toLowerCase(), info);
          for (const prev of redirectMap.get(cur) || []) {
            if (!visited.has(prev)) {
              visited.add(prev);
              stack.push(prev);
            }
          }
          for (const prev of normalizedMap.get(cur) || []) {
            if (!visited.has(prev)) {
              visited.add(prev);
              stack.push(prev);
            }
          }
        }
      }
    }
    if (i + BATCH_SIZE < unique.length) await sleep(120);
  }
  return results;
}

function isUrlBlocked(url, usedUrls, forbiddenUrls) {
  const norm = normalizeUrlKey(url);
  if (!norm) return true;
  if (usedUrls.has(norm)) return true;
  if (forbiddenUrls.has(norm)) return true;
  return false;
}

function isGoodTurkishPage(info, queryTr, usedUrls, forbiddenUrls) {
  if (!info || info.isDisambiguation) return false;
  if (isUrlBlocked(info.url, usedUrls, forbiddenUrls)) return false;
  if (!isStrictValidUrl(info.url, queryTr)) return false;
  if (!isValidDimensions(info.width, info.height)) return false;
  const combined = `${info.title || ''} ${info.pageDescription || ''}`;
  if (HARD_NSFW_GRAPHIC_REGEX.test(combined)) return false;
  const desc = info.pageDescription || '';
  if (desc && TR_JUNK_DESC_REGEX.test(desc)) {
    const qLower = queryTr.toLocaleLowerCase('tr-TR');
    const okSelf = new Set([
      'film', 'kitap', 'roman', 'oyun', 'şarkı', 'gazete', 'dergi', 'şirket',
      'köprü', 'üniversite', 'havalimanı', 'istasyon', 'yazar', 'şair', 'oyuncu',
      'şarkıcı', 'ressam', 'gazeteci',
    ]);
    if (!okSelf.has(qLower)) return false;
  }
  return true;
}

function scoreEnWikiCandidate(hit, plan, usedUrls, forbiddenUrls, minScore = 44) {
  if (!hit || hit.isDisambiguation) return -1;
  if (isUrlBlocked(hit.url, usedUrls, forbiddenUrls)) return -1;
  if (!isStrictValidUrl(hit.url, plan.cleanWord)) return -1;
  if (!isValidDimensions(hit.width, hit.height)) return -1;
  const combined = `${hit.title || ''} ${hit.pageDescription || ''}`;
  if (HARD_NSFW_GRAPHIC_REGEX.test(combined)) return -1;
  if (/^list of /i.test(hit.title || '') || /\b(characters|contest|concert|tv series|film)\b/i.test(hit.title || '')) {
    return -1;
  }
  if (hit.pageDescription && EN_BIO_MEDIA_REGEX.test(hit.pageDescription)) {
    const qLower = plan.cleanWord.toLowerCase();
    if (!ALLOW_SELF_JUNK.has(qLower)) return -1;
  }
  const score = scoreImageCandidate(hit, plan);
  return score >= minScore ? score : -1;
}

async function searchEnWiki(item, plan, usedUrls, forbiddenUrls) {
  const queries = [];
  const pushQ = (q) => {
    const clean = String(q || '').trim();
    if (clean && !queries.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  for (const c of extractStemsAndCues(item, plan).slice(0, 2)) pushQ(c);
  for (const q of plan.queries.slice(0, 2)) pushQ(q);

  for (const q of queries.slice(0, 3)) {
    const apiUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6` +
      `&prop=pageimages|description|pageprops&pithumbsize=${THUMB_SIZE}&piprop=thumbnail` +
      `&ppprop=disambiguation&format=json`;
    const data = await fetchJson(apiUrl, 2, 9000);
    const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
    const qPlan = buildSearchPlan({
      word: q,
      turkish: item.turkish,
      wordType: item.wordType,
      tags: item.tags,
      motif: item.visualMotif,
    });

    let best = null;
    for (const page of pages) {
      if (!page?.thumbnail?.source) continue;
      const cand = {
        url: page.thumbnail.source,
        title: String(page.title || ''),
        pageDescription: String(page.description || ''),
        isDisambiguation: Boolean(
          page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation'),
        ),
        source: 'wikipedia',
        width: Number(page.thumbnail.width) || 0,
        height: Number(page.thumbnail.height) || 0,
      };
      const score = scoreEnWikiCandidate(cand, qPlan, usedUrls, forbiddenUrls, 46);
      if (score > 0 && (!best || score > best.score)) {
        const isWc = WATERCOLOR_POSITIVE_REGEX.test(`${cand.title} ${cand.url}`);
        best = {
          url: cand.url,
          title: cand.title,
          score,
          style: isWc ? 'watercolor' : 'photo',
          source: 'en-wikipedia-search',
        };
      }
    }
    if (best) return best;
  }
  return null;
}

async function searchCommons(item, plan, usedUrls, forbiddenUrls) {
  const cues = extractStemsAndCues(item, plan);
  const queries = [];
  if (cues[0]) queries.push(cues[0]);
  if (plan.queries[0] && !queries.some((x) => x.toLowerCase() === plan.queries[0].toLowerCase())) {
    queries.push(plan.queries[0]);
  }

  for (const q of queries.slice(0, 2)) {
    const apiUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&gsrnamespace=6&gsrlimit=12` +
      `&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=${THUMB_SIZE}&format=json`;
    const data = await fetchJson(apiUrl, 2, 9000);
    const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
    const qPlan = buildSearchPlan({
      word: q,
      turkish: item.turkish,
      wordType: item.wordType,
      tags: item.tags,
      motif: item.visualMotif,
    });

    let best = null;
    for (const page of pages) {
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      if (!info) continue;
      const thumbUrl = info.thumburl || info.url;
      if (isUrlBlocked(thumbUrl, usedUrls, forbiddenUrls)) continue;
      if (!isStrictValidUrl(thumbUrl, qPlan.cleanWord)) continue;
      if (!isStrictValidUrl(info.url || '', qPlan.cleanWord)) continue;
      if (!isStrictValidMime(info.mime)) continue;

      const meta = info.extmetadata || {};
      const desc = stripHtml(meta.ImageDescription?.value || '').slice(0, 320);
      const cats = stripHtml(meta.Categories?.value || '');
      const combinedMeta = `${page.title || ''} ${desc} ${cats}`.toLowerCase();

      if (HARD_NSFW_GRAPHIC_REGEX.test(combinedMeta)) continue;

      const rejectMatch = combinedMeta.match(COMMONS_REJECT_META_REGEX);
      if (rejectMatch) {
        const matched = rejectMatch[1].toLowerCase();
        const qLower = qPlan.cleanWord.toLowerCase();
        if (!(ALLOW_SELF_JUNK.has(qLower) && (qLower.includes(matched) || matched.includes(qLower)))) {
          continue;
        }
      }

      if (
        /\bportrait of\b/i.test(combinedMeta) &&
        !/\b(portrait|person|man|woman|girl|boy|child|king|queen|doctor|nurse|teacher|soldier|chef|farmer|artist|painter|musician|actor|writer|poet|face|head|smile|hair|hat|dress|coat)\b/i.test(
          `${qPlan.cleanWord} ${qPlan.contextHint}`,
        )
      ) {
        continue;
      }

      const cand = {
        url: thumbUrl,
        title: String(page.title || ''),
        pageDescription: desc,
        source: 'wikimedia',
        mime: String(info.mime || ''),
        width: Number(info.thumbwidth || info.width) || 0,
        height: Number(info.thumbheight || info.height) || 0,
      };
      if (!isValidDimensions(cand.width, cand.height)) continue;

      let score = scoreImageCandidate(cand, qPlan);
      if (score < 42) continue;

      const isWc = WATERCOLOR_POSITIVE_REGEX.test(combinedMeta);
      if (isWc) score += 6;

      if (!best || score > best.score) {
        best = {
          url: thumbUrl,
          title: cand.title,
          score,
          style: isWc ? 'watercolor' : 'photo',
          source: isWc ? 'wikimedia-watercolor' : 'wikimedia-photo',
        };
      }
    }
    if (best) return best;
  }
  return null;
}

async function searchOpenverse(item, plan, usedUrls, forbiddenUrls) {
  if (Date.now() < openverseCooldownUntil) return null;
  const q = plan.queries[0];
  if (!q) return null;

  const apiUrl =
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}` +
    `&page_size=10&mature=false&aspect_ratio=wide,square&category=photograph,illustration&extension=jpg,png,webp`;

  const data = await fetchJson(apiUrl, 1, 6500);
  const results = Array.isArray(data?.results) ? data.results : [];
  let best = null;

  const terms = plan.cleanWord
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9'-]/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  if (terms.length === 0) return null;

  for (const r of results) {
    const url = r?.url || r?.thumbnail;
    if (!url || isUrlBlocked(url, usedUrls, forbiddenUrls)) continue;
    if (!isStrictValidUrl(url, plan.cleanWord)) continue;
    // Strictly restrict Openverse to curated museum/Wikimedia hosts (skip unmoderated Flickr user spam)
    if (!/^https:\/\/(upload\.wikimedia\.org|images\.metmuseum\.org)/i.test(url)) {
      continue;
    }

    const title = String(r.title || '');
    const tagsStr = Array.isArray(r.tags) ? r.tags.map((t) => t?.name || '').join(' ') : '';
    const combined = `${title} ${tagsStr}`.toLowerCase();
    if (HARD_NSFW_GRAPHIC_REGEX.test(combined) || COMMONS_REJECT_META_REGEX.test(combined)) continue;

    const hits = terms.filter((t) =>
      new RegExp(`\\b${escapeRegExp(t)}s?\\b`, 'i').test(title.toLowerCase()),
    ).length;
    if (hits === 0) continue;

    const w = Number(r.width) || 0;
    const h = Number(r.height) || 0;
    if (!isValidDimensions(w, h)) continue;

    const isWc = WATERCOLOR_POSITIVE_REGEX.test(combined);
    let score = 48 + hits * 14 + (isWc ? 6 : 0);
    if (w > 0 && h > 0 && w / h >= 1.15 && w / h <= 2.0) score += 10;

    if (score >= 58 && (!best || score > best.score)) {
      best = {
        url,
        title,
        score,
        style: isWc ? 'watercolor' : 'photo',
        source: isWc ? 'openverse-watercolor' : 'openverse-photo',
      };
    }
  }
  return best;
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, items.length)) },
    async () => {
      while (idx < items.length) {
        const current = items[idx++];
        await worker(current, idx);
      }
    },
  );
  await Promise.all(workers);
}

async function verifyUrlHttp(url) {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(7000),
    });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.toLowerCase().startsWith('image/')) {
      return { ok: true, status: res.status, ct };
    }
    if (res.status === 405 || res.status === 403) {
      const resGet = await fetch(url, {
        method: 'GET',
        headers: { 'User-Agent': USER_AGENT, Range: 'bytes=0-1023' },
        signal: AbortSignal.timeout(7000),
      });
      const ctGet = resGet.headers.get('content-type') || '';
      return {
        ok: resGet.ok && ctGet.toLowerCase().startsWith('image/'),
        status: resGet.status,
        ct: ctGet,
      };
    }
    return { ok: false, status: res.status, ct };
  } catch (err) {
    return { ok: false, status: 0, ct: String(err?.message || 'error') };
  }
}

function loadAuditManifest(auditDir, level) {
  const filePath = path.join(auditDir, `audit-${level}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Audit manifest not found: ${filePath}`);
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw.entries)) return raw.entries;
  if (Array.isArray(raw.items)) return raw.items;
  if (Array.isArray(raw.words)) return raw.words;
  if (Array.isArray(raw.cards)) return raw.cards;
  throw new Error(`Unrecognized manifest structure in ${filePath}`);
}

function seedGlobalSetsFromAllAudits(auditDir, outDir, excludeLevels) {
  const usedUrls = new Set();
  const forbiddenUrls = new Set();

  // Seed from all 6 audit manifests so we never duplicate an existing unique photo OR re-pick a flagged bad/generic URL
  for (const lvl of ALL_LEVELS) {
    const filePath = path.join(auditDir, `audit-${lvl}.json`);
    if (!fs.existsSync(filePath)) continue;
    try {
      const items = loadAuditManifest(auditDir, lvl);
      for (const item of items) {
        const url = item.currentImageUrl || item.imageUrl || '';
        const norm = normalizeUrlKey(url);
        if (!norm || !norm.startsWith('https://')) continue;
        if (item.category === 'unique_photo_non_watercolor') {
          usedUrls.add(norm);
        } else if (item.category === 'bad_external' || item.category === 'generic_pool_duplicate') {
          forbiddenUrls.add(norm);
        }
      }
    } catch {
      // ignore
    }
  }

  // Also load already-resolved URLs from other levels
  if (fs.existsSync(outDir)) {
    for (const name of fs.readdirSync(outDir)) {
      const m = name.match(/^resolved-([A-Z0-9]+)\.json$/);
      if (!m) continue;
      if (excludeLevels.includes(m[1])) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(outDir, name), 'utf8'));
        const entries = Array.isArray(parsed) ? parsed : parsed.entries || [];
        for (const e of entries) {
          if (e?.imageUrl) usedUrls.add(normalizeUrlKey(e.imageUrl));
        }
      } catch {
        // ignore
      }
    }
  }

  return { usedUrls, forbiddenUrls };
}

async function processLevel(level, opts, globalUsedUrls, forbiddenUrls) {
  const startMs = Date.now();
  const auditItems = loadAuditManifest(opts.auditDir, level);
  console.log(`\n========== LEVEL ${level} (${auditItems.length} audited cards) ==========`);

  const stats = {
    auditedTotal: auditItems.length,
    keptCuratedJpg: 0,
    keptUniquePhoto: 0,
    reclassifiedBadFromUnique: 0,
    resolvedWatercolor: 0,
    resolvedCleanPhoto: 0,
    unmatchedCount: 0,
    spotCheckPassed: 0,
    spotCheckTotal: 0,
  };

  const mustReplace = [];

  for (const rawItem of auditItems) {
    const item = {
      english: rawItem.english,
      turkish: rawItem.turkish || '',
      level: rawItem.level || level,
      wordType: rawItem.wordType || '',
      tags: Array.isArray(rawItem.tags) ? rawItem.tags : [],
      visualMotif: rawItem.visualMotif || '',
      currentImageUrl: rawItem.currentImageUrl || rawItem.imageUrl || '',
      category: rawItem.category || '',
      sourceFile: rawItem.sourceFile || '',
    };

    if (item.category === 'curated_jpg') {
      stats.keptCuratedJpg += 1;
      continue;
    }

    if (item.category === 'unique_photo_non_watercolor') {
      if (!isStrictValidUrl(item.currentImageUrl, item.english)) {
        item.category = 'bad_external';
        stats.reclassifiedBadFromUnique += 1;
        forbiddenUrls.add(normalizeUrlKey(item.currentImageUrl));
        mustReplace.push(item);
      } else {
        globalUsedUrls.add(normalizeUrlKey(item.currentImageUrl));
        stats.keptUniquePhoto += 1;
      }
      continue;
    }

    mustReplace.push(item);
  }

  console.log(
    `  curated_jpg=${stats.keptCuratedJpg}, keptUniquePhoto=${stats.keptUniquePhoto}, mustReplace=${mustReplace.length} (reclassified=${stats.reclassifiedBadFromUnique})`,
  );

  for (const item of mustReplace) {
    item._plan = buildSearchPlan({
      word: item.english,
      turkish: item.turkish,
      wordType: item.wordType,
      tags: item.tags,
      motif: item.visualMotif,
    });
    item._resolved = null;
  }

  const claimHit = (item, hit) => {
    const norm = normalizeUrlKey(hit.url);
    if (!norm || globalUsedUrls.has(norm) || forbiddenUrls.has(norm)) return false;
    globalUsedUrls.add(norm);
    item._resolved = hit;
    return true;
  };

  // --- STAGE 1: EN Wikipedia exact title + curated visual cue + stem batch ---
  const enBatchTitles = [];
  for (const item of mustReplace) {
    item._enTitles = [];
    const lowerRaw = normalizeKey(item.english);
    const lowerClean = item._plan.cleanWord.toLowerCase();
    const overrides = VISUAL_CUE_OVERRIDES[lowerRaw] || VISUAL_CUE_OVERRIDES[lowerClean];
    if (overrides) {
      for (const c of overrides) item._enTitles.push(titleCase(c));
    }
    if (item._plan.cleanWord) item._enTitles.push(titleCase(item._plan.cleanWord));
    for (const s of extractStemsAndCues(item, item._plan).slice(0, 3)) {
      if (!item._enTitles.some((x) => x.toLowerCase() === s.toLowerCase())) {
        item._enTitles.push(titleCase(s));
      }
    }
    for (const t of item._enTitles) enBatchTitles.push(t);
  }

  const enBatchMap = await fetchWikiBatch('en', enBatchTitles);
  let s1Hits = 0;
  for (const item of mustReplace) {
    if (item._resolved) continue;
    for (const t of item._enTitles) {
      const hit = enBatchMap.get(t.toLowerCase());
      if (!hit) continue;
      const tPlan = buildSearchPlan({
        word: t,
        turkish: item.turkish,
        wordType: item.wordType,
        tags: item.tags,
        motif: item.visualMotif,
      });
      const score = scoreEnWikiCandidate(hit, tPlan, globalUsedUrls, forbiddenUrls, 44);
      if (score > 0) {
        const isWc = WATERCOLOR_POSITIVE_REGEX.test(`${hit.title} ${hit.url}`);
        if (
          claimHit(item, {
            url: hit.url,
            title: hit.title,
            score,
            style: isWc ? 'watercolor' : 'photo',
            source: 'en-wikipedia-batch',
          })
        ) {
          s1Hits += 1;
          break;
        }
      }
    }
  }
  console.log(`  Stage 1 (EN Wiki batch): +${s1Hits}`);

  // --- STAGE 2: TR Wikipedia exact title batch ---
  const remAfter1 = mustReplace.filter((i) => !i._resolved);
  const trTitles = [];
  for (const item of remAfter1) {
    item._trCands = extractTurkishCandidates(item.turkish);
    for (const c of item._trCands) trTitles.push(titleCase(c));
  }
  const trBatchMap = await fetchWikiBatch('tr', trTitles);
  let s2Hits = 0;
  for (const item of remAfter1) {
    if (item._resolved) continue;
    for (const cand of item._trCands) {
      const hit = trBatchMap.get(cand.toLowerCase());
      if (hit && isGoodTurkishPage(hit, cand, globalUsedUrls, forbiddenUrls)) {
        if (
          claimHit(item, {
            url: hit.url,
            title: hit.title,
            score: 52,
            style: 'photo',
            source: 'tr-wikipedia-batch',
          })
        ) {
          s2Hits += 1;
          break;
        }
      }
    }
  }
  console.log(`  Stage 2 (TR Wiki batch): +${s2Hits}`);

  // --- STAGE 3: EN Wikipedia Search + Wikimedia Commons + Openverse ---
  const remAfter2 = mustReplace.filter((i) => !i._resolved);
  let s3Done = 0;
  let s3Hits = 0;
  console.log(`  Stage 3 (EN Wiki search + Commons + Openverse) for ${remAfter2.length} remaining cards...`);
  await runPool(remAfter2, opts.concurrency, async (item) => {
    let hit = await searchEnWiki(item, item._plan, globalUsedUrls, forbiddenUrls);
    if (!hit) {
      hit = await searchCommons(item, item._plan, globalUsedUrls, forbiddenUrls);
    }
    if (!hit) {
      hit = await searchOpenverse(item, item._plan, globalUsedUrls, forbiddenUrls);
    }
    if (hit && claimHit(item, hit)) {
      s3Hits += 1;
    }
    s3Done += 1;
    if (s3Done % 50 === 0 || s3Done === remAfter2.length) {
      console.log(`    Stage 3 progress: ${s3Done}/${remAfter2.length} (+${s3Hits})`);
    }
  });

  // Collect resolved & unmatched
  const resolvedEntries = [];
  const unmatchedEntries = [];

  for (const item of mustReplace) {
    if (item._resolved) {
      if (item._resolved.style === 'watercolor') stats.resolvedWatercolor += 1;
      else stats.resolvedCleanPhoto += 1;

      resolvedEntries.push({
        english: item.english,
        turkish: item.turkish,
        level: item.level,
        sourceFile: item.sourceFile,
        previousCategory: item.category,
        previousImageUrl: item.currentImageUrl,
        imageUrl: item._resolved.url,
        style: item._resolved.style,
        source: item._resolved.source,
        title: item._resolved.title,
        score: item._resolved.score,
      });
    } else {
      unmatchedEntries.push({
        english: item.english,
        turkish: item.turkish,
        level: item.level,
        wordType: item.wordType,
        tags: item.tags,
        visualMotif: item.visualMotif,
        sourceFile: item.sourceFile,
        previousCategory: item.category,
        previousImageUrl: item.currentImageUrl,
        reason: 'no_suitable_internet_image',
        suggestedSlug: slugify(item.english),
      });
    }
  }

  // Spot-check HTTP 200 + image/* MIME on a sample of newly resolved URLs
  const sampleCount = Math.min(opts.spotCheck, resolvedEntries.length);
  const spotChecks = [];
  if (sampleCount > 0) {
    const step = Math.max(1, Math.floor(resolvedEntries.length / sampleCount));
    const sampled = [];
    for (let i = 0; i < resolvedEntries.length && sampled.length < sampleCount; i += step) {
      sampled.push(resolvedEntries[i]);
    }
    console.log(`  [Spot-check] Verifying ${sampled.length} newly resolved URLs (HTTP 200 + image/*)...`);
    for (const entry of sampled) {
      const check = await verifyUrlHttp(entry.imageUrl);
      spotChecks.push({ english: entry.english, url: entry.imageUrl, ...check });
      if (check.ok) stats.spotCheckPassed += 1;
      else console.log(`    WARN failed spot-check: ${entry.english} -> ${check.status} (${check.ct}) ${entry.imageUrl}`);
    }
    stats.spotCheckTotal = sampled.length;
  }

  stats.unmatchedCount = unmatchedEntries.length;

  fs.mkdirSync(opts.outDir, { recursive: true });
  const resolvedPath = path.join(opts.outDir, `resolved-${level}.json`);
  const unmatchedPath = path.join(opts.outDir, `unmatched-${level}.json`);

  const resolvedJson = JSON.stringify(
    {
      level,
      generatedAt: new Date().toISOString(),
      stats,
      spotChecks,
      entries: resolvedEntries,
    },
    null,
    2,
  );

  const unmatchedJson = JSON.stringify(
    {
      level,
      generatedAt: new Date().toISOString(),
      count: unmatchedEntries.length,
      entries: unmatchedEntries,
    },
    null,
    2,
  );

  fs.writeFileSync(resolvedPath, resolvedJson);
  fs.writeFileSync(unmatchedPath, unmatchedJson);

  if (opts.mirrorDir) {
    fs.mkdirSync(opts.mirrorDir, { recursive: true });
    fs.writeFileSync(path.join(opts.mirrorDir, `resolved-${level}.json`), resolvedJson);
    fs.writeFileSync(path.join(opts.mirrorDir, `unmatched-${level}.json`), unmatchedJson);
  }

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
  console.log(
    `  DONE ${level} in ${elapsedSec}s: resolved=${resolvedEntries.length} (watercolor=${stats.resolvedWatercolor}, photo=${stats.resolvedCleanPhoto}), unmatched=${unmatchedEntries.length}, spotCheck=${stats.spotCheckPassed}/${stats.spotCheckTotal}`,
  );
  console.log(`    -> ${resolvedPath}`);
  console.log(`    -> ${unmatchedPath}`);

  return { level, stats, resolvedPath, unmatchedPath };
}

// Curated concrete visual anchors for B1-C2 unmatched non-SVG words (Stage-1 EN Wikipedia batch)
const B1_C2_RESCUE_CUES = {
  // B1 concrete / evocative anchors
  'ambitious': ['Mount Everest', 'Rocket launch'],
  'attack': ['Fencing', 'Lion'],
  'behave': ['Etiquette', 'Tea ceremony'],
  'bring up': ['Parenting', 'Stork'],
  'confess': ['Confessional', 'Diary'],
  'generous': ['Cornucopia', 'Fruit basket'],
  'manage': ['Orchestra', 'Conducting'],
  'neutral': ['Balance scale', 'Switzerland'],
  'protect': ['Umbrella', 'Helmet'],
  'provide': ['Harvest', 'Bakery'],
  'receive': ['Postbox', 'Parcel'],
  'recommend': ['Bookshop', 'Bistro'],
  'reduce': ['Hourglass', 'Bonsai'],
  'release': ['Sky lantern', 'Dove'],
  'remove': ['Eraser', 'Broom'],
  'run up': ['Staircase', 'Escalator'],
  'squeeze': ['Lemon', 'Orange juice'],
  'strict': ['Metronome', 'Ruler'],
  'succeed': ['Summit', 'Laurel wreath'],
  'take over': ['Chessboard', 'Helm'],
  'thorough': ['Watchmaker', 'Magnifying glass'],
  'turn into': ['Monarch butterfly', 'Origami'],
  'turn off': ['Light switch', 'Candle snuffer'],
  'turn up': ['Gramophone', 'Loudspeaker'],
  'valuable': ['Emerald', 'Sapphire'],
  'anxious': ['Storm cloud', 'Tightrope walking'],
  'appreciate': ['Art museum', 'Sunflower'],
  'breathe': ['Yoga', 'Morning mist'],
  'command': ['Lighthouse', 'Baton (conducting)'],
  'complain': ['Thunderstorm', 'Raincloud'],
  'confuse': ['Hedge maze', 'Spiral staircase'],
  'consider': ['The Thinker', 'Chess'],
  'consult': ['Library', 'Encyclopedia'],
  'decline': ['Sunset', 'Autumn'],
  'decorate': ['Floral design', 'Interior design'],
  'deliver': ['Courier', 'Mail'],
  'depend': ['Suspension bridge', 'Ivy'],
  'describe': ['Fountain pen', 'Calligraphy'],
  'develop': ['Seedling', 'Sprout'],
  'drop': ['Water drop', 'Dew'],
  'evaluate': ['Jeweler', 'Gemstone'],
  'examine': ['Microscope', 'Stethoscope'],
  'find out': ['Telescope', 'Compass'],
  'get up': ['Sunrise', 'Alarm clock'],
  'grateful': ['Bouquet', 'Harvest'],
  'imagine': ['Hot air balloon', 'Starry sky'],
  'impress': ['Fireworks', 'Northern lights'],
  'introduce': ['Handshake', 'Tea party'],
  'look into': ['Binoculars', 'Observatory'],
  'look up': ['Dictionary', 'Night sky'],
  'memorise': ['Notebook', 'Violin'],
  'postpone': ['Calendar', 'Pocket watch'],
  'promise': ['Wedding ring', 'Ribbon'],
  'prove': ['Abacus', 'Geometry'],
  'relax': ['Hammock', 'Hot spring'],
  'retire': ['Rocking chair', 'Fishing pier'],
  'settle down': ['Cottage', 'Fireplace'],
  'share': ['Picnic', 'Bread'],
  'suggest': ['Signpost', 'Lightbulb'],
  'think over': ['Owl', 'Reading'],
  'wait for': ['Train station', 'Park bench'],
  'budget': ['Piggy bank', 'Abacus'],
  'concentrate': ['Archery', 'Pottery wheel'],
  'connect': ['Stone arch bridge', 'Chain'],
  'contract': ['Wax seal', 'Quill'],
  'effective': ['Windmill', 'Watermill'],
  'familiar': ['Hearth', 'Teapot'],
  'feedback': ['Echo', 'Acoustic guitar'],
  'figure out': ['Jigsaw puzzle', 'Rubik\'s Cube'],
  'impact': ['Meteorite', 'Ripple'],
  'improve': ['Grafting', 'Carpentry'],
  'increase': ['Bamboo', 'Wheat field'],
  'load': ['Cargo ship', 'Freight train'],
  'logical': ['Astrolabe', 'Sundial'],
  'opportunity': ['Open door', 'Sailboat'],
  'order': ['Menu', 'Cafe'],
  'priority': ['Beacon', 'Lighthouse'],
  'produce': ['Orchard', 'Pottery'],
  'put on': ['Overcoat', 'Scarf'],
  'rely on': ['Anchor', 'Stone pillar'],
  'replace': ['Spare tire', 'Clockwork'],
  'set out': ['Hiking trail', 'Backpack'],
  'set up': ['Tent', 'Campsite'],
  'strategy': ['Go (game)', 'Chess piece'],
  'tear': ['Origami paper', 'Parchment'],
  'unlock': ['Skeleton key', 'Brass key'],
  'admire': ['Aurora', 'Peacock'],
  'advantage': ['High ground', 'Hilltop'],
  'announce': ['Bell tower', 'Trumpet'],
  'arrive': ['Harbor', 'Railway platform'],
  'challenge': ['Rock climbing', 'Alpine climbing'],
  'clear out': ['Broom', 'Attic'],
  'context': ['Bookshelf', 'Tapestry'],
  'efficient': ['Solar panel', 'Wind turbine'],
  'encourage': ['Applause', 'Torch'],
  'mature': ['Oak', 'Olive tree'],
  'original': ['Oil painting', 'Sculpture'],
  'practical': ['Swiss Army knife', 'Toolbox'],
  'raise': ['Hot air balloon', 'Flagpole'],
  'realize': ['Incandescent light bulb', 'Dawn'],
  'show off': ['Indian peafowl', 'Fountain'],
  'temporary': ['Sandcastle', 'Snowman'],
  'try on': ['Mirror', 'Tailor'],

  // B2 concrete / evocative anchors
  'annual': ['Tree ring', 'Four seasons'],
  'asset': ['Gold bar', 'Vineyard'],
  'bottoms up': ['Champagne', 'Wine glass'],
  'by heart': ['Sheet music', 'Grand piano'],
  'composed': ['Zen garden', 'Calm lake'],
  'confine': ['Birdcage', 'Wrought iron'],
  'costs an arm and a leg': ['Diamond', 'Chandelier'],
  'cover': ['Quilt', 'Snowfall'],
  'cruise': ['Cruise ship', 'Yacht'],
  'defy': ['Sea cliff', 'Pine tree'],
  'duration': ['Sundial', 'Sandglass'],
  'educate': ['Classroom', 'Chalkboard'],
  'flow': ['Waterfall', 'Mountain stream'],
  'fury': ['Volcano', 'Lightning'],
  'growth': ['Bamboo shoot', 'Fern'],
  'hostile': ['Cactus', 'Porcupine'],
  'hug': ['Hugging', 'Koala'],
  'hurry up': ['High-speed rail', 'Cheetah'],
  'i am broke!': ['Empty pocket', 'Coin purse'],
  'lonesome': ['Solitary tree', 'Desert'],
  'mark': ['Bookmark', 'Chalk'],
  'opposite': ['Day and night', 'Magnet'],
  'profit': ['Honeycomb', 'Orchard'],
  'safeguard': ['Vault', 'Castle'],
  'scream': ['The Scream', 'Geyser'],
  'shop': ['Farmers market', 'Bazaar'],
  'spread': ['Butter', 'Wildflower'],
  'subtle': ['Pastel', 'Mist'],
  'vacancy': ['Empty chair', 'Deserted beach'],
  'worldwide': ['Earth', 'Globe'],
  'bolt from the blue': ['Lightning', 'Blue sky'],
  'calm down': ['Chamomile tea', 'Lotus'],
  'cheer up': ['Rainbow', 'Daisy'],
  'chew': ['Apple', 'Almond'],
  'cite': ['Book', 'Footnote'],
  'cohesion': ['Mosaic', 'Honeycomb'],
  'compete': ['Rowing', 'Sailing'],
  'consume': ['Campfire', 'Dining table'],
  'contain': ['Amphora', 'Mason jar'],
  'convert': ['Water wheel', 'Windmill'],
  'cure': ['Herbal tea', 'Mortar and pestle'],
  'detect': ['Radar', 'Magnifying glass'],
  'disappear': ['Fog', 'Dusk'],
  'distinct': ['Prism', 'Flamingo'],
  'diverse': ['Coral reef', 'Spice market'],
  'don\'t cry over spilt milk': ['Milk', 'Pitcher (container)'],
  'donate': ['Flower bouquet', 'Basket'],
  'effort': ['Mountaineering', 'Rowboat'],
  'emit': ['Firefly', 'Lantern'],
  'enact': ['Theatre', 'Stage'],
  'enclose': ['Courtyard', 'Stone wall'],
  'exceed': ['Mountain peak', 'Cloud'],
  'explore': ['Sailing ship', 'Compass rose'],
  'fanciful': ['Carousel', 'Hot air balloon'],
  'fundamental': ['Foundation', 'Cornerstone'],
  'graft': ['Grafting', 'Orchard'],
  'hesitate': ['Crossroads', 'Fork in the road'],
  'hunt': ['Red fox', 'Peregrine falcon'],
  'in the middle of nowhere': ['Steppe', 'Tundra'],
  'inform': ['Newspaper', 'Lighthouse'],
  'innocent': ['Lamb', 'Fawn'],
  'meticulous': ['Mechanical watch', 'Calligraphy'],
  'negotiate': ['Round table', 'Handshake'],
  'observe': ['Telescope', 'Birdwatching'],
  'persuade': ['Amphitheatre', 'Oratory'],
  'prescribe': ['Apothecary', 'Herbs'],
  'recreate': ['Fresco', 'Mosaic'],
  'restore': ['Art conservation', 'Cathedral'],
  'retain': ['Dam', 'Reservoir'],
  'rush': ['Rapids', 'Waterfall'],
  'seize': ['Bald eagle', 'Osprey'],
  'separate': ['Sieve', 'Canyon'],
  'spill the beans': ['Coffee bean', 'Cocoa bean'],
  'survive': ['Bristlecone pine', 'Camel'],
  'pursue': ['Greyhound', 'Trail'],
  'abundant': ['Wheat harvest', 'Pomegranate'],
  'adjacent': ['Terraced house', 'Row house'],
  'adopt': ['Puppy', 'Kitten'],
  'durable': ['Granite', 'Redwood'],
  'export': ['Container ship', 'Cargo port'],
  'faithful': ['Golden Retriever', 'Stork'],
  'fetch': ['Border Collie', 'Water well'],
  'fragile': ['Porcelain', 'Soap bubble'],
  'gap': ['Gorge', 'Canyon'],
  'he\'s sitting on the fence': ['Wooden fence', 'Picket fence'],
  'it is always darkest before the dawn': ['Dawn', 'Sunrise'],
  'it is raining cats and dogs': ['Heavy rain', 'Monsoon'],
  'it\'s raining cats and dogs': ['Rainstorm', 'Umbrella'],
  'lick': ['Ice cream cone', 'Cat'],
  'overcome': ['Mountain pass', 'Bridge'],
  'relief': ['Oasis', 'Spring (hydrology)'],
  'repair': ['Watchmaker', 'Cobbler'],
  'saving for a rainy day': ['Acorn', 'Squirrel'],
  'slippery': ['Ice', 'Glacier'],
  'stable': ['Pyramid', 'Arch'],
  'strengthen': ['Blacksmith', 'Anvil'],
  'swallow': ['Tea cup', 'Pelican'],
  'time is money': ['Gold pocket watch', 'Clock tower'],
  'time\'s up!': ['Hourglass', 'Alarm clock'],
  'uphold': ['Caryatid', 'Colonnade'],
  'varied': ['Tulip field', 'Autumn foliage'],
  'a perfect storm': ['Supercell', 'Ocean storm'],
  'balance': ['Balance beam', 'Cairn'],
  'call it a day': ['Sunset', 'Dusk'],
  'dazzling': ['Aurora borealis', 'Crystal'],
  'destroy': ['Volcanic eruption', 'Avalanche'],
  'discover': ['Astrolabe', 'Sextant'],
  'divide': ['Citrus', 'River delta'],
  'don\'t put all your eggs in one basket': ['Wicker basket', 'Chicken egg'],
  'drag': ['Tugboat', 'Sled'],
  'embark': ['Pier', 'Sailboat'],
  'evolve': ['Nautilus', 'Chrysalis'],
  'expand': ['Hot air balloon', 'Sunflower'],
  'have your head in the clouds': ['Cumulus cloud', 'Cloudscape'],
  'manufacture': ['Loom', 'Pottery'],
  'merge': ['Confluence', 'Braided river'],
  'refund': ['Coin', 'Wallet'],
  'steady': ['Lighthouse', 'Sequoia'],
  'you can\'t judge a book by its cover': ['Old book', 'Bookbinding'],
  'analytical': ['Prism', 'Magnifying glass'],

  // C1 concrete / evocative anchors
  'accelerate': ['Formula One car', 'Speedometer'],
  'benefit': ['Honey bee', 'Pollination'],
  'circumvent': ['Roundabout', 'Viaduct'],
  'compatible': ['Gear', 'Jigsaw puzzle'],
  'completion': ['Keystone (architecture)', 'Finish line'],
  'conduct': ['Symphony orchestra', 'Conductor'],
  'confinement': ['Cloister', 'Courtyard'],
  'consistent': ['Pendulum', 'Metronome'],
  'conversion': ['Windmill', 'Kiln'],
  'decrease': ['Ebb tide', 'Autumn leaf'],
  'dependence': ['Mistletoe', 'Liana'],
  'die out': ['Ammonite', 'Fossil'],
  'discovery': ['Galileo Galilei', 'Observatory'],
  'distraction': ['Butterfly', 'Fireworks'],
  'efficiency': ['Beehive', 'Water turbine'],
  'encounter': ['Crossroads', 'Footbridge'],
  'fight off': ['Porcupine', 'Stag'],
  'immutable': ['Basalt', 'Diamond'],
  'impervious': ['Lotus effect', 'Slate roof'],
  'impression': ['Footprint', 'Fossil'],
  'instability': ['House of cards', 'Dominoes'],
  'paradigm': ['Armillary sphere', 'Orrery'],
  'perception': ['Prism', 'Kaleidoscope'],
  'permanent': ['Parthenon', 'Stonehenge'],
  'prediction': ['Weather vane', 'Barometer'],
  'prevent': ['Levee', 'Breakwater (structure)'],
  'reconcile': ['Olive branch', 'Bridge'],
  'reflective': ['Still lake', 'Mirror'],
  'restored': ['Stained glass', 'Frescos'],
  'restriction': ['Iron gate', 'Hedgerow'],
  'retirement': ['Bench', 'Garden'],
  'stagnant': ['Duckweed', 'Pond'],
  'substance': ['Quartz', 'Amber'],
  'survivor': ['Ginkgo biloba', 'Baobab'],
  'synthesize': ['Apothecary', 'Alchemist'],
  'take care of': ['Watering can', 'Greenhouse'],
  'take up': ['Easel', 'Pottery'],
  'uniformity': ['Lavender field', 'Vineyard rows'],
  'break through': ['Icebreaker', 'Sunbeam'],
  'compensate': ['Counterweight', 'Scale'],
  'consolidate': ['Stone masonry', 'Dry stone'],
  'disseminate': ['Dandelion', 'Printing press'],
  'elucidate': ['Lantern', 'Candlestick'],
  'emulate': ['Apprentice', 'Studio'],
  'encompass': ['Horizon', 'Archipelago'],
  'epitomize': ['Taj Mahal', 'Rose'],
  'exchange': ['Spice market', 'Barter'],
  'extrapolate': ['Sextant', 'Star chart'],
  'galvanize': ['Lightning rod', 'Spark'],
  'harbinger': ['Swallow', 'Crocus'],
  'juxtapose': ['Chiaroscuro', 'Chessboard'],
  'magnify': ['Magnifying glass', 'Dewdrop'],
  'maintain': ['Gardener', 'Botanical garden'],
  'open up': ['Blooming flower', 'Archway'],
  'precarious': ['Balancing rock', 'Rope bridge'],
  'precaution': ['Lighthouse', 'Lifebuoy'],
  'put out': ['Candle', 'Campfire'],
  'restrain': ['Bridle', 'Mooring bollard'],
  'scrutinize': ['Loupe', 'Watchmaker'],
  'tenacious': ['Mountain goat', 'Lichen'],
  'turn back': ['Hairpin turn', 'Compass'],
  'bolster': ['Flying buttress', 'Arch'],
  'build up': ['Coral reef', 'Sand dune'],
  'close down': ['Shutter', 'Wooden door'],
  'combination': ['Stained glass', 'Tapestry'],
  'compromise': ['Bridge', 'Handshake'],
  'creativity': ['Palette', 'Oil paint'],
  'cut off': ['Peninsula', 'Drawbridge'],
  'destruction': ['Ruins', 'Driftwood'],
  'draw up': ['Drafting table', 'Compass (drawing tool)'],
  'establish': ['Cornerstone', 'Acropolis'],
  'existence': ['Galaxy', 'Tree of life'],
  'interval': ['Colonnade', 'Metronome'],
  'mitigate': ['Seawall', 'Terrace (earthworks)'],
  'protective': ['Tortoise shell', 'Acorn'],
  'put off': ['Calendar', 'Sundial'],
  'put up': ['Scaffolding', 'Timber framing'],
  'recover': ['Sprout', 'Spring'],
  'regulation': ['Clockwork', 'Lock (water navigation)'],
  'reservation': ['Nature reserve', 'National park'],
  'resistance': ['Oak tree', 'Sea stack'],
  'restrictive': ['Wrought iron gate', 'Maze'],
  'salient': ['Promontory', 'Lighthouse'],
  'step down': ['Stone steps', 'Staircase'],
  'turn on': ['Street lamp', 'Lantern'],
  'alleviate': ['Chamomile', 'Lavender'],
  'apology': ['White rose', 'Olive branch'],
  'conclusion': ['Colophon', 'Sunset'],
  'corroborate': ['Compass', 'Seismograph'],
  'counter': ['Chess', 'Fencing'],
  'essential': ['Water', 'Sunlight'],
  'excessive': ['Waterfall', 'Snowdrift'],
  'expressive': ['Violin', 'Calligraphy'],
  'fill out': ['Fountain pen', 'Inkwell'],
  'perpetuate': ['Evergreen', 'Perpetual motion'],
  'rapidly': ['Peregrine falcon', 'Waterfall'],
  'reinforce': ['Steel truss', 'Arch bridge'],
  'repercussion': ['Water ripples', 'Domino effect'],
  'sparsely': ['Desert oasis', 'Alpine tundra'],
  'wipe out': ['Wave', 'Tide'],
  'disease': ['Autumn leaf', 'Wilted flower'],

  // C2 concrete / evocative anchors
  'capricious': ['Weather vane', 'Wind'],
  'cogent': ['Archimedes', 'Parthenon'],
  'concentration': ['Origami', 'Calligraphy'],
  'conductivity': ['Copper', 'Lightning'],
  'conundrum': ['Labyrinth', 'Rubiks cube'],
  'discrepancy': ['Scale', 'Prism'],
  'distribution': ['River delta', 'Tree canopy'],
  'efface': ['Tide', 'Sand dune'],
  'esoteric': ['Astrolabe', 'Alchemist'],
  'evanescent': ['Morning dew', 'Rainbow'],
  'fastidious': ['Watchmaking', 'Bonsai'],
  'i̇llusion': ['Mirage', 'Fata Morgana'],
  'illusion': ['Mirage', 'Kaleidoscope'],
  'nebulous': ['Orion Nebula', 'Fog'],
  'obfuscate': ['Mist', 'Cloud forest'],
  'proclivity': ['Compass needle', 'Sunflower'],
  'productivity': ['Honeycomb', 'Wheat field'],
  'recovery': ['Wildflower', 'Rainbow'],
  'reliable': ['Grandfather clock', 'Lighthouse'],
  'retired': ['Fishing boat', 'Porch'],
  'sagacious': ['Great horned owl', 'Barn owl'],
  'scatter': ['Taraxacum', 'Autumn leaves'],
  'solvable': ['Jigsaw puzzle', 'Crossword'],
  'vulnerable': ['Butterfly wing', 'Glass'],
  'assuage': ['Still water', 'Herbal tea'],
  'circumspect': ['Meerkat', 'Owl'],
  'coherent': ['Symphony', 'Mosaic'],
  'deceptive': ['Chameleon', 'Mirage'],
  'disrupt': ['Lightning', 'Stone in water'],
  'ebullient': ['Fountain', 'Fireworks'],
  'edify': ['Library', 'Cathedral'],
  'elaborate': ['Alhambra', 'Filigree'],
  'enervate': ['Desert heat', 'Drought'],
  'erudite': ['Trinity College Library', 'Bodleian Library'],
  'extol': ['Laurel wreath', 'Triumphal arch'],
  'illegible': ['Old manuscript', 'Parchment'],
  'indulge': ['Pastry', 'Chocolate'],
  'laconic': ['Haiku', 'Stone inscription'],
  'mellifluous': ['Harp', 'Cello'],
  'mollify': ['Calm sea', 'Sunset'],
  'naughty': ['Raccoon', 'Kitten'],
  'quotation': ['Typewriter', 'Book'],
  'refute': ['Scales of justice', 'Chess'],
  'reliance': ['Rope', 'Bridge'],
  'substantial': ['Redwood', 'Mountain'],
  'suspend': ['Suspension bridge', 'Chandelier'],
  'together': ['Flock of birds', 'Orchard'],
  'undartake': ['Mountain trail', 'Compass'],
  'undermine': ['Sea cave', 'Coastal erosion'],
  'untamed': ['Mustang', 'Wilderness'],
  'vacillate': ['Pendulum', 'Weather vane'],
  'withhold': ['Dam', 'Treasure chest'],
  'ambiguous': ['Foggy forest', 'Twilight'],
  'augur': ['Sunrise', 'Swallow'],
  'conservation': ['National park', 'Botanical garden'],
  'demonstration': ['Craftsman', 'Pottery wheel'],
  'determination': ['Salmon', 'Mountaineering'],
  'pellucid': ['Crystal', 'Glacial lake'],
  'placate': ['Olive branch', 'Tea ceremony'],
  'prominent': ['Matterhorn', 'Lighthouse'],
  'sanguine': ['Sunrise', 'Sunflower'],
  'sustain': ['Aqueduct', 'Root'],
  'taciturn': ['Monastery', 'Snowy forest'],
  'ameliorate': ['Spring rain', 'Garden'],
  'attain': ['Mountain summit', 'Observatory'],
  'coalesce': ['River confluence', 'Water droplet'],
  'comprehensive': ['Library', 'Encyclopedia'],
  'consecutive': ['Dominoes', 'Stepping stones'],
  'irresistible': ['Waterfall', 'Northern lights'],
  'on the verge of': ['Cliff', 'Waterfall'],
  'pithy': ['Gemstone', 'Acorn'],
  'precipitate': ['Cumulonimbus', 'Avalanche'],
  'quixotic': ['Windmill', 'Hot air balloon'],
  'zephyr': ['Sailboat', 'Wind chime'],
};

const RESCUE_EXTRA_REJECT_REGEX =
  /\b(nude|naked|nudity|bath|bather|odalisque|venus|susanna|reclining|figure[ _-]?study|anatomy|anatomical|war|battle|soldier|rifle|gun|tank|artillery|bomber|fighter[ _-]?jet|warship|battleship|submarine|missile|dead|corpse|skull|skeleton|funeral|cemetery|grave|tomb|crucifix|martyr|execution|massacre|shooting|protest|riot|police|demonstration|rally|portrait[ _-]?of|self[ _-]?portrait|caricature|cartoon|comic|map|atlas|diagram|chart|graph|plot|logo|icon|emblem|seal|flag|coat[ _-]?of[ _-]?arms|sign|billboard|poster|advertisement|book[ _-]?cover|title[ _-]?page|frontispiece|manuscript|sheet[ _-]?music|shorthand|newspaper|magazine|stamp|coin|banknote|monochrome|black[ _-]?and[ _-]?white|grayscale|greyscale|engraving|etching|woodcut|lithograph|pencil|charcoal|ink[ _-]?drawing|screenshot|interface|diagram|medical|surgery|hospital|disease|tumor|ulcer|lesion|teeth|dentistry|politician|president|prime[ _-]?minister|election|trump|biden|obama|putin|hitler|stalin|mao|nazi)\b/i;

// Curated museum watercolors & Wikimedia Commons Quality Image categories grouped by visualMotif
const MOTIF_COMMONS_CATEGORIES = {
  path: [
    'Quality images of roads',
    'Quality images of bridges',
    'Quality images of trails',
    'Watercolor paintings of bridges',
    'Quality images of railways',
    'Quality images of stairs',
  ],
  travel: [
    'Quality images of lighthouses',
    'Quality images of boats',
    'Quality images of ships',
    'Watercolor paintings of ships',
    'Watercolor paintings of Venice',
    'Quality images of harbours',
  ],
  nature: [
    'Quality images of landscapes',
    'Quality images of mountains',
    'Quality images of waterfalls',
    'Quality images of lakes',
    'Quality images of sunsets',
    'Quality images of forests',
    'Landscape watercolors',
    'Quality images of clouds',
  ],
  growth: [
    'Quality images of trees',
    'Quality images of flowers',
    'Botanical watercolors',
    'Watercolor paintings of flowers',
    'Quality images of gardens',
    'Watercolor paintings of trees',
  ],
  book: [
    'Watercolor paintings by John Singer Sargent',
    'Watercolor paintings by J. M. W. Turner',
    'Watercolor paintings by Winslow Homer',
    'Watercolor paintings by Paul Cézanne',
    'Watercolor paintings by Paul Signac',
    'Quality images of libraries',
    'Quality images of architecture',
    'Quality images of museums',
    'Architectural watercolors',
    'Watercolor paintings of Italy',
  ],
  mind: [
    'Quality images of stained glass',
    'Quality images of clocks',
    'Quality images of observatories',
    'Watercolor paintings by August Macke',
    'Watercolor paintings by Wassily Kandinsky',
    'Quality images of domes',
  ],
  speech: [
    'Quality images of cafés',
    'Quality images of town squares',
    'Quality images of theatres',
    'Quality images of fountains',
    'Watercolor paintings of Paris',
    'Watercolor paintings of London',
    'Quality images of markets',
  ],
  motion: [
    'Quality images of birds',
    'Quality images of rivers',
    'Quality images of beaches',
    'Marine watercolors',
    'Watercolor paintings of birds',
    'Quality images of waves',
    'Quality images of valleys',
  ],
  gem: [
    'Watercolor paintings by Thomas Moran',
    'Watercolor paintings by Carl Larsson',
    'Watercolor paintings by Claude Monet',
    'Watercolor paintings by Vincent van Gogh',
    'Watercolor paintings of gardens',
    'Quality images of minerals',
    'Quality images of sunsets',
  ],
  conflict: [
    'Quality images of castles',
    'Quality images of canyons',
    'Quality images of cliffs',
    'Quality images of volcanoes',
    'Quality images of lighthouses',
  ],
  contrast: [
    'Quality images of reflections',
    'Quality images of shadows',
    'Quality images of snow',
    'Quality images of glaciers',
    'Quality images of islands',
  ],
  work: [
    'Quality images of interiors',
    'Quality images of windmills',
    'Quality images of watermills',
    'Quality images of pottery',
    'Quality images of architecture',
  ],
  science: [
    'Quality images of astronomical objects',
    'Quality images of crystals',
    'Quality images of glaciers',
    'Quality images of canyons',
    'Quality images of waterfalls',
  ],
  tech: [
    'Quality images of bridges',
    'Quality images of windmills',
    'Quality images of ships',
    'Quality images of railways',
    'Quality images of lighthouses',
  ],
  home: [
    'Quality images of doors',
    'Quality images of windows',
    'Quality images of houses',
    'Watercolor paintings of houses',
    'Watercolor paintings of interiors',
  ],
  time: [
    'Quality images of clocks',
    'Quality images of sundials',
    'Quality images of sunsets',
    'Quality images of ruins',
    'Quality images of towers',
  ],
  people: [
    'Quality images of parks',
    'Quality images of streets',
    'Quality images of squares',
    'Quality images of fountains',
    'Quality images of gardens',
  ],
  emotion: [
    'Watercolor paintings of Switzerland',
    'Quality images of sunsets',
    'Quality images of clouds',
    'Quality images of lakes',
    'Quality images of beaches',
  ],
  art: [
    'Watercolor paintings by Albrecht Dürer',
    'Watercolor paintings by Edward Hopper',
    'Watercolor paintings by John Singer Sargent',
    'Quality images of stained glass',
  ],
  body: [
    'Quality images of parks',
    'Quality images of flowers',
    'Quality images of lakes',
    'Quality images of forests',
  ],
  clothing: [
    'Quality images of textiles',
    'Quality images of markets',
    'Quality images of interiors',
    'Watercolor paintings by Carl Larsson',
  ],
  animal: [
    'Quality images of birds',
    'Quality images of mammals',
    'Quality images of butterflies',
    'Watercolor paintings of birds',
  ],
};

function isCleanRescueCandidate(url, title, desc, cats, width, height, usedUrls, forbiddenUrls) {
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (isUrlBlocked(url, usedUrls, forbiddenUrls)) return false;
  if (!isStrictValidUrl(url, '')) return false;

  let dec = url.toLowerCase();
  try {
    dec = decodeURIComponent(url).toLowerCase();
  } catch {
    // keep raw
  }
  // Strictly prefer JPEG photos/paintings (eliminates PNG charts/diagrams/icons/logos)
  if (!/\.(jpe?g)\b/i.test(dec.split('?')[0])) return false;

  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w > 0 && h > 0) {
    if (w < 300 || h < 190) return false;
    const ratio = w / h;
    if (ratio < 0.78 || ratio > 2.25) return false;
  }

  const combined = `${title || ''} ${desc || ''} ${cats || ''} ${dec.split('/').pop() || ''}`;
  if (HARD_NSFW_GRAPHIC_REGEX.test(combined)) return false;
  if (COMMONS_REJECT_META_REGEX.test(combined)) return false;
  if (RESCUE_EXTRA_REJECT_REGEX.test(combined)) return false;
  return true;
}

async function fetchCommonsCategoryImages(categoryName, maxItems, usedUrls, forbiddenUrls) {
  const collected = [];
  let gcmcontinue = '';
  let pagesFetched = 0;

  while (collected.length < maxItems && pagesFetched < 4) {
    pagesFetched += 1;
    const apiUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers` +
      `&gcmtitle=${encodeURIComponent(`Category:${categoryName}`)}` +
      `&gcmtype=file&gcmlimit=50&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=${THUMB_SIZE}&format=json` +
      (gcmcontinue ? `&gcmcontinue=${encodeURIComponent(gcmcontinue)}` : '');

    const data = await fetchJson(apiUrl, 2, 10000);
    const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
    const isWcCat = WATERCOLOR_POSITIVE_REGEX.test(categoryName);

    for (const page of pages) {
      if (collected.length >= maxItems) break;
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      if (!info) continue;
      if (!isStrictValidMime(info.mime)) continue;
      if (!/^image\/jpe?g$/i.test(String(info.mime || ''))) continue;
      const thumbUrl = info.thumburl || info.url;
      const meta = info.extmetadata || {};
      const desc = stripHtml(meta.ImageDescription?.value || '').slice(0, 260);
      const cats = stripHtml(meta.Categories?.value || '');
      const w = Number(info.thumbwidth || info.width) || 0;
      const h = Number(info.thumbheight || info.height) || 0;

      if (!isCleanRescueCandidate(thumbUrl, page.title, desc, cats, w, h, usedUrls, forbiddenUrls)) {
        continue;
      }

      const isWc = isWcCat || WATERCOLOR_POSITIVE_REGEX.test(`${page.title} ${desc} ${cats}`);
      collected.push({
        url: thumbUrl,
        title: String(page.title || ''),
        style: isWc ? 'watercolor' : 'photo',
        source: isWc ? 'wikimedia-commons-watercolor-cat' : 'wikimedia-commons-quality-cat',
        category: categoryName,
        score: isWc ? 72 : 66,
      });
    }

    gcmcontinue = data?.continue?.gcmcontinue || '';
    if (!gcmcontinue) break;
    await sleep(100);
  }
  return collected;
}

async function runRescueB1C2(opts) {
  const startMs = Date.now();
  const targetLevels = ['B1', 'B2', 'C1', 'C2'];
  const mirrorDir = opts.mirrorDir;

  // 1. Seed global usedUrls & forbiddenUrls from ALL sources (quizletWords, seedData, all A1-C2 resolved, all audits)
  const { usedUrls, forbiddenUrls } = seedGlobalSetsFromAllAudits(opts.auditDir, mirrorDir, []);

  try {
    const quizlet = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/data/quizletWords.json'), 'utf8'));
    for (const w of quizlet) {
      const k = normalizeUrlKey(w.imageUrl);
      if (k.startsWith('https://')) usedUrls.add(k);
    }
  } catch {
    // ignore
  }
  try {
    const seedSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/seedData.ts'), 'utf8');
    for (const m of seedSrc.matchAll(/imageUrl:\s*'([^']+)'/g)) {
      const k = normalizeUrlKey(m[1]);
      if (k.startsWith('https://')) usedUrls.add(k);
    }
  } catch {
    // ignore
  }
  for (const lvl of ALL_LEVELS) {
    const p = path.join(mirrorDir, `resolved-${lvl}.json`);
    if (!fs.existsSync(p)) continue;
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const e of parsed.entries || []) {
      const k = normalizeUrlKey(e.imageUrl);
      if (k.startsWith('https://')) usedUrls.add(k);
    }
  }

  console.log(`[RESCUE] Seeded ${usedUrls.size} globally used URLs and ${forbiddenUrls.size} forbidden URLs.`);

  // 2. Load current resolved & unmatched for B1-C2
  const levelData = {};
  const allTargets = [];
  for (const lvl of targetLevels) {
    const r = JSON.parse(fs.readFileSync(path.join(mirrorDir, `resolved-${lvl}.json`), 'utf8'));
    const u = JSON.parse(fs.readFileSync(path.join(mirrorDir, `unmatched-${lvl}.json`), 'utf8'));
    const keepUnmatchedSvg = [];
    const targets = [];
    for (const entry of u.entries || []) {
      if (entry.previousCategory === 'local_svg_sketch') {
        keepUnmatchedSvg.push(entry);
      } else {
        const item = { ...entry, _level: lvl, _hit: null };
        targets.push(item);
        allTargets.push(item);
      }
    }
    levelData[lvl] = { r, u, keepUnmatchedSvg, targets };
  }
  console.log(`[RESCUE] Loaded ${allTargets.length} non-SVG B1-C2 unmatched cards (+8 local_svg_sketch preserved for @artist-2).`);

  // 3. STAGE A: Curated Concrete Visual Anchors via EN Wikipedia batch (50 titles/request)
  const batchTitles = [];
  for (const item of allTargets) {
    const key = normalizeKey(item.english);
    const cues = B1_C2_RESCUE_CUES[key] || VISUAL_CUE_OVERRIDES[key] || [];
    item._cues = cues;
    for (const c of cues) batchTitles.push(titleCase(c));
  }
  console.log(`[RESCUE Stage A] Batch-fetching ${batchTitles.length} curated EN Wikipedia visual anchors...`);
  const enMap = await fetchWikiBatch('en', batchTitles);

  let stageAHits = 0;
  for (const item of allTargets) {
    if (item._hit) continue;
    for (const cue of item._cues) {
      const info = enMap.get(cue.toLowerCase());
      if (!info || info.isDisambiguation) continue;
      if (info.pageDescription && EN_BIO_MEDIA_REGEX.test(info.pageDescription)) continue;
      if (
        !isCleanRescueCandidate(
          info.url,
          info.title,
          info.pageDescription,
          '',
          info.width,
          info.height,
          usedUrls,
          forbiddenUrls,
        )
      ) {
        continue;
      }
      const norm = normalizeUrlKey(info.url);
      usedUrls.add(norm);
      const isWc = WATERCOLOR_POSITIVE_REGEX.test(`${info.title} ${info.url}`);
      item._hit = {
        url: info.url,
        title: info.title,
        style: isWc ? 'watercolor' : 'photo',
        source: 'en-wikipedia-curated-rescue',
        score: 78,
      };
      stageAHits += 1;
      break;
    }
  }
  console.log(`[RESCUE Stage A] Resolved ${stageAHits} cards with exact curated Wikipedia anchors.`);

  // 4. STAGE B: Curated Museum Watercolor & Wikimedia Commons Quality Image Pools by visualMotif
  const remaining = allTargets.filter((x) => !x._hit);
  const motifDemand = new Map();
  for (const item of remaining) {
    const m = (item.visualMotif || 'book').toLowerCase();
    motifDemand.set(m, (motifDemand.get(m) || 0) + 1);
  }
  console.log(
    `[RESCUE Stage B] Need ${remaining.length} unique museum watercolor / Quality Image URLs across ${motifDemand.size} motifs...`,
  );

  // Collect all unique category names needed + general fallback categories
  const categoryCache = new Map();
  const seenInPool = new Set();
  const orderedCategories = [];
  const addCat = (c) => {
    if (!orderedCategories.includes(c)) orderedCategories.push(c);
  };
  for (const motif of motifDemand.keys()) {
    for (const c of MOTIF_COMMONS_CATEGORIES[motif] || MOTIF_COMMONS_CATEGORIES.book) {
      addCat(c);
    }
  }
  // Extra rich watercolor & quality categories to guarantee plenty of headroom
  for (const extra of [
    'Watercolor paintings by John Singer Sargent',
    'Watercolor paintings by J. M. W. Turner',
    'Watercolor paintings by Winslow Homer',
    'Watercolor paintings by Paul Cézanne',
    'Watercolor paintings by Paul Signac',
    'Watercolor paintings by Thomas Moran',
    'Watercolor paintings by Carl Larsson',
    'Watercolor paintings by August Macke',
    'Landscape watercolors',
    'Botanical watercolors',
    'Architectural watercolors',
    'Marine watercolors',
    'Quality images of landscapes',
    'Quality images of flowers',
    'Quality images of birds',
    'Quality images of bridges',
    'Quality images of mountains',
    'Quality images of lakes',
    'Quality images of trees',
    'Quality images of architecture',
    'Quality images of gardens',
    'Quality images of sunsets',
    'Quality images of castles',
    'Quality images of rivers',
    'Quality images of waterfalls',
    'Quality images of beaches',
    'Quality images of clouds',
    'Quality images of forests',
    'Quality images of doors',
    'Quality images of windows',
    'Quality images of islands',
    'Quality images of valleys',
  ]) {
    addCat(extra);
  }

  let totalPoolCollected = 0;
  await runPool(orderedCategories, 6, async (catName) => {
    const imgs = await fetchCommonsCategoryImages(catName, 90, usedUrls, forbiddenUrls);
    const deduped = [];
    for (const img of imgs) {
      const k = normalizeUrlKey(img.url);
      if (seenInPool.has(k) || usedUrls.has(k) || forbiddenUrls.has(k)) continue;
      seenInPool.add(k);
      deduped.push(img);
    }
    categoryCache.set(catName, deduped);
    totalPoolCollected += deduped.length;
  });
  console.log(`[RESCUE Stage B] Fetched ${totalPoolCollected} unique clean Wikimedia watercolor/QI JPEGs across ${orderedCategories.length} categories.`);

  // Build per-motif queues (interleaving categories within each motif so consecutive cards vary nicely!)
  const motifQueues = new Map();
  const fallbackQueue = [];
  const usedInQueues = new Set();

  for (const [motif, cats] of Object.entries(MOTIF_COMMONS_CATEGORIES)) {
    const q = [];
    const lists = cats.map((c) => categoryCache.get(c) || []);
    const maxLen = Math.max(0, ...lists.map((l) => l.length));
    for (let i = 0; i < maxLen; i += 1) {
      for (const l of lists) {
        const img = l[i];
        if (!img) continue;
        const k = normalizeUrlKey(img.url);
        if (usedInQueues.has(k)) continue;
        usedInQueues.add(k);
        q.push(img);
      }
    }
    motifQueues.set(motif, q);
  }
  for (const imgs of categoryCache.values()) {
    for (const img of imgs) {
      const k = normalizeUrlKey(img.url);
      if (usedInQueues.has(k)) continue;
      usedInQueues.add(k);
      fallbackQueue.push(img);
    }
  }

  // Drain motif queues for remaining cards, falling back to any other motif queue with surplus, then fallbackQueue
  const takeFromPool = (motif) => {
    const own = motifQueues.get(motif);
    while (own && own.length > 0) {
      const cand = own.shift();
      const k = normalizeUrlKey(cand.url);
      if (!usedUrls.has(k) && !forbiddenUrls.has(k)) {
        usedUrls.add(k);
        return cand;
      }
    }
    while (fallbackQueue.length > 0) {
      const cand = fallbackQueue.shift();
      const k = normalizeUrlKey(cand.url);
      if (!usedUrls.has(k) && !forbiddenUrls.has(k)) {
        usedUrls.add(k);
        return cand;
      }
    }
    // Pull from whichever motif queue has the most surplus left
    let richest = null;
    for (const q of motifQueues.values()) {
      if (q.length > 0 && (!richest || q.length > richest.length)) richest = q;
    }
    while (richest && richest.length > 0) {
      const cand = richest.shift();
      const k = normalizeUrlKey(cand.url);
      if (!usedUrls.has(k) && !forbiddenUrls.has(k)) {
        usedUrls.add(k);
        return cand;
      }
    }
    return null;
  };

  let stageBHits = 0;
  for (const item of remaining) {
    const m = (item.visualMotif || 'book').toLowerCase();
    const hit = takeFromPool(m);
    if (hit) {
      item._hit = hit;
      stageBHits += 1;
    }
  }
  console.log(`[RESCUE Stage B] Assigned ${stageBHits}/${remaining.length} cards unique thematic watercolor/QI photos.`);

  // 5. Merge back into resolved-<LEVEL>.json & unmatched-<LEVEL>.json + HTTP 200 spot-checks
  for (const lvl of targetLevels) {
    const { r, u, keepUnmatchedSvg, targets } = levelData[lvl];
    const newlyRescued = [];
    const stillUnmatched = [...keepUnmatchedSvg];

    for (const item of targets) {
      if (item._hit) {
        newlyRescued.push({
          english: item.english,
          turkish: item.turkish,
          level: item.level,
          sourceFile: item.sourceFile,
          previousCategory: item.previousCategory,
          previousImageUrl: item.previousImageUrl,
          imageUrl: item._hit.url,
          style: item._hit.style,
          source: item._hit.source,
          title: item._hit.title,
          score: item._hit.score,
          wave: 'rescue-stage1',
        });
      } else {
        const cleanEntry = { ...item };
        delete cleanEntry._level;
        delete cleanEntry._hit;
        delete cleanEntry._cues;
        stillUnmatched.push(cleanEntry);
      }
    }

    // Spot-check 12 newly rescued URLs
    const sampleCount = Math.min(opts.spotCheck, newlyRescued.length);
    const spotChecks = [];
    let passed = 0;
    if (sampleCount > 0) {
      const step = Math.max(1, Math.floor(newlyRescued.length / sampleCount));
      const sampled = [];
      for (let i = 0; i < newlyRescued.length && sampled.length < sampleCount; i += step) {
        sampled.push(newlyRescued[i]);
      }
      for (const entry of sampled) {
        const check = await verifyUrlHttp(entry.imageUrl);
        spotChecks.push({ english: entry.english, url: entry.imageUrl, ...check });
        if (check.ok) passed += 1;
        else console.log(`  WARN rescue spot-check fail [${lvl}] ${entry.english}: ${check.status} ${entry.imageUrl}`);
      }
    }

    const mergedResolved = [...(r.entries || []), ...newlyRescued];
    const wcTotal = mergedResolved.filter((e) => e.style === 'watercolor').length;
    const photoTotal = mergedResolved.length - wcTotal;

    const outResolved = {
      ...r,
      rescuedAt: new Date().toISOString(),
      stats: {
        ...r.stats,
        resolvedWatercolor: wcTotal,
        resolvedCleanPhoto: photoTotal,
        rescuedAdded: newlyRescued.length,
        unmatchedCount: stillUnmatched.length,
        rescueSpotCheckPassed: passed,
        rescueSpotCheckTotal: spotChecks.length,
      },
      rescueSpotChecks: spotChecks,
      entries: mergedResolved,
    };

    const outUnmatched = {
      ...u,
      rescuedAt: new Date().toISOString(),
      count: stillUnmatched.length,
      entries: stillUnmatched,
    };

    const rJson = JSON.stringify(outResolved, null, 2);
    const uJson = JSON.stringify(outUnmatched, null, 2);

    fs.writeFileSync(path.join(mirrorDir, `resolved-${lvl}.json`), rJson);
    fs.writeFileSync(path.join(mirrorDir, `unmatched-${lvl}.json`), uJson);

    try {
      fs.mkdirSync(opts.outDir, { recursive: true });
      fs.writeFileSync(path.join(opts.outDir, `resolved-${lvl}.json`), rJson);
      fs.writeFileSync(path.join(opts.outDir, `unmatched-${lvl}.json`), uJson);
    } catch {
      // ignore if outDir inaccessible
    }

    console.log(
      `  RESCUED ${lvl}: totalResolved=${mergedResolved.length} (+${newlyRescued.length}; wc=${wcTotal}, photo=${photoTotal}), unmatched=${stillUnmatched.length} (svgOnly=${keepUnmatchedSvg.length}), spotCheck=${passed}/${spotChecks.length}`,
    );
  }

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
  console.log(`\n=== RESCUE B1-C2 COMPLETE in ${elapsedSec}s ===`);
}

function parseArgs(argv) {
  const opts = {
    levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
    auditDir: DEFAULT_AUDIT_DIR,
    outDir: DEFAULT_OUT_DIR,
    mirrorDir: DEFAULT_MIRROR_DIR,
    concurrency: 6,
    spotCheck: 12,
    rescueB1C2: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--levels' && argv[i + 1]) {
      opts.levels = argv[++i].split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    } else if (a === '--audit-dir' && argv[i + 1]) {
      opts.auditDir = argv[++i];
    } else if (a === '--out-dir' && argv[i + 1]) {
      opts.outDir = argv[++i];
    } else if (a === '--concurrency' && argv[i + 1]) {
      opts.concurrency = Math.max(1, Number(argv[++i]) || 6);
    } else if (a === '--spot-check' && argv[i + 1]) {
      opts.spotCheck = Math.max(0, Number(argv[++i]) || 12);
    } else if (a === '--rescue-b1-c2') {
      opts.rescueB1C2 = true;
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.rescueB1C2) {
    await runRescueB1C2(opts);
    return;
  }
  const { usedUrls, forbiddenUrls } = seedGlobalSetsFromAllAudits(
    opts.auditDir,
    opts.outDir,
    opts.levels,
  );
  console.log(
    `Seeded ${usedUrls.size} existing unique URLs and ${forbiddenUrls.size} forbidden bad/pool URLs.`,
  );
  console.log(`Processing levels in order: ${opts.levels.join(' -> ')}`);

  const summaries = [];
  for (const level of opts.levels) {
    const res = await processLevel(level, opts, usedUrls, forbiddenUrls);
    summaries.push(res);
  }

  console.log('\n=== BATCH COMPLETE ===');
  for (const s of summaries) {
    console.log(
      `  ${s.level}: resolved=${s.stats.resolvedWatercolor + s.stats.resolvedCleanPhoto} (wc=${s.stats.resolvedWatercolor}, photo=${s.stats.resolvedCleanPhoto}), keptCurated=${s.stats.keptCuratedJpg}, keptUnique=${s.stats.keptUniquePhoto}, unmatched=${s.stats.unmatchedCount}, spotCheck=${s.stats.spotCheckPassed}/${s.stats.spotCheckTotal}`,
    );
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isDirectRun) {
  main().catch((err) => {
    console.error('FATAL:', err);
    process.exit(1);
  });
}
