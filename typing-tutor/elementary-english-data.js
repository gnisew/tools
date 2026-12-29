// ========================================================================
// elementary-english-data.js — 國小三～六年級「小學英語」打字課程（40 課）
// ------------------------------------------------------------------------
// 依據教育部 108 課綱「國民小學英語基本 300 字彙」（含核心 180 書寫字詞
// 與自然銜接國中之實用詞彙），採主題式編排：
//   基礎詞彙（enWords）→ 實用詞組（enPhrases）→ 日常短句（enSentences）
//   → 綜合短文（enPassage，每課 3 篇輪換）
//
// 風格原則：貼近真實校園、日常作息、科學、運動、旅遊、數位習慣與自我覺察，
// 不採用幼稚語氣。每個詞彙／詞組／短句皆附中文釋義 zh，短文附大意 zhSummary。
// ========================================================================

const EN_G3_PRONOUNS = [
  { text:'I', zh:'我' }, { text:'you', zh:'你；你們' }, { text:'he', zh:'他' },
  { text:'she', zh:'她' }, { text:'it', zh:'它；牠' }, { text:'we', zh:'我們' },
  { text:'they', zh:'他們' }, { text:'my', zh:'我的' }, { text:'your', zh:'你的' },
  { text:'his', zh:'他的' }, { text:'her', zh:'她的' }, { text:'boy', zh:'男孩' },
  { text:'girl', zh:'女孩' }, { text:'man', zh:'男人' }, { text:'woman', zh:'女人' },
  { text:'teacher', zh:'老師' }, { text:'student', zh:'學生' }, { text:'friend', zh:'朋友' },
  { text:'family', zh:'家庭；家人' }, { text:'name', zh:'名字' }, { text:'hello', zh:'哈囉' },
  { text:'thanks', zh:'謝謝' }
];

const EN_G3_NUMBERS = [
  { text:'one', zh:'1' }, { text:'two', zh:'2' }, { text:'three', zh:'3' },
  { text:'four', zh:'4' }, { text:'five', zh:'5' }, { text:'six', zh:'6' },
  { text:'seven', zh:'7' }, { text:'eight', zh:'8' }, { text:'nine', zh:'9' },
  { text:'ten', zh:'10' }, { text:'eleven', zh:'11' }, { text:'twelve', zh:'12' },
  { text:'thirteen', zh:'13' }, { text:'fourteen', zh:'14' }, { text:'fifteen', zh:'15' },
  { text:'sixteen', zh:'16' }, { text:'seventeen', zh:'17' }, { text:'eighteen', zh:'18' },
  { text:'nineteen', zh:'19' }, { text:'twenty', zh:'20' }, { text:'zero', zh:'0' }
];

const EN_G3_COLORS_ADJ = [
  { text:'red', zh:'紅色的' }, { text:'blue', zh:'藍色的' }, { text:'green', zh:'綠色的' },
  { text:'yellow', zh:'黃色的' }, { text:'orange', zh:'橘色的' }, { text:'purple', zh:'紫色的' },
  { text:'pink', zh:'粉紅色的' }, { text:'brown', zh:'咖啡色的' }, { text:'black', zh:'黑色的' },
  { text:'white', zh:'白色的' }, { text:'gray', zh:'灰色的' }, { text:'big', zh:'大的' },
  { text:'small', zh:'小的' }, { text:'long', zh:'長的' }, { text:'short', zh:'短的；矮的' },
  { text:'tall', zh:'高的' }, { text:'new', zh:'新的' }, { text:'old', zh:'舊的；老的' },
  { text:'good', zh:'好的' }, { text:'great', zh:'很棒的' }, { text:'clean', zh:'乾淨的' },
  { text:'fast', zh:'快的' }
];

const EN_G3_CLASSROOM = [
  { text:'book', zh:'書本' }, { text:'pen', zh:'原子筆' }, { text:'pencil', zh:'鉛筆' },
  { text:'eraser', zh:'橡皮擦' }, { text:'ruler', zh:'尺' }, { text:'crayon', zh:'蠟筆' },
  { text:'marker', zh:'麥克筆' }, { text:'notebook', zh:'筆記本' }, { text:'paper', zh:'紙' },
  { text:'desk', zh:'書桌' }, { text:'chair', zh:'椅子' }, { text:'table', zh:'桌子' },
  { text:'board', zh:'黑板' }, { text:'door', zh:'門' }, { text:'window', zh:'窗戶' },
  { text:'bag', zh:'書包；袋子' }, { text:'box', zh:'箱子；盒子' }, { text:'clock', zh:'時鐘' },
  { text:'map', zh:'地圖' }, { text:'class', zh:'班級；課堂' }
];

const EN_G3_VERBS = [
  { text:'go', zh:'去' }, { text:'come', zh:'來' }, { text:'run', zh:'跑' },
  { text:'walk', zh:'走' }, { text:'jump', zh:'跳' }, { text:'stop', zh:'停下' },
  { text:'read', zh:'閱讀' }, { text:'write', zh:'寫' }, { text:'look', zh:'看' },
  { text:'see', zh:'看見' }, { text:'listen', zh:'聽' }, { text:'hear', zh:'聽見' },
  { text:'speak', zh:'說' }, { text:'eat', zh:'吃' }, { text:'drink', zh:'喝' },
  { text:'open', zh:'打開' }, { text:'close', zh:'關上' }, { text:'sit', zh:'坐' },
  { text:'stand', zh:'站' }, { text:'play', zh:'玩；打球' }, { text:'help', zh:'幫助' },
  { text:'study', zh:'讀書；學習' }
];

const EN_G3_PHRASES_CMD = [
  { text:'open your book', zh:'打開你的書' },
  { text:'close the door', zh:'把門關上' },
  { text:'sit down', zh:'坐下' },
  { text:'stand up', zh:'起立' },
  { text:'raise your hand', zh:'舉起你的手' },
  { text:'look at the board', zh:'看黑板' },
  { text:'listen carefully', zh:'仔細聽' },
  { text:'clean the desk', zh:'擦乾淨書桌' },
  { text:'write your name', zh:'寫下你的名字' },
  { text:'wait in line', zh:'排隊等候' },
  { text:'come in', zh:'請進' },
  { text:'turn left', zh:'向左轉' },
  { text:'turn right', zh:'向右轉' },
  { text:'wash your hands', zh:'洗手' }
];

const EN_G3_PHRASES_OBJ = [
  { text:'a blue pen', zh:'一支藍筆' },
  { text:'two yellow rulers', zh:'兩把黃尺' },
  { text:'three new books', zh:'三本新書' },
  { text:'my school bag', zh:'我的書包' },
  { text:'a clean desk', zh:'一張乾淨的書桌' },
  { text:'a big window', zh:'一扇大窗戶' },
  { text:'a red notebook', zh:'一本紅色筆記本' },
  { text:'under the chair', zh:'在椅子下面' },
  { text:'on the table', zh:'在桌子上面' },
  { text:'in the box', zh:'在盒子裡面' },
  { text:'a good friend', zh:'一位好朋友' },
  { text:'four gray pencils', zh:'四枝灰鉛筆' }
];

const EN_G3_SENT_INTRO = [
  { text:'Hello, I am Kevin.', zh:'哈囉，我是凱文。' },
  { text:'Nice to meet you.', zh:'很高興認識你。' },
  { text:'I am nine years old.', zh:'我今年九歲。' },
  { text:'This is my new bag.', zh:'這是我的新書包。' },
  { text:'That is our classroom.', zh:'那是我們的教室。' },
  { text:'My desk is very clean.', zh:'我的書桌很乾淨。' },
  { text:'She is my English teacher.', zh:'她是我的英文老師。' },
  { text:'We are in Class Three.', zh:'我們在三班。' },
  { text:'Have a great day!', zh:'祝你有美好的一天！' },
  { text:'Thank you for your help.', zh:'謝謝你的幫忙。' }
];

const EN_G3_SENT_QA = [
  { text:'What is this?', zh:'這是什麼？' },
  { text:'It is a pencil.', zh:'這是一枝鉛筆。' },
  { text:'Who is that boy?', zh:'那個男孩是誰？' },
  { text:'He is my friend.', zh:'他是我的朋友。' },
  { text:'Is it a ruler?', zh:'它是一把尺嗎？' },
  { text:'Yes, it is.', zh:'是的，它是。' },
  { text:'No, it is not.', zh:'不，它不是。' },
  { text:'Where is my eraser?', zh:'我的橡皮擦在哪裡？' },
  { text:'It is under the book.', zh:'它在書的下面。' },
  { text:'What color is your bag?', zh:'你的書包是什麼顏色？' }
];

const EN_G3_PASSAGES = [
  {
    text:'Hello, my name is Amy. I am a student in Grade Three. My bag is blue and big. I have three books, two pencils, and one eraser in my bag. I like English class!',
    zhSummary:'自我介紹：三年級學生 Amy 介紹自己的藍色書包與裡面的文具。'
  },
  {
    text:'This is my desk. It is clean and neat. A black pen and a yellow ruler are on the desk. My friend Tom sits next to me. We listen to our teacher and read together.',
    zhSummary:'介紹整齊的書桌、桌上的文具，以及和鄰座同學一起上課閱讀。'
  },
  {
    text:'Good morning! Look at the clock on the wall. It is time for class. Open your book and write your name on the paper. Let us practice reading new words today.',
    zhSummary:'早上的課堂開始：看時鐘、打開課本寫名字，一起練習閱讀新單字。'
  }
];

// ---------- 四年級（基礎）：家庭、職業、身體、服飾、食物、動物與位置 ----------
const EN_G4_FAMILY_JOBS = [
  { text:'father', zh:'父親' }, { text:'mother', zh:'母親' }, { text:'dad', zh:'爸爸' },
  { text:'mom', zh:'媽媽' }, { text:'brother', zh:'哥哥；弟弟' }, { text:'sister', zh:'姊姊；妹妹' },
  { text:'grandfather', zh:'爺爺；外公' }, { text:'grandmother', zh:'奶奶；外婆' },
  { text:'baby', zh:'嬰兒' }, { text:'parent', zh:'家長' }, { text:'doctor', zh:'醫生' },
  { text:'nurse', zh:'護理師' }, { text:'cook', zh:'廚師' }, { text:'driver', zh:'司機' },
  { text:'farmer', zh:'農夫' }, { text:'worker', zh:'工作者' }, { text:'singer', zh:'歌手' },
  { text:'player', zh:'選手；運動員' }, { text:'police', zh:'警察' }, { text:'artist', zh:'藝術家' }
];

const EN_G4_BODY_CLOTHES = [
  { text:'head', zh:'頭' }, { text:'hair', zh:'頭髮' }, { text:'eye', zh:'眼睛' },
  { text:'ear', zh:'耳朵' }, { text:'nose', zh:'鼻子' }, { text:'mouth', zh:'嘴巴' },
  { text:'face', zh:'臉' }, { text:'hand', zh:'手' }, { text:'arm', zh:'手臂' },
  { text:'leg', zh:'腿' }, { text:'foot', zh:'腳' }, { text:'feet', zh:'腳（複數）' },
  { text:'shirt', zh:'襯衫' }, { text:'jacket', zh:'外套' }, { text:'pants', zh:'長褲' },
  { text:'shorts', zh:'短褲' }, { text:'skirt', zh:'裙子' }, { text:'dress', zh:'洋裝' },
  { text:'socks', zh:'襪子' }, { text:'shoes', zh:'鞋子' }, { text:'hat', zh:'帽子' },
  { text:'glasses', zh:'眼鏡' }
];

const EN_G4_FOOD = [
  { text:'rice', zh:'米飯' }, { text:'bread', zh:'麵包' }, { text:'noodles', zh:'麵條' },
  { text:'egg', zh:'蛋' }, { text:'meat', zh:'肉' }, { text:'fish', zh:'魚肉' },
  { text:'chicken', zh:'雞肉' }, { text:'soup', zh:'湯' }, { text:'salad', zh:'沙拉' },
  { text:'sandwich', zh:'三明治' }, { text:'apple', zh:'蘋果' }, { text:'banana', zh:'香蕉' },
  { text:'orange', zh:'柳橙' }, { text:'grape', zh:'葡萄' }, { text:'guava', zh:'芭樂' },
  { text:'water', zh:'水' }, { text:'milk', zh:'牛奶' }, { text:'juice', zh:'果汁' },
  { text:'tea', zh:'茶' }, { text:'cake', zh:'蛋糕' }, { text:'cookie', zh:'餅乾' },
  { text:'breakfast', zh:'早餐' }
];

const EN_G4_ANIMALS_NATURE = [
  { text:'dog', zh:'狗' }, { text:'cat', zh:'貓' }, { text:'rabbit', zh:'兔子' },
  { text:'bird', zh:'鳥' }, { text:'pig', zh:'豬' }, { text:'cow', zh:'牛' },
  { text:'duck', zh:'鴨子' }, { text:'sheep', zh:'綿羊' }, { text:'horse', zh:'馬' },
  { text:'tiger', zh:'老虎' }, { text:'lion', zh:'獅子' }, { text:'bear', zh:'熊' },
  { text:'monkey', zh:'猴子' }, { text:'elephant', zh:'大象' }, { text:'giraffe', zh:'長頸鹿' },
  { text:'zebra', zh:'斑馬' }, { text:'turtle', zh:'烏龜' }, { text:'frog', zh:'青蛙' },
  { text:'sun', zh:'太陽' }, { text:'moon', zh:'月亮' }, { text:'star', zh:'星星' },
  { text:'tree', zh:'樹木' }, { text:'flower', zh:'花' }
];

const EN_G4_PHRASES_NUM_POS = [
  { text:'thirty students', zh:'三十位學生' },
  { text:'forty books', zh:'四十本書' },
  { text:'fifty minutes', zh:'五十分鐘' },
  { text:'sixty seconds', zh:'六十秒' },
  { text:'seventy pages', zh:'七十頁' },
  { text:'eighty points', zh:'八十分' },
  { text:'ninety words', zh:'九十個單字' },
  { text:'one hundred', zh:'一百' },
  { text:'next to the door', zh:'在門的旁邊' },
  { text:'behind the chair', zh:'在椅子後面' },
  { text:'in front of me', zh:'在我前面' },
  { text:'between the books', zh:'在書本中間' },
  { text:'on the second floor', zh:'在二樓' },
  { text:'at the back', zh:'在後面' }
];

const EN_G4_PHRASES_FOOD = [
  { text:'a cup of tea', zh:'一杯茶' },
  { text:'a glass of milk', zh:'一杯牛奶' },
  { text:'a bowl of rice', zh:'一碗飯' },
  { text:'a piece of bread', zh:'一片麵包' },
  { text:'fresh fruit', zh:'新鮮水果' },
  { text:'have breakfast', zh:'吃早餐' },
  { text:'eat lunch', zh:'吃午餐' },
  { text:'cook dinner', zh:'煮晚餐' },
  { text:'drink more water', zh:'多喝水' },
  { text:'wash the apples', zh:'洗蘋果' },
  { text:'make a sandwich', zh:'做三明治' },
  { text:'order some soup', zh:'點一些湯' }
];

const EN_G4_SENT_DESC = [
  { text:'My father is a doctor.', zh:'我的父親是一名醫生。' },
  { text:'His mother works as a nurse.', zh:'他的母親擔任護理師。' },
  { text:'She has long black hair.', zh:'她有長長的黑髮。' },
  { text:'The tall boy wears glasses.', zh:'那個高個子男孩戴著眼鏡。' },
  { text:'A white jacket is on the chair.', zh:'一件白色外套在椅子上。' },
  { text:'The brown dog sleeps under the table.', zh:'那隻棕色的狗睡在桌子下。' },
  { text:'Birds are singing in the tall tree.', zh:'鳥兒在高樹上鳴叫。' },
  { text:'There are forty students in our class.', zh:'我們班上有四十位學生。' },
  { text:'My shoes are next to the door.', zh:'我的鞋子在門旁邊。' },
  { text:'He drinks a glass of water after class.', zh:'他下課後喝一杯水。' }
];

const EN_G4_SENT_CONTR = [
  { text:"I'm ready for lunch.", zh:'我準備好吃午餐了。' },
  { text:"I like noodles, but I don't like soup.", zh:'我喜歡麵條，但我不喜歡湯。' },
  { text:"He doesn't drink coffee or tea.", zh:'他不喝咖啡也不喝茶。' },
  { text:"It's important to eat fresh fruit.", zh:'吃新鮮水果很重要。' },
  { text:"They're watching the elephants at the zoo.", zh:'他們正在動物園看大象。' },
  { text:"We're wearing jackets today because it's cool.", zh:'今天有點涼，所以我們穿著外套。' },
  { text:"She's my sister, and she loves science.", zh:'她是我姊姊，而且她熱愛科學。' },
  { text:"Don't forget to bring your water bottle.", zh:'別忘了帶你的水壺。' },
  { text:"That's a great question!", zh:'那是個很棒的問題！' },
  { text:"What's for dinner tonight?", zh:'今天晚餐吃什麼？' }
];

const EN_G4_SENT_FEEL = [
  { text:'I feel calm right now.', zh:'我現在覺得很平靜。' },
  { text:"I'm a little nervous before the test.", zh:'考試前我覺得有點緊張。' },
  { text:'Can you help me check this word?', zh:'你能幫我檢查這個單字嗎？' },
  { text:'I can swim fast, but I want to improve.', zh:'我游得很快，但我想繼續進步。' },
  { text:'She feels proud of her hard work.', zh:'她為自己的努力感到驕傲。' },
  { text:'I need a short break.', zh:'我需要短暫休息一下。' },
  { text:'Please listen to my idea first.', zh:'請先聽聽我的想法。' },
  { text:'I can try again step by step.', zh:'我可以一步一步再試一次。' },
  { text:'Thanks for staying with me.', zh:'謝謝你陪在我身邊。' },
  { text:'We can solve this problem together.', zh:'我們可以一起解決這個問題。' }
];

const EN_G4_PASSAGES = [
  {
    text:"Hello! My family has four people: my father, my mother, my brother, and me. My dad is a cook, and he makes healthy breakfast every morning. We usually eat eggs, bread, and fresh apples. My mom is a driver, and she helps us stay safe on the road.",
    zhSummary:'介紹四人家庭的成員職業與每天早上的健康早餐習慣。'
  },
  {
    text:"Today we visited a small farm outside the city. We saw cows, sheep, ducks, and horses on the green grass. The farmer told us how to feed the animals safely. I'm glad we brought hats and water bottles because the sun was very bright.",
    zhSummary:'參訪郊區農場，觀察牛、羊、鴨、馬並學習安全餵食動物。'
  },
  {
    text:"Before dinner, I wash my hands and set the table. There is a bowl of rice, some chicken, and hot soup tonight. I don't eat too fast because eating slowly is good for my body. After dinner, I help clean the table and put my dishes in the kitchen.",
    zhSummary:'晚餐前後的日常習慣：洗手、擺碗筷、細嚼慢嚥與收拾餐具。'
  }
];

// ---------- 五年級（進階）：時間、星期、天氣、科目、地點、交通與日常作息 ----------
const EN_G5_TIME_DAYS = [
  { text:'Monday', zh:'星期一' }, { text:'Tuesday', zh:'星期二' }, { text:'Wednesday', zh:'星期三' },
  { text:'Thursday', zh:'星期四' }, { text:'Friday', zh:'星期五' }, { text:'Saturday', zh:'星期六' },
  { text:'Sunday', zh:'星期日' }, { text:'today', zh:'今天' }, { text:'tomorrow', zh:'明天' },
  { text:'yesterday', zh:'昨天' }, { text:'morning', zh:'早上' }, { text:'afternoon', zh:'下午' },
  { text:'evening', zh:'傍晚' }, { text:'night', zh:'夜晚' }, { text:'week', zh:'星期；週' },
  { text:'weekend', zh:'週末' }, { text:'month', zh:'月份' }, { text:'year', zh:'年' },
  { text:'early', zh:'早的' }, { text:'late', zh:'晚的' }, { text:'always', zh:'總是' },
  { text:'usually', zh:'通常' }
];

const EN_G5_WEATHER_SEASONS = [
  { text:'spring', zh:'春天' }, { text:'summer', zh:'夏天' }, { text:'autumn', zh:'秋天' },
  { text:'fall', zh:'秋天（美式）' }, { text:'winter', zh:'冬天' }, { text:'season', zh:'季節' },
  { text:'weather', zh:'天氣' }, { text:'sunny', zh:'晴朗的' }, { text:'rainy', zh:'下雨的' },
  { text:'cloudy', zh:'多雲的' }, { text:'windy', zh:'風大的' }, { text:'snowy', zh:'下雪的' },
  { text:'hot', zh:'熱的' }, { text:'cold', zh:'冷的' }, { text:'warm', zh:'溫暖的' },
  { text:'cool', zh:'涼爽的' }, { text:'dry', zh:'乾燥的' }, { text:'wet', zh:'潮濕的' },
  { text:'rain', zh:'雨；下雨' }, { text:'wind', zh:'風' }, { text:'cloud', zh:'雲' },
  { text:'sky', zh:'天空' }
];

const EN_G5_SUBJECTS_SPORTS = [
  { text:'English', zh:'英語' }, { text:'math', zh:'數學' }, { text:'science', zh:'自然科學' },
  { text:'music', zh:'音樂' }, { text:'art', zh:'美術' }, { text:'history', zh:'歷史' },
  { text:'Chinese', zh:'國語' }, { text:'PE', zh:'體育' }, { text:'subject', zh:'科目' },
  { text:'homework', zh:'作業' }, { text:'test', zh:'測驗' }, { text:'basketball', zh:'籃球' },
  { text:'baseball', zh:'棒球' }, { text:'soccer', zh:'足球' }, { text:'tennis', zh:'網球' },
  { text:'badminton', zh:'羽球' }, { text:'swim', zh:'游泳' }, { text:'jog', zh:'慢跑' },
  { text:'dance', zh:'跳舞' }, { text:'practice', zh:'練習' }, { text:'team', zh:'團隊' }
];

const EN_G5_PLACES_TRANS = [
  { text:'school', zh:'學校' }, { text:'library', zh:'圖書館' }, { text:'park', zh:'公園' },
  { text:'zoo', zh:'動物園' }, { text:'store', zh:'商店' }, { text:'market', zh:'市場' },
  { text:'bank', zh:'銀行' }, { text:'hospital', zh:'醫院' }, { text:'station', zh:'車站' },
  { text:'post office', zh:'郵局' }, { text:'bookstore', zh:'書店' }, { text:'museum', zh:'博物館' },
  { text:'bus', zh:'公車' }, { text:'train', zh:'火車' }, { text:'MRT', zh:'捷運' },
  { text:'car', zh:'汽車' }, { text:'taxi', zh:'計程車' }, { text:'bike', zh:'腳踏車' },
  { text:'bicycle', zh:'自行車' }, { text:'plane', zh:'飛機' }, { text:'ship', zh:'船' }
];

const EN_G5_PHRASES_ROUTINE = [
  { text:'get up early', zh:'早起' },
  { text:'brush my teeth', zh:'刷牙' },
  { text:'take a bus', zh:'搭公車' },
  { text:'walk to school', zh:'走路去上學' },
  { text:'have science class', zh:'上自然課' },
  { text:'eat in the classroom', zh:'在教室吃飯' },
  { text:'do my homework', zh:'寫作業' },
  { text:'play basketball', zh:'打籃球' },
  { text:'read at the library', zh:'在圖書館閱讀' },
  { text:'go to bed on time', zh:'準時睡覺' },
  { text:'clean the room', zh:'打掃房間' },
  { text:'prepare for the test', zh:'準備測驗' }
];

const EN_G5_PHRASES_OUTDOOR = [
  { text:'on Sunday morning', zh:'在星期日早上' },
  { text:'in the afternoon', zh:'在下午' },
  { text:'take a walk', zh:'散步' },
  { text:'ride a bicycle', zh:'騎自行車' },
  { text:'wear a warm jacket', zh:'穿保暖外套' },
  { text:'bring an umbrella', zh:'帶雨傘' },
  { text:'watch the dark clouds', zh:'觀察烏雲' },
  { text:'visit the bookstore', zh:'去書店' },
  { text:'by MRT or bus', zh:'搭捷運或公車' },
  { text:'wait at the station', zh:'在車站等待' },
  { text:'drink cold water', zh:'喝冷水' },
  { text:'play with our team', zh:'和隊友一起比賽' }
];

const EN_G5_SENT_TIME = [
  { text:'What time is it now?', zh:'現在幾點？' },
  { text:"It's seven thirty in the morning.", zh:'現在是早上七點半。' },
  { text:'Today is Wednesday, not Thursday.', zh:'今天是星期三，不是星期四。' },
  { text:'I always get up at six thirty.', zh:'我總是六點半起床。' },
  { text:'We have math and English on Monday.', zh:'我們星期一有數學和英語課。' },
  { text:'He usually finishes homework before dinner.', zh:'他通常在晚餐前完成作業。' },
  { text:'The library opens at eight o\'clock.', zh:'圖書館八點開門。' },
  { text:'Tomorrow is Saturday, so we can rest.', zh:'明天是星期六，所以我們可以休息。' },
  { text:'She practices typing for ten minutes every day.', zh:'她每天練習打字十分鐘。' },
  { text:'Time moves fast when we focus.', zh:'專注時，時間過得很快。' }
];

const EN_G5_SENT_WEATHER = [
  { text:"How's the weather today?", zh:'今天天氣如何？' },
  { text:"It's sunny and warm in the morning.", zh:'早上晴朗又溫暖。' },
  { text:"It's getting cloudy, so bring an umbrella.", zh:'天色變陰了，記得帶把傘。' },
  { text:'How do you go to school?', zh:'你怎麼去上學？' },
  { text:'I go to school by bus every morning.', zh:'我每天早上搭公車上學。' },
  { text:'My brother rides a bike to the park.', zh:'我哥哥騎腳踏車去公園。' },
  { text:'We can take the MRT to the museum.', zh:'我們可以搭捷運去博物館。' },
  { text:'Winter is cold and windy in the north.', zh:'北部的冬天又冷又多風。' },
  { text:'Summer afternoons are often hot and rainy.', zh:'夏天的午後常常又熱又會下雨。' },
  { text:'Please walk safely near the station.', zh:'在車站附近請注意行走安全。' }
];

const EN_G5_SENT_ING = [
  { text:'They are playing basketball on the court.', zh:'他們正在球場上打籃球。' },
  { text:'She is reading a science book in the library.', zh:'她正在圖書館讀自然書。' },
  { text:'Our team is practicing for the Friday match.', zh:'我們隊伍正在為星期五的比賽練習。' },
  { text:"We're preparing a poster for art class.", zh:'我們正在為美術課準備海報。' },
  { text:'He is writing notes in his notebook.', zh:'他正在筆記本上寫筆記。' },
  { text:"Don't run in the hallway.", zh:'不要在走廊奔跑。' },
  { text:'Please keep quiet in the library.', zh:'在圖書館請保持安靜。' },
  { text:'Students are waiting for the school bus.', zh:'學生們正在等校車。' },
  { text:'The wind is blowing through the trees.', zh:'風正吹過樹林。' },
  { text:'I am learning how to type without looking.', zh:'我正在學習如何盲打。' }
];

const EN_G5_PASSAGES = [
  {
    text:"On weekdays, I get up at six thirty in the morning. I brush my teeth, eat breakfast, and walk to the bus stop. My favorite subjects are science and PE. After school, I usually do my homework first, and then I play basketball or practice English typing for ten minutes.",
    zhSummary:'平日的一日作息：早起吃早餐、搭公車、最喜歡的科目與放學後安排。'
  },
  {
    text:"The weather in autumn is usually cool and comfortable. Last Saturday morning, the sky was clear and windy. My family took the MRT to a big park near the river. We rode bicycles along the path, drank warm tea, and watched the clouds change shape in the afternoon.",
    zhSummary:'涼爽的秋日週末：全家搭捷運到河濱公園騎車、喝茶與賞雲。'
  },
  {
    text:"Today is Friday, and our class is visiting the city library. Some students are looking for history books, while others are reading science magazines. Remember to keep quiet and take care of every book. If you want to borrow a book, just bring your card to the desk.",
    zhSummary:'週五班級參觀市立圖書館，提醒安靜閱讀、愛護書籍與借閱方式。'
  }
];

// ---------- 六年級（綜合）：過去式、情緒覺察、文化旅遊、數位素養與總挑戰 ----------
const EN_G6_PAST_VERBS = [
  { text:'went', zh:'去（go 過去式）' }, { text:'saw', zh:'看見（see 過去式）' },
  { text:'ate', zh:'吃（eat 過去式）' }, { text:'drank', zh:'喝（drink 過去式）' },
  { text:'bought', zh:'買（buy 過去式）' }, { text:'made', zh:'製作（make 過去式）' },
  { text:'took', zh:'拿／搭（take 過去式）' }, { text:'gave', zh:'給（give 過去式）' },
  { text:'got', zh:'得到（get 過去式）' }, { text:'wrote', zh:'寫（write 過去式）' },
  { text:'spoke', zh:'說（speak 過去式）' }, { text:'felt', zh:'感覺（feel 過去式）' },
  { text:'found', zh:'找到（find 過去式）' }, { text:'played', zh:'玩／打球（過去式）' },
  { text:'visited', zh:'拜訪；參觀（過去式）' }, { text:'studied', zh:'學習（過去式）' },
  { text:'listened', zh:'傾聽（過去式）' }, { text:'helped', zh:'幫助（過去式）' },
  { text:'tried', zh:'嘗試（過去式）' }, { text:'learned', zh:'學會（過去式）' }
];

const EN_G6_EMOTIONS = [
  { text:'calm', zh:'平靜的' }, { text:'proud', zh:'驕傲的' }, { text:'nervous', zh:'緊張的' },
  { text:'worried', zh:'擔心的' }, { text:'excited', zh:'興奮的' }, { text:'confused', zh:'困惑的' },
  { text:'lonely', zh:'孤單的' }, { text:'angry', zh:'生氣的' }, { text:'upset', zh:'難過／煩惱的' },
  { text:'afraid', zh:'害怕的' }, { text:'tired', zh:'疲累的' }, { text:'patient', zh:'有耐心的' },
  { text:'brave', zh:'勇敢的' }, { text:'honest', zh:'誠實的' }, { text:'kind', zh:'友善的' },
  { text:'helpful', zh:'樂於助人的' }, { text:'hopeful', zh:'充滿希望的' }, { text:'focused', zh:'專注的' },
  { text:'ready', zh:'準備好的' }, { text:'careful', zh:'細心的' }
];

const EN_G6_CULTURE_TRAVEL = [
  { text:'Taiwan', zh:'臺灣' }, { text:'island', zh:'島嶼' }, { text:'mountain', zh:'高山' },
  { text:'ocean', zh:'海洋' }, { text:'beach', zh:'海灘' }, { text:'river', zh:'河流' },
  { text:'forest', zh:'森林' }, { text:'festival', zh:'節慶' }, { text:'culture', zh:'文化' },
  { text:'night market', zh:'夜市' }, { text:'ticket', zh:'票券' }, { text:'camera', zh:'相機' },
  { text:'photo', zh:'照片' }, { text:'map', zh:'地圖' }, { text:'trip', zh:'旅行' },
  { text:'city', zh:'城市' }, { text:'bridge', zh:'橋梁' }, { text:'future', zh:'未來' },
  { text:'dream', zh:'夢想' }, { text:'goal', zh:'目標' }
];

const EN_G6_PHRASES_TRAVEL = [
  { text:'last weekend', zh:'上週末' },
  { text:'next summer', zh:'明年夏天' },
  { text:'visit a museum', zh:'參觀博物館' },
  { text:'take a photo', zh:'拍一張照片' },
  { text:'buy a train ticket', zh:'買火車票' },
  { text:'check the map', zh:'查看地圖' },
  { text:'climb the mountain', zh:'爬山' },
  { text:'walk along the river', zh:'沿著河邊走' },
  { text:'try local food', zh:'品嘗在地美食' },
  { text:'learn new skills', zh:'學習新技能' },
  { text:'work as a team', zh:'團隊合作' },
  { text:'make a clear plan', zh:'制定清楚的計畫' }
];

const EN_G6_PHRASES_SATIR = [
  { text:'take a deep breath', zh:'深呼吸' },
  { text:'stay calm', zh:'保持冷靜' },
  { text:'ask for help', zh:'尋求協助' },
  { text:'listen carefully', zh:'專心傾聽' },
  { text:'speak clearly', zh:'清楚表達' },
  { text:'check my feelings', zh:'覺察自己的感受' },
  { text:'try one more time', zh:'再試一次' },
  { text:'accept mistakes', zh:'接納錯誤' },
  { text:'respect each other', zh:'互相尊重' },
  { text:'feel proud of myself', zh:'為自己感到驕傲' },
  { text:'keep practicing', zh:'持續練習' },
  { text:'share my thoughts', zh:'分享我的想法' }
];

const EN_G6_SENT_PAST_FUTURE = [
  { text:'I visited the science museum last Sunday.', zh:'我上週日參觀了科學博物館。' },
  { text:'We bought train tickets and took many photos.', zh:'我們買了火車票，也拍了很多照片。' },
  { text:'She made a mistake, so she tried again.', zh:'她犯了一個錯，於是她再試了一次。' },
  { text:'He studied hard and improved his typing speed.', zh:'他努力練習，提升了打字速度。' },
  { text:'They worked together to finish the project.', zh:'他們合作完成了這份專題。' },
  { text:'We are going to climb the mountain next month.', zh:'我們下個月要去爬山。' },
  { text:'I am going to learn more English words this year.', zh:'我今年打算學更多英文單字。' },
  { text:'What did you do last weekend?', zh:'你上週末做了什麼？' },
  { text:'Are you ready for junior high school?', zh:'你準備好迎接國中了嗎？' },
  { text:'Every small step brings me closer to my goal.', zh:'每一小步都讓我更接近目標。' }
];

const EN_G6_SENT_TAIWAN = [
  { text:'Taiwan is a small island with high mountains.', zh:'臺灣是一座擁有高山的小島。' },
  { text:'You can see the blue ocean on the east coast.', zh:'在東海岸可以看見蔚藍的海洋。' },
  { text:'Many people visit night markets for local food.', zh:'許多人去夜市品嘗在地美食。' },
  { text:'Families get together during traditional festivals.', zh:'家人會在傳統節慶時團聚。' },
  { text:'Always take your trash home after a trip.', zh:'旅行結束後，記得把垃圾帶走。' },
  { text:'Protecting nature is a job for everyone.', zh:'保護自然環境是每個人的責任。' },
  { text:'The bridge connects two cities across the river.', zh:'這座橋跨越河流連接兩座城市。' },
  { text:'I want to explore more places in Taiwan.', zh:'我想探索臺灣更多地方。' },
  { text:'Did you take a camera on your trip?', zh:'你旅行時有帶相機嗎？' },
  { text:'Reading maps helps us plan safe journeys.', zh:'閱讀地圖能幫助我們規劃安全的旅程。' }
];

const EN_G6_SENT_DIGITAL = [
  { text:'Rest your eyes every 30 minutes.', zh:'每 30 分鐘讓眼睛休息一次。' },
  { text:"Don't share your password online.", zh:'不要在網路上分享你的密碼。' },
  { text:'Check the source before you share news.', zh:'分享新聞前先查證來源。' },
  { text:'Keep your back straight when you type.', zh:'打字時保持背部挺直。' },
  { text:'Use both hands on the home row keys.', zh:'把雙手放在基準鍵位置。' },
  { text:'Technology is a useful tool for learning.', zh:'科技是學習的實用工具。' },
  { text:'Be polite and respectful when writing messages.', zh:'傳訊息時要保持禮貌與尊重。' },
  { text:'Save your file often during group work.', zh:'小組作業時記得常常存檔。' },
  { text:'Accuracy matters more than speed at first.', zh:'一開始，正確率比速度更重要。' },
  { text:'Think carefully before you click a link.', zh:'點擊連結前要先仔細思考。' }
];

const EN_G6_PASSAGES_SATIR = [
  {
    text:"Before a big speech, my heart often beats fast and I feel nervous. In the past, I tried to hide that feeling. Now I take a deep breath and tell myself, \"It's okay to feel worried because I care about doing well.\" When I name my feelings calmly, I can focus on my voice and speak much more clearly.",
    zhSummary:'覺察上台前的緊張情緒，透過深呼吸與接納自我對話，讓表達更穩定清楚。'
  },
  {
    text:"Sometimes friends disagree during a group project. Instead of blaming each other, we can pause and ask, \"What do you think we need right now?\" Listening carefully helps us understand the ideas behind each opinion. Respect and honest communication always make teamwork stronger than shouting.",
    zhSummary:'團隊意見不合時，先停下來傾聽與提問，用尊重和誠實溝通強化合作。'
  },
  {
    text:"Mistakes are not the end of learning; they are clues for improvement. When I miss a word in typing class, I check which fingers moved too fast. I stay patient, slow down a little, and try one more time. Feeling proud of daily effort builds real confidence over time.",
    zhSummary:'把錯誤當作進步線索：檢查手指動作、保持耐心，肯定每天的努力。'
  }
];

const EN_G6_PASSAGES_FINAL = [
  {
    text:"Taiwan is a beautiful island with high mountains, green forests, and wide oceans. Last summer, my family took a train trip to the east coast. We walked along the beach, watched the sunrise, and visited a small museum about local culture. At night, we tried delicious food at the night market. I took many photos with my camera so I could remember that wonderful journey forever!",
    zhSummary:'回顧去年暑假搭火車去臺灣東海岸旅行：海邊日出、博物館與夜市美食。'
  },
  {
    text:"In our digital world, we read messages and watch videos every day. To be a smart learner, remember three simple rules: check your sources, protect your personal data, and rest your eyes every 30 minutes. Tools like typing tutors can help us build strong skills, but real wisdom comes from careful thinking, kindness, and steady practice.",
    zhSummary:'數位公民的三個簡單原則：查證來源、保護個資、適時護眼與穩定練習。'
  },
  {
    text:"As Grade Six students, we are getting ready for a new chapter in junior high school. Over the past few years, we learned how to read stories, work in teams, and type in both Chinese and English. Whenever you face a difficult challenge, ask yourself: \"What is one small step I can take today?\" Stay curious, stay brave, and keep moving forward toward your future goals!",
    zhSummary:'畢業展望：回顧國小所學（閱讀、合作與中英雙語打字），勇敢迎向國中新階段。'
  }
];

const EN_G5_STORY_LION = [
  {
    text:"An emperor's mom is sick. She dreams of a lion. The lion has its mouth open. It steps on stars. After, she feels better. The emperor looks for the lion. He says make lions. Someone makes the dream lion. Mom sees the open mouth lion. She gets better! The emperor is happy. He gives a prize to the maker. He names it Lion King. People put up open mouth lions. The lions bring luck.",
    zhSummary:'獅王故事：皇帝的母親病重，夢見踩在星星上的張口獅子後康復；從此人們掛起開口獅祈求好運。'
  }
];

const EN_G5_STORY_HILLS = [
  {
    text:"A grandpa and grandma are hungry. They dig holes and get rice. But they get greedy, and want to sell the rice. The holes are God's nose. God's nose is itchy and he sneezes hard! Rice shoots out. Grandpa and grandma have to run or the rice will sink them. God sneezes again and blows them far away. The rice stops flowing and becomes two hills. One is big, one is small.",
    zhSummary:'兩座山丘的傳說：飢餓的爺爺奶奶挖洞拿米卻變得貪心，原來洞是天神的鼻子，天神打噴嚏後米變成了兩座山丘。'
  }
];

const EN_G6_STORY_LION = [
  {
    text:"There is an emperor's mom. She is very sick. She dreams of a lion. The lion has its mouth open. It steps on stars. After the dream, she feels better. The emperor looks for the lion. He says make paper lions. Someone makes the lion from the dream. Mom sees the open mouth lion. She gets all better! The emperor is happy. He gives a prize to the person who makes the lion. He names it Lion King. From then on, people put up lions with \"WANG.\" The open mouth lions bring luck.",
    zhSummary:'開口獅（臺灣民間故事）：皇帝的母親夢見踏星的開口獅而病癒，從此人們製作寫著「王」字的開口獅祈求吉祥。'
  }
];

const EN_G6_STORY_HILLS = [
  {
    text:"There are a grandpa and grandma who are hungry. They ask for rice. A voice says: Dig holes. Rice will come out. They dig holes, and rice really comes out. They eat the rice. But they get greedy, and want to sell the rice. The holes are God's nose. God's nose gets very itchy! Suddenly, God sneezes hard! Rice shoots out. Grandpa and grandma have to run or the rice will sink them. God sneezes again and blows them away. The rice stops. It becomes two hills. One is big, one is small. This is how \"Er-Lun\" gets its name.",
    zhSummary:'二崙地名傳說：貪心的爺爺奶奶不停挖洞取米，驚動了天神打噴嚏，白米堆積成一大一小兩座山丘，成為「二崙」的由來。'
  }
];

// ---------- 課程總表（4 個年級群組、共 44 課）----------
const ELEM_EN_LESSONS = {
  // ===== 🌱 三年級（入門）：基礎詞彙、詞組、短句與短文 =====
  e3_1: {
    name:'1. 招呼與人物代名詞', desc:'教育部基礎人稱代名詞與校園人物詞彙，附中文意思與發音朗讀。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enWords', items: EN_G3_PRONOUNS
  },
  e3_2: {
    name:'2. 數字 0–20', desc:'熟練英文數字拼字，建議邊唸邊打建立聽音拼字感。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enWords', items: EN_G3_NUMBERS
  },
  e3_3: {
    name:'3. 顏色與基本形容詞', desc:'常見顏色與描述大小、高低、新舊的基礎形容詞。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enWords', items: EN_G3_COLORS_ADJ
  },
  e3_4: {
    name:'4. 文具與教室物品', desc:'練習 book、pencil、eraser、window 等每天看得到的教室單字。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enWords', items: EN_G3_CLASSROOM
  },
  e3_5: {
    name:'5. 常用動作動詞', desc:'go、read、write、listen 等最核心的動作單字。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enWords', items: EN_G3_VERBS
  },
  e3_6: {
    name:'6. 教室指令詞組', desc:'把動詞組成實用片語：open your book、clean the desk、wait in line…',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enPhrases', items: EN_G3_PHRASES_CMD
  },
  e3_7: {
    name:'7. 物品與位置詞組', desc:'搭配數量、顏色與位置介系詞（in / on / under）練習詞組連打。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enPhrases', items: EN_G3_PHRASES_OBJ
  },
  e3_8: {
    name:'8. 問候與自我介紹短句', desc:'開始練習完整英文短句（三年級預設大小寫寬鬆，也可切換嚴格 Shift 模式）。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enSentences', items: EN_G3_SENT_INTRO
  },
  e3_9: {
    name:'9. 疑問與教室問答', desc:'練習 What / Who / Is / Where 開頭的問句與簡答。',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enSentences', items: EN_G3_SENT_QA
  },
  e3_10: {
    name:'10. 三年級綜合短文', desc:'3 篇校園生活與自我介紹短文，挑戰完整段落打字！',
    level:'beginner', grade:3, group:'🌱 三年級（入門）', type:'enPassage', passages: EN_G3_PASSAGES
  },

  // ===== 🌿 四年級（基礎）：家庭、身體、食物、動物與縮寫 =====
  e4_1: {
    name:'11. 家庭成員與職業', desc:'家庭稱呼與常見職業（doctor、nurse、cook、driver、farmer…）。',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enWords', items: EN_G4_FAMILY_JOBS
  },
  e4_2: {
    name:'12. 身體部位與服飾', desc:'熟練常見身體部位與衣物單字（含 glasses、shoes 等複數形）。',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enWords', items: EN_G4_BODY_CLOTHES
  },
  e4_3: {
    name:'13. 食物、水果與飲料', desc:'日常三餐、水果與飲料詞彙（注意 breakfast、sandwich 拼字）。',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enWords', items: EN_G4_FOOD
  },
  e4_4: {
    name:'14. 動物與自然名詞', desc:'常見寵物、動物園動物與自然景物單字。',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enWords', items: EN_G4_ANIMALS_NATURE
  },
  e4_5: {
    name:'15. 整十數字與位置詞組', desc:'thirty ～ hundred 搭配 next to、behind、in front of 等位置表達。',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enPhrases', items: EN_G4_PHRASES_NUM_POS
  },
  e4_6: {
    name:'16. 飲食與生活詞組', desc:'a cup of tea、a bowl of rice、drink more water 等實用飲食詞組。',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enPhrases', items: EN_G4_PHRASES_FOOD
  },
  e4_7: {
    name:'17. 家庭與日常描述短句', desc:'四年級起預設開啟 Shift 嚴格大小寫，同步練好大寫指法！',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enSentences', items: EN_G4_SENT_DESC
  },
  e4_8: {
    name:'18. 縮寫與撇號句型', desc:"練習撇號 ' 輸入：I'm、don't、doesn't、It's、They're。",
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enSentences', items: EN_G4_SENT_CONTR
  },
  e4_9: {
    name:'19. 情緒與能力表達短句', desc:'結合自我覺察與 can 句型，用英文清楚說出感受與需要。',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enSentences', items: EN_G4_SENT_FEEL
  },
  e4_10: {
    name:'20. 四年級綜合短文', desc:'3 篇家庭、農場參訪與晚餐習慣短文，用影子賽跑挑戰自己！',
    level:'beginner', grade:4, group:'🌿 四年級（基礎）', type:'enPassage', passages: EN_G4_PASSAGES
  },

  // ===== 🌳 五年級（進階）：時間、天氣、科目、地點與交通 =====
  e5_1: {
    name:'21. 星期與時間詞彙', desc:'Monday ～ Sunday 記得字首大寫，並熟練頻率副詞 always / usually。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enWords', items: EN_G5_TIME_DAYS
  },
  e5_2: {
    name:'22. 天氣與四季', desc:'四季與常見天氣形容詞（sunny、rainy、cloudy、windy…）。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enWords', items: EN_G5_WEATHER_SEASONS
  },
  e5_3: {
    name:'23. 學校科目與運動', desc:'學科名稱、作業測驗與球類運動（注意 badminton、practice）。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enWords', items: EN_G5_SUBJECTS_SPORTS
  },
  e5_4: {
    name:'24. 地點與交通工具', desc:'社區常見場所與交通方式（含 post office、MRT）。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enWords', items: EN_G5_PLACES_TRANS
  },
  e5_5: {
    name:'25. 日常作息詞組', desc:'get up early、do my homework、go to bed on time 等常用片語。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enPhrases', items: EN_G5_PHRASES_ROUTINE
  },
  e5_6: {
    name:'26. 戶外活動與天氣詞組', desc:'介系詞時間片語搭配外出與天氣應變動作。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enPhrases', items: EN_G5_PHRASES_OUTDOOR
  },
  e5_7: {
    name:'27. 時間與頻率短句', desc:'問時間、表達作息與星期安排的完整英文句型。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enSentences', items: EN_G5_SENT_TIME
  },
  e5_8: {
    name:'28. 天氣與交通問答', desc:"練習 How's the weather? 與 by bus / by MRT 交通問答。",
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enSentences', items: EN_G5_SENT_WEATHER
  },
  e5_9: {
    name:'29. 現在進行式與校園規範', desc:'熟練 be + V-ing 句型與校園常用提醒句。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enSentences', items: EN_G5_SENT_ING
  },
  e5_10: {
    name:'30. 五年級綜合短文', desc:'3 篇作息、秋日出遊與圖書館參訪短文，練習流暢英文輸入。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enPassage', passages: EN_G5_PASSAGES
  },
  e5_lion: {
    name:'31. 故事：The Lion King', desc:'開口獅傳說（五年級版）：練習完整英文短篇故事閱讀與打字。',
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enPassage', passages: EN_G5_STORY_LION
  },
  e5_hills: {
    name:'32. 故事：The Two Hills', desc:"二崙傳說（五年級版）：含撇號 ' 與驚嘆號 ! 的英文短篇故事。",
    level:'advanced', grade:5, group:'🌳 五年級（進階）', type:'enPassage', passages: EN_G5_STORY_HILLS
  },

  // ===== 🏆 六年級（綜合）：過去式、情緒覺察、臺灣文化與數位素養 =====
  e6_1: {
    name:'33. 常用動詞過去式', desc:'不規則與規則過去式（went、saw、bought、visited、studied…）。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enWords', items: EN_G6_PAST_VERBS
  },
  e6_2: {
    name:'34. 情緒與自我覺察詞彙', desc:'calm、proud、nervous、confused、patient 等實用的情緒與特質單字。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enWords', items: EN_G6_EMOTIONS
  },
  e6_3: {
    name:'35. 旅遊、文化與未來', desc:'從 Taiwan、mountain、festival 到 future、dream、goal。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enWords', items: EN_G6_CULTURE_TRAVEL
  },
  e6_4: {
    name:'36. 旅遊規劃與團隊詞組', desc:'last weekend、visit a museum、work as a team、make a clear plan…',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enPhrases', items: EN_G6_PHRASES_TRAVEL
  },
  e6_5: {
    name:'37. 自我覺察與溝通詞組', desc:'take a deep breath、stay calm、ask for help、respect each other…',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enPhrases', items: EN_G6_PHRASES_SATIR
  },
  e6_6: {
    name:'38. 過去式與未來計畫短句', desc:'比較過去經驗與 be going to 未來目標的表達方式。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enSentences', items: EN_G6_SENT_PAST_FUTURE
  },
  e6_7: {
    name:'39. 臺灣與生活情境短句', desc:'用英文介紹臺灣山海、夜市美食、節慶與環境保護。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enSentences', items: EN_G6_SENT_TAIWAN
  },
  e6_8: {
    name:'40. 數位習慣與健康短句', desc:'結合護眼、密碼安全、查證訊息與正確打字姿勢的實用短句。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enSentences', items: EN_G6_SENT_DIGITAL
  },
  e6_9: {
    name:'41. 自我對話與人際短文', desc:'3 篇結合薩提爾覺察、團隊溝通與接納錯誤的英文短文（含引號）。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enPassage', passages: EN_G6_PASSAGES_SATIR
  },
  e6_10: {
    name:'42. 六年級畢業英語總挑戰', desc:'3 篇綜合長文（含大寫、縮寫、數字、冒號與引號），挑戰最佳紀錄！',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enPassage', passages: EN_G6_PASSAGES_FINAL
  },
  e6_lion: {
    name:'43. 故事：The Open-Mouth Lion', desc:'開口獅傳說（六年級版）：含撇號、大寫引號 "WANG." 的完整故事。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enPassage', passages: EN_G6_STORY_LION
  },
  e6_hills: {
    name:'44. 故事：The Story of Two Hills', desc:'二崙地名傳說（六年級版）：含冒號、撇號與引號 "Er-Lun" 的完整故事。',
    level:'advanced', grade:6, group:'🏆 六年級（綜合）', type:'enPassage', passages: EN_G6_STORY_HILLS
  }
};
