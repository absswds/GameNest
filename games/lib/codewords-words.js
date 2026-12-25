// games/lib/codewords-words.js — words of Code Contact with the ideas behind them.
// Bots give an idea as their clue and pick the words that belong to it, so every word needs a few.
// Written for this game. One line per word: zh | en | ideas.

const { BANKS, entry } = require('./word-langs');

const TAGS = {
  animal: ['动物', 'animal'], sea: ['海洋', 'ocean'], fly: ['会飞', 'flying'], food: ['能吃', 'edible'], sweet: ['甜甜的', 'sweet'],
  fruit: ['果子', 'fruit'], drink: ['能喝', 'drink'], hot: ['很烫', 'hot'], cold: ['很冷', 'cold'], red: ['红色', 'red'],
  yellow: ['黄色', 'yellow'], green: ['绿色', 'green'], white: ['白色', 'white'], black: ['黑色', 'black'], round: ['圆形', 'round'],
  long: ['长条', 'long'], sharp: ['尖尖的', 'sharp'], kitchen: ['厨房', 'cooking'], school: ['上学', 'school'], doctor: ['看病', 'medicine'],
  sport: ['体育', 'sport'], music: ['音乐', 'music'], travel: ['旅行', 'travel'], ride: ['交通', 'transport'], night: ['夜晚', 'night'],
  space: ['太空', 'space'], weather: ['天气', 'weather'], plant: ['植物', 'plant'], money: ['值钱', 'money'], job: ['职业', 'job'],
  body: ['身体', 'body'], wear: ['穿戴', 'clothing'], home: ['家具', 'household'], power: ['用电', 'electric'], paper: ['纸做的', 'paper'],
  glass: ['透明', 'transparent'], metal: ['金属', 'metal'], wood: ['木头', 'wooden'], wet: ['湿的', 'wet'], war: ['战争', 'war'],
  old: ['古代', 'ancient'], royal: ['皇室', 'royal'], magic: ['魔法', 'magic'], scary: ['可怕', 'scary'], fast: ['飞快', 'fast'],
  slow: ['慢吞吞', 'slow'], big: ['巨大', 'huge'], small: ['很小', 'tiny'], party: ['庆祝', 'celebration'], love: ['爱情', 'romance'],
  kids: ['小朋友', 'children'], film: ['银幕', 'cinema'], net: ['上网', 'online'], farm: ['农村', 'countryside'], sand: ['沙子', 'sand'],
  summer: ['夏天', 'summer'], winter: ['冬天', 'winter'], bright: ['发光', 'glowing'], loud: ['很吵', 'loud'], place: ['地点', 'location'],
  tool: ['工具', 'tool'], danger: ['危险', 'danger'], secret: ['秘密', 'secret'], crime: ['犯罪', 'crime'], time: ['时间', 'time'],
  smell: ['有气味', 'smell'], soft: ['软软的', 'soft'], write: ['写字', 'writing'], high: ['高处', 'height'], china: ['中国风', 'chinese'],
};

const LINES = `
苹果|apple|fruit food sweet red round
香蕉|banana|fruit food sweet yellow long
西瓜|watermelon|fruit food summer green round big
草莓|strawberry|fruit food sweet red small
葡萄|grape|fruit food sweet round small
柠檬|lemon|fruit food yellow smell
樱桃|cherry|fruit food red small round
菠萝|pineapple|fruit food yellow sharp
椰子|coconut|fruit food drink summer round
辣椒|chilli|food red hot plant
番茄|tomato|food red round plant
胡萝卜|carrot|food long plant farm
土豆|potato|food farm plant round
玉米|corn|food yellow farm plant
蘑菇|mushroom|food plant danger small
面包|bread|food kitchen soft smell
蛋糕|cake|food sweet party soft
巧克力|chocolate|food sweet love black
饼干|biscuit|food sweet round kids
冰淇淋|ice cream|food sweet cold summer kids
糖果|candy|food sweet kids small
月饼|mooncake|food sweet round party china
饺子|dumpling|food china party kitchen
面条|noodles|food long kitchen china
汉堡|burger|food round
披萨|pizza|food round hot kitchen
鸡蛋|egg|food farm white kitchen round
牛奶|milk|drink white farm
咖啡|coffee|drink hot black smell
茶壶|teapot|drink hot china kitchen home
啤酒|beer|drink party yellow cold
蜂蜜|honey|food sweet yellow
盐|salt|food white kitchen sea
火锅|hotpot|food hot china winter
筷子|chopsticks|kitchen wood long china
菜刀|cleaver|kitchen sharp metal danger tool
冰箱|fridge|kitchen cold power home big
烤箱|oven|kitchen hot power home
锅|wok|kitchen metal hot round
勺子|spoon|kitchen metal small
老虎|tiger|animal danger scary yellow
狮子|lion|animal danger royal yellow
大象|elephant|animal big slow
长颈鹿|giraffe|animal high long yellow
熊猫|panda|animal black white china
猴子|monkey|animal fast high
兔子|rabbit|animal white fast small soft
乌龟|turtle|animal slow sea green
蛇|snake|animal long scary danger
狼|wolf|animal night scary danger
狐狸|fox|animal red
猫|cat|animal soft night home
狗|dog|animal home loud
老鼠|mouse|animal small scary
马|horse|animal fast farm ride
奶牛|cow|animal farm black white big
猪|pig|animal farm food
公鸡|rooster|animal farm loud time
鸭子|duck|animal farm wet yellow
绵羊|sheep|animal farm white soft
骆驼|camel|animal sand ride slow
企鹅|penguin|animal cold black white
北极熊|polar bear|animal cold white danger big
鲸鱼|whale|animal sea big
鲨鱼|shark|animal sea danger scary sharp
章鱼|octopus|animal sea soft food
螃蟹|crab|animal sea sand food red
海豚|dolphin|animal sea fast
金鱼|goldfish|animal wet small red home
青蛙|frog|animal wet green loud
蝴蝶|butterfly|animal fly small
蜜蜂|bee|animal fly small yellow sweet
蚊子|mosquito|animal fly small summer night
蜘蛛|spider|animal scary small black net
老鹰|eagle|animal fly high sharp
猫头鹰|owl|animal fly night
蝙蝠|bat|animal fly night black scary
恐龙|dinosaur|animal old big scary
龙|dragon|magic fly china royal scary
独角兽|unicorn|animal magic sharp kids
飞机|plane|fly ride travel fast high
直升机|helicopter|fly ride loud high
火箭|rocket|fly space fast hot
气球|balloon|fly party round kids
风筝|kite|fly kids high china
火车|train|ride travel long fast
地铁|subway|ride fast long power
自行车|bicycle|ride sport metal
摩托车|motorbike|ride fast loud danger
出租车|taxi|ride travel money yellow
轮船|ship|ride travel sea big
潜水艇|submarine|ride sea war secret
坦克|tank|ride war metal slow danger
救护车|ambulance|ride doctor loud fast white
消防车|fire engine|ride red loud hot
红绿灯|traffic light|ride red green bright
护照|passport|travel paper
行李箱|suitcase|travel big
地图|map|travel paper place
酒店|hotel|travel place night money
沙滩|beach|travel summer sand sea place
帐篷|tent|travel night
相机|camera|travel power film
指南针|compass|travel tool old small
月亮|moon|space night round bright high
太阳|sun|space hot bright yellow round summer
星星|star|space night bright high
地球|earth|space round big
外星人|alien|space scary green film
宇航员|astronaut|space job high
机器人|robot|metal power film
雪人|snowman|winter cold white round kids
雨伞|umbrella|weather wet tool
彩虹|rainbow|weather bright high
闪电|lightning|weather bright danger fast power
台风|typhoon|weather danger loud
雾|fog|weather white wet
冰山|iceberg|cold sea big danger white
火山|volcano|hot danger high red
瀑布|waterfall|wet loud high
沙漠|desert|sand hot place
森林|forest|plant green place big
仙人掌|cactus|plant sand sharp green
玫瑰|rose|plant love red sharp smell
向日葵|sunflower|plant yellow summer
竹子|bamboo|plant green long china
圣诞树|christmas tree|plant winter party green bright
医生|doctor|job doctor white
护士|nurse|job doctor white
警察|police officer|job crime
小偷|thief|crime night secret fast
侦探|detective|job crime secret
间谍|spy|job secret war
律师|lawyer|job crime money
老师|teacher|job school
厨师|chef|job kitchen white
农民|farmer|job farm
消防员|firefighter|job hot danger
飞行员|pilot|job fly
演员|actor|job film
魔术师|magician|job magic party secret
小丑|clown|job party scary kids
国王|king|royal old
公主|princess|royal love kids
骑士|knight|royal war old metal
忍者|ninja|secret night black fast
海盗|pirate|sea crime old
巫婆|witch|magic scary fly black
鬼|ghost|scary night white
僵尸|zombie|scary slow film
吸血鬼|vampire|scary night red
皇冠|crown|royal money wear
宝剑|sword|war old sharp metal long
城堡|castle|royal old place big
金字塔|pyramid|old sand big
长城|great wall|old china long war big
灯笼|lantern|china bright red party
鞭炮|firecracker|china loud party red danger
烟花|fireworks|party bright night loud high
红包|red envelope|china money red party paper
生日|birthday|party time
婚礼|wedding|party love white
戒指|ring|love money round small wear metal
情书|love letter|love paper secret write
钻石|diamond|money bright love glass
金牌|gold medal|sport money metal round
银行|bank|money place
钱包|wallet|money small
保险箱|safe|money secret metal
彩票|lottery ticket|money paper
足球|football|sport round
篮球|basketball|sport round high
乒乓球|ping pong|sport small round china fast
游泳|swimming|sport wet summer
滑雪|skiing|sport winter cold fast
拳击|boxing|sport danger
瑜伽|yoga|sport soft slow
马拉松|marathon|sport long
钢琴|piano|music black white big
吉他|guitar|music wood
鼓|drum|music loud round
麦克风|microphone|music loud power
耳机|headphones|music power wear
铅笔|pencil|write school wood long
橡皮|eraser|school soft small write
黑板|blackboard|school write black
书包|schoolbag|school kids
字典|dictionary|school paper write
考试|exam|school scary paper time
日记|diary|write secret paper
邮票|stamp|paper small travel
报纸|newspaper|paper black write
键盘|keyboard|power net write
手机|phone|power net small
电脑|computer|power net
密码|password|secret net
病毒|virus|doctor net small danger
电视|television|power home film
空调|air conditioner|power cold summer home
灯泡|light bulb|power bright glass
蜡烛|candle|hot bright party love
沙发|sofa|home soft
床|bed|home soft night
枕头|pillow|home soft night white
镜子|mirror|home glass
窗户|window|home glass
楼梯|stairs|home high wood
钥匙|key|home metal small secret
闹钟|alarm clock|time loud home
手表|watch|time wear small
日历|calendar|time paper
沙漏|hourglass|time sand glass old
牙刷|toothbrush|home small tool
肥皂|soap|wet smell home
马桶|toilet|home smell white wet
毛巾|towel|soft wet home
锤子|hammer|tool metal loud
剪刀|scissors|tool sharp metal
梯子|ladder|tool high wood
针|needle|sharp small doctor metal tool
绳子|rope|long tool
炸弹|bomb|danger war loud
面具|mask|wear secret party
眼镜|glasses|wear glass
帽子|hat|wear round
围巾|scarf|wear winter soft long
手套|glove|wear winter soft
高跟鞋|high heels|wear high loud
领带|tie|wear long job
牛仔裤|jeans|wear
眼睛|eye|body round wet
牙齿|tooth|body white sharp
心脏|heart|body love red doctor
骨头|bone|body white
胡子|beard|body
血|blood|body red doctor scary
药片|pill|doctor small round
电影院|cinema|film place night
游乐场|amusement park|kids place loud
动物园|zoo|place kids
图书馆|library|place school paper
超市|supermarket|place food money
医院|hospital|place doctor white
监狱|prison|place crime
积木|toy bricks|kids small wood
秋千|swing|kids high
玩具熊|teddy bear|kids soft
`;

const WORDS = LINES.trim().split('\n').map((line) => {
  const [zh, en, tags] = line.split('|');
  return { zh, en, tags: tags.split(' ') };
});

// The word on the card, and the name of an idea, in the room's language ('zh', 'en' or one of word-langs)
const wordIn = (w, lang) => (BANKS[lang] ? entry(BANKS[lang].codewords[w.en]).word : w[lang]);
const tagIn = (id, lang) => (BANKS[lang] ? BANKS[lang].tags[id] : TAGS[id][lang === 'en' ? 1 : 0]);

module.exports = { WORDS, TAGS, wordIn, tagIn };
