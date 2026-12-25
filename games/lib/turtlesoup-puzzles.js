// Mystery Soup (海龟汤) puzzle bank — 36 puzzles (12 easy, 12 normal, 12 hard), ZH & EN.
// All texts are our own; a few retell folk riddles and folk tales that have been told for generations
// (ts_01, ts_02, ts_11, ts_12, ts_13, ts_21, ts_23, ts_31, ts_32, ts_33, ts_36).
//
// What every puzzle here has to do (keep it up when adding one):
// - the soup is short, reads like a small story and holds one thing that does not add up;
// - the truth turns over ONE assumption the reader made without noticing, and then every detail fits;
// - never a mere label (it was a dog, it was a library); somebody has a reason for what they do;
// - easy: one step. normal: one step plus a motive or a bit of knowledge. hard: two steps.
// - suitable for a family table: no gore, no suicide.
// Zero apostrophes, double quotes, or backticks.

const RAW_PUZZLES = [
  // ---- easy ----
  {
    id: 'ts_01',
    level: 'easy',
    zh: {
      title: '一杯水',
      soup: '女孩冲进便利店，比划着要一杯水。店员看了她一眼，忽然拍桌子大吼一声。女孩愣了几秒，笑着说了声谢谢，水没喝就走了。',
      truth: '女孩一直打嗝，难受得说不出整句话，想喝水压一压。店员听出来了，故意吓她一跳，这是止嗝的老办法。她被吓得不打嗝了，水也就不用喝了。',
      keys: ['女孩在不停地打嗝', '店员是故意吓她的', '吓一跳之后嗝就停了'],
      hints: ['她要水，并不是因为口渴。', '店员这一吼是在帮她的忙。'],
    },
    en: {
      title: 'A Glass of Water',
      soup: 'A girl rushes into a shop and gestures for a glass of water. The clerk looks at her, then slams the counter and shouts. She freezes, smiles, says thank you, and leaves without the water.',
      truth: 'The girl had hiccups so bad she could hardly speak and hoped water would stop them. The clerk noticed and gave her a fright on purpose, an old cure for hiccups. It worked, so she no longer needed the water.',
      keys: ['The girl had hiccups', 'The clerk scared her on purpose', 'The fright stopped the hiccups'],
      hints: ['She did not want the water because she was thirsty.', 'The shout was meant to help her.'],
    },
  },
  {
    id: 'ts_02',
    level: 'easy',
    zh: {
      title: '只坐到六楼',
      soup: '小宇家住十楼。他每天坐电梯下楼上学，放学却只坐到六楼，再自己爬四层回家。只有下雨天，他才会一路坐到十楼。',
      truth: '小宇才上一年级，个子矮，伸直手也只够得到六楼的按钮。下楼按一楼没问题。下雨天他带着长柄伞，可以用伞尖按到十楼。',
      keys: ['小宇个子矮，按不到十楼', '他最高只够得到六楼的按钮', '下雨天用雨伞去按按钮'],
      hints: ['电梯没有坏，他也不想锻炼身体。', '想想下雨天他手里会多出什么。'],
    },
    en: {
      title: 'Only to the Sixth Floor',
      soup: 'Leo lives on the tenth floor. He takes the lift down to school every day, but coming home he rides only to the sixth and climbs the rest. Only on rainy days does he ride all the way up.',
      truth: 'Leo is in first grade and can only reach the button for the sixth floor. Going down is easy because that button is low. On rainy days he carries a long umbrella and presses ten with its tip.',
      keys: ['Leo is too short to press ten', 'Six is the highest button he can reach', 'On rainy days he uses his umbrella'],
      hints: ['The lift works fine and he is not exercising.', 'What does he carry only on rainy days?'],
    },
  },
  {
    id: 'ts_03',
    level: 'easy',
    zh: {
      title: '没人接的电话',
      soup: '这一天，小雅给所有朋友打电话都没人接。她难过地回到家，屋里一片漆黑，却听见黑暗中有很多人在憋着气。灯一亮，她哭了。',
      truth: '那天是小雅的生日。朋友们怕说漏嘴，约好谁都不接电话，提前躲进她家准备惊喜。她以为大家都忘了，灯亮时看到满屋的人和蛋糕，感动哭了。',
      keys: ['那天是小雅的生日', '朋友们故意不接电话', '他们躲在她家里准备惊喜'],
      hints: ['屋里的人她全都认识。', '她哭不是因为害怕。'],
    },
    en: {
      title: 'Nobody Picks Up',
      soup: 'All day long Maya called her friends and nobody picked up. She came home sad to a pitch-dark flat and heard many people holding their breath. When the light went on, she cried.',
      truth: 'It was her birthday. Her friends were afraid to give the secret away, agreed not to answer, and hid in her flat. She thought they had all forgotten, so the cake and the crowd moved her to tears.',
      keys: ['It was her birthday', 'Her friends ignored the calls on purpose', 'They were hiding to surprise her'],
      hints: ['She knew everybody in the room.', 'She did not cry out of fear.'],
    },
  },
  {
    id: 'ts_04',
    level: 'easy',
    zh: {
      title: '谁也不许坐',
      soup: '每年除夕，奶奶都多摆一副碗筷，谁也不许坐那个位子。今年，一个我没见过的大胡子男人一屁股坐了下去，奶奶却哭着给他夹菜。',
      truth: '那是我叔叔的位子。他在南极科考站工作，好几年没能回家过年，我出生后就没见过他。奶奶年年给他留着碗筷，今年他终于回来了。',
      keys: ['大胡子男人是奶奶的儿子', '他在很远的地方工作，多年没回家', '那副碗筷一直是留给他的'],
      hints: ['位子是留给一个活着的人的。', '我没见过他，不代表奶奶不认识他。'],
    },
    en: {
      title: 'Nobody Sits There',
      soup: 'Every New Year Grandma sets one extra place, and nobody may sit there. This year a bearded man I had never seen simply sat down in it, and Grandma wept and filled his plate.',
      truth: 'The place was kept for my uncle. He works at a research station in Antarctica and had not been home for years, so I had never met him. Grandma set his place every year, and this year he finally came.',
      keys: ['The bearded man is her son', 'He worked far away for years', 'The extra place was always his'],
      hints: ['The place was kept for somebody alive.', 'I did not know him, but Grandma did.'],
    },
  },
  {
    id: 'ts_05',
    level: 'easy',
    zh: {
      title: '一分钟的电影',
      soup: '电影快散场时，别人都起身往外走，小雨才拿着票走进放映厅。她只看了一分钟就离开了，走的时候又哭又笑。',
      truth: '小雨是这部动画片的画师，这是她第一次参与的电影。她专门来看片尾字幕，在长长的名单里找到了自己的名字。',
      keys: ['她是来看片尾字幕的', '她参与制作了这部电影', '字幕里第一次有她的名字'],
      hints: ['她没有迟到，是算好时间来的。', '电影的剧情她早就知道了。'],
    },
    en: {
      title: 'One Minute of Film',
      soup: 'The film was ending and people were getting up when Rain walked in with her ticket. She watched for one minute and left, laughing and crying at once.',
      truth: 'Rain was one of the artists who drew this cartoon, her very first film. She came only for the closing credits and found her own name in the long list.',
      keys: ['She came for the closing credits', 'She helped to make the film', 'Her name was on screen for the first time'],
      hints: ['She was not late, she had planned the time.', 'She already knew the whole story.'],
    },
  },
  {
    id: 'ts_06',
    level: 'easy',
    zh: {
      title: '总是坏的电视',
      soup: '爷爷的电视每个周六都会坏，每次打电话叫小凯来修，都只是插头松了。这个周六电话没响，小凯反而脸色一变，跑着冲出了门。',
      truth: '插头是爷爷自己拔的，他想孙子又不好意思说，只能拿电视当借口。小凯早就知道，从没戳穿。这次电话没响，他担心爷爷出了事，赶紧去看。',
      keys: ['插头是爷爷自己拔掉的', '爷爷只是想见孙子', '没来电话说明爷爷可能出事了'],
      hints: ['电视从来没有真的坏过。', '小凯心里一直明白是怎么回事。'],
    },
    en: {
      title: 'The Broken TV',
      soup: 'Grandpa calls every Saturday because his TV is broken, and Kai always finds just a loose plug. This Saturday the phone stayed silent, and Kai turned pale and ran out of the door.',
      truth: 'Grandpa pulled the plug himself. He missed his grandson and was too shy to say so. Kai had known for a long time and never told. With no call this week, he feared that something had happened to Grandpa.',
      keys: ['Grandpa pulled the plug himself', 'He only wanted to see his grandson', 'No call meant he might be in trouble'],
      hints: ['The TV was never really broken.', 'Kai had understood long ago.'],
    },
  },
  {
    id: 'ts_07',
    level: 'easy',
    zh: {
      title: '没有声音的歌',
      soup: '歌唱比赛上，一个女孩站在台上三分钟，没有发出一点声音。表演结束，全场没有一个人拍手，她却高兴得哭了。',
      truth: '女孩是聋人，用手语「唱」完了整首歌。观众知道她听不见掌声，就一起举起双手摇动，这是手语里的鼓掌。',
      keys: ['女孩听不见声音', '她用手语表演了一首歌', '观众用举手摇动代替拍手'],
      hints: ['她的表演非常成功。', '观众没拍手，是在替她着想。'],
    },
    en: {
      title: 'A Song Without Sound',
      soup: 'At a singing contest a girl stood on stage for three minutes and made no sound at all. When she finished nobody clapped, and yet she wept with joy.',
      truth: 'The girl is deaf and performed the whole song in sign language. The audience knew she could not hear clapping, so everyone raised both hands and waved them, which is applause in sign language.',
      keys: ['The girl cannot hear', 'She performed the song in sign language', 'The audience waved their hands instead of clapping'],
      hints: ['Her performance was a great success.', 'Not clapping was a kindness.'],
    },
  },
  {
    id: 'ts_08',
    level: 'easy',
    zh: {
      title: '只有来的脚印',
      soup: '圣诞节清早，雪地上有一串大脚印从路口走到家门前，没有离开的脚印。屋里却找不到外人。弟弟乐坏了，姐姐偷偷看了爸爸一眼。',
      truth: '天没亮时，爸爸穿着大靴子从家门口倒着走到路口，再从扫过雪的后院回屋。弟弟以为圣诞老人来过，又从烟囱飞走了，姐姐猜到是爸爸干的。',
      keys: ['脚印是爸爸留下的', '他是倒着走出去的', '想让弟弟相信圣诞老人来过'],
      hints: ['脚印的方向会骗人。', '想想这一天是什么日子。'],
    },
    en: {
      title: 'Footprints One Way',
      soup: 'On Christmas morning big footprints led through the snow to our door, and none led away. No stranger was in the house. My brother was thrilled, and my sister glanced at Dad.',
      truth: 'Before dawn Dad put on big boots, walked backwards from the door to the road, and came home through the swept back yard. My brother believed that Santa had come and flown off. My sister guessed who it was.',
      keys: ['Dad made the footprints', 'He walked backwards', 'He wanted the boy to believe in Santa'],
      hints: ['Footprints can lie about direction.', 'Think about what day it is.'],
    },
  },
  {
    id: 'ts_09',
    level: 'easy',
    zh: {
      title: '空车报站',
      soup: '末班车上一个乘客也没有，司机却每到一站就停车开门，大声报站名，还对着空车厢说：「慢慢来，小心台阶。」',
      truth: '明天起，盲校的孩子们要第一次自己坐这路车上学。车上的报站喇叭坏了，司机趁末班车没人，一站一站练习怎么报站和提醒。',
      keys: ['司机在练习报站', '明天会有看不见的孩子来坐车', '他想让孩子们听清楚、走得稳'],
      hints: ['他清楚车上没有人。', '他是为明天的乘客做准备。'],
    },
    en: {
      title: 'Calling Stops to Nobody',
      soup: 'The last bus was empty, yet the driver stopped at every stop, opened the door, called out the name, and told the empty seats: take your time, mind the step.',
      truth: 'From tomorrow, children from the school for the blind will ride this bus on their own for the first time. The speaker is broken, so the driver used the empty bus to practise calling the stops.',
      keys: ['The driver was practising', 'Blind children will ride tomorrow', 'He wants them to hear and step safely'],
      hints: ['He knew that the bus was empty.', 'He was getting ready for tomorrow.'],
    },
  },
  {
    id: 'ts_10',
    level: 'easy',
    zh: {
      title: '相册里少了谁',
      soup: '小芸翻遍家里二十年的相册，每次旅行都没有妈妈。她正要去问爸爸，忽然在一张照片的玻璃窗上看见了什么，抱着相册哭了。',
      truth: '每次旅行妈妈都在，只是照片全是她拍的。那扇玻璃窗上映出了她举着相机的样子，是二十年里她唯一一次入镜。',
      keys: ['妈妈每次旅行都在', '照片全是妈妈拍的', '玻璃上映出了拍照的妈妈'],
      hints: ['妈妈从来没有离开过这个家。', '每张照片都还有一个人没有出现。'],
    },
    en: {
      title: 'Missing from the Album',
      soup: 'June went through twenty years of family albums, and her mother was not on a single trip. About to ask her father, she noticed something in a window in one photo and burst into tears.',
      truth: 'Her mother was on every trip. She took all the pictures. The window reflected her holding the camera, the only time in twenty years that she was in the frame.',
      keys: ['Her mother was on every trip', 'Her mother took all the photos', 'The window reflected her with the camera'],
      hints: ['Her mother never left the family.', 'Every photo involves one more person.'],
    },
  },
  {
    id: 'ts_11',
    level: 'easy',
    zh: {
      title: '找了一夜的羊',
      soup: '毕业前一晚，几个学生把三只羊偷偷放进学校。第二天早上三只羊就全抓到了，老师们却又在学校里找了整整一天。',
      truth: '学生在三只羊身上分别写了 1、2、4。老师们抓到三只后，以为还有一只 3 号羊躲在学校里，其实它根本不存在。',
      keys: ['羊身上写着号码', '号码是 1、2、4，跳过了 3', '老师在找不存在的 3 号羊'],
      hints: ['学校里从头到尾只有三只羊。', '羊身上多了点东西。'],
    },
    en: {
      title: 'Hunting for Goats',
      soup: 'On the night before graduation some students let three goats loose in the school. All three were caught the next morning, and yet the teachers kept searching for the whole day.',
      truth: 'The students had painted the numbers 1, 2 and 4 on the goats. After catching three, the teachers thought that number 3 was still hiding somewhere. It never existed.',
      keys: ['The goats had numbers painted on them', 'The numbers were 1, 2 and 4', 'The teachers hunted a goat that never existed'],
      hints: ['There were only ever three goats.', 'Something had been added to the goats.'],
    },
  },
  {
    id: 'ts_12',
    level: 'easy',
    zh: {
      title: '提灯的人',
      soup: '村里的小路没有路灯。有个老人每晚走夜路都提着一盏灯，可全村都知道，灯亮不亮对他来说完全一样。',
      truth: '老人是盲人，灯照不照得亮路对他没有区别。他提灯是为了让别人看见他，不会在黑暗里撞上来，也顺便替别人照亮了路。',
      keys: ['老人看不见', '灯是给别人看的', '这样别人就不会撞到他'],
      hints: ['他不是为了看清路。', '想想路上还有谁。'],
    },
    en: {
      title: 'The Man with the Lantern',
      soup: 'The village lane has no lights. One old man carries a lantern on it every night, although everybody knows that it makes no difference to him whether it is lit.',
      truth: 'The old man is blind. He carries the lantern so that others can see him and do not bump into him in the dark, and it lights the way for them as well.',
      keys: ['The old man is blind', 'The lantern is for other people', 'It keeps them from bumping into him'],
      hints: ['He does not need it to see the lane.', 'Who else walks there at night?'],
    },
  },

  // ---- normal ----
  {
    id: 'ts_13',
    level: 'normal',
    zh: {
      title: '关灯睡觉',
      soup: '深夜，男人忙完工作，随手关了灯，上床睡觉。第二天早上他往窗外看了一眼，当场瘫坐在地上，然后打电话自首。',
      truth: '男人是灯塔的看守人，住在灯塔里。他太累了，顺手把灯塔的灯也关了。夜里一艘船看不见灯光，撞上了礁石，他早上看见了搁浅的船。',
      keys: ['他是灯塔看守人', '他关掉的是灯塔的灯', '有船因此触礁'],
      hints: ['他关掉的不是普通的灯。', '他的窗外是大海。'],
    },
    en: {
      title: 'Lights Out',
      soup: 'Late at night a man finished work, switched off the light and went to bed. In the morning he looked out of the window, sank to the floor, and then called the police on himself.',
      truth: 'He was a lighthouse keeper who lived in the tower. Dead tired, he switched off the great lamp as well. A ship could not see the light and ran onto the rocks, and in the morning he saw it stranded there.',
      keys: ['He is a lighthouse keeper', 'He switched off the lighthouse lamp', 'A ship ran onto the rocks'],
      hints: ['It was no ordinary light.', 'His window looks out on the sea.'],
    },
  },
  {
    id: 'ts_14',
    level: 'normal',
    zh: {
      title: '给自己打差评',
      soup: '面馆老板每天晚上都偷偷给自己的店写差评：「难吃」「等太久」。看到客人真的变少了，他反而松了一口气。',
      truth: '面馆被网红推荐后天天排长队，吃了二十年的街坊老人们排不动，再也吃不上了。老板写差评，是想劝退打卡的人，把座位还给老顾客。',
      keys: ['面馆突然爆红，天天排长队', '老顾客反而吃不上了', '差评是为了赶走打卡的人'],
      hints: ['面其实很好吃，生意本来好过了头。', '他心里惦记着某一些客人。'],
    },
    en: {
      title: 'One Star for Myself',
      soup: 'Every night the owner of a noodle shop secretly writes bad reviews of his own place: tasteless, endless waiting. When fewer guests really came, he felt relieved.',
      truth: 'An influencer had made the shop famous and the queue never ended. The old neighbours who had eaten there for twenty years could not stand in line that long. He wrote the reviews to win their seats back.',
      keys: ['The shop had become famous overnight', 'His old regulars could not get in', 'The reviews were to scare the crowds away'],
      hints: ['The noodles are good and business was too good.', 'He was thinking of certain guests.'],
    },
  },
  {
    id: 'ts_15',
    level: 'normal',
    zh: {
      title: '一封空白的信',
      soup: '小敏收到男友从远方寄来的信，三张纸上一个字都没有。同事说这人真敷衍，小敏却关了灯，把信读了一遍又一遍。',
      truth: '小敏是盲人，信是用盲文写的，纸上只有凸起的小点，没有墨水字。男友为了她专门学了盲文。她用手指读信，开不开灯都一样。',
      keys: ['小敏看不见', '信是用盲文写的', '男友为她学了盲文'],
      hints: ['纸上没有墨水，但不是什么都没有。', '她读信的方法和同事不一样。'],
    },
    en: {
      title: 'A Blank Letter',
      soup: 'Mina received a letter from her boyfriend far away: three sheets without a single written word. How careless, said a colleague. Mina turned off the light and read it again and again.',
      truth: 'Mina is blind and the letter was in braille, raised dots with no ink. Her boyfriend had learned braille just for her. She reads with her fingers, so the light makes no difference.',
      keys: ['Mina is blind', 'The letter was in braille', 'He learned braille for her'],
      hints: ['There is no ink, but there is something.', 'She does not read the way her colleague does.'],
    },
  },
  {
    id: 'ts_16',
    level: 'normal',
    zh: {
      title: '妈妈的电话',
      soup: '女孩一个人在家，接到妈妈的电话：「我忘带钥匙了，来开门。」号码对，声音也对。女孩挂了电话，立刻反锁房门，报了警。',
      truth: '骗子偷了妈妈的手机，又用 AI 模仿她的声音。母女俩早就约好，叫开门之前必须先说一句暗号。电话里没有暗号，女孩就知道那不是妈妈。',
      keys: ['打电话的人不是妈妈', '手机被偷，声音是假的', '母女之间约好了暗号'],
      hints: ['号码和声音都可以是假的。', '电话里少了一句话。'],
    },
    en: {
      title: 'A Call from Mum',
      soup: 'A girl was home alone when her mother called: I forgot my key, please open the door. The number was right and so was the voice. The girl hung up, bolted the door and called the police.',
      truth: 'A crook had stolen the phone and copied the voice with AI. Mother and daughter had agreed on a secret word that must be said first. It was missing, so the girl knew it was not her mother.',
      keys: ['The caller was not her mother', 'The phone was stolen and the voice faked', 'They had agreed on a secret word'],
      hints: ['A number and a voice can both be faked.', 'Something was missing from the call.'],
    },
  },
  {
    id: 'ts_17',
    level: 'normal',
    zh: {
      title: '十块钱的旧书',
      soup: '男人在旧书摊花十块钱买下一本破故事书，翻开第一页就哭了。他把身上所有的钱都塞给摊主，又问这样的书还有没有。',
      truth: '书的第一页写着他小时候歪歪扭扭的名字。当年家里穷，妈妈为了给他凑学费，把他心爱的书全卖了，骗他说是搬家弄丢了。他现在才知道真相。',
      keys: ['这本书曾经是他自己的', '第一页有他小时候写的名字', '妈妈当年卖书给他凑学费'],
      hints: ['书本身并不值钱。', '第一页上有手写的字。'],
    },
    en: {
      title: 'A Ten-Coin Book',
      soup: 'A man paid ten coins for a battered storybook at a stall, opened the first page and cried. He gave the seller all the money he had on him and asked for more books like it.',
      truth: 'His own name was on the first page in a child hand. When he was small his mother sold his beloved books to pay for his school and told him they were lost in a move. Only now did he learn the truth.',
      keys: ['The book had once been his own', 'His childhood handwriting was on page one', 'His mother had sold the books for his school fees'],
      hints: ['The book itself is worth little.', 'Somebody had written on the first page.'],
    },
  },
  {
    id: 'ts_18',
    level: 'normal',
    zh: {
      title: '领先的人退赛了',
      soup: '马拉松上，他领先了整整三十公里，却突然走下赛道，笑着看别人冲线。他没受伤也没犯规，主办方还照样付了他钱。',
      truth: '他是主办方请来的领跑员，俗称「兔子」。任务是用稳定的速度带着选手们跑前三十公里，帮他们冲击纪录。跑完这段，他的工作就结束了。',
      keys: ['他本来就不打算跑完', '他是请来的领跑员', '任务是带别人跑出好成绩'],
      hints: ['退赛是早就计划好的。', '他跑在前面是一份工作。'],
    },
    en: {
      title: 'The Leader Steps Out',
      soup: 'He led the marathon for thirty kilometres, then stepped off the course and smiled as others won. He was not hurt, he broke no rule, and the organisers still paid him.',
      truth: 'He was a hired pacemaker. His job was to run the first thirty kilometres at an even speed so that the others could chase a record. After that his work was done.',
      keys: ['He never meant to finish', 'He was a hired pacemaker', 'His job was to help others run fast'],
      hints: ['Stopping was planned from the start.', 'Running in front was a job.'],
    },
  },
  {
    id: 'ts_19',
    level: 'normal',
    zh: {
      title: '把灯全关掉',
      soup: '六个人在山洞里迷了路，手电筒的电还很足。走了两个小时，领队忽然命令所有人把灯全关掉。几分钟后，他们得救了。',
      truth: '手电筒太亮，眼睛看不见微弱的光。关灯后眼睛慢慢适应黑暗，他们发现一条岔路深处透着一丝白光，那是外面的阳光，顺着走就出去了。',
      keys: ['关灯是为了让眼睛适应黑暗', '洞里有一丝外面透进来的光', '顺着那道光找到了出口'],
      hints: ['关灯不是为了省电。', '有些东西太亮了反而看不见。'],
    },
    en: {
      title: 'Every Light Off',
      soup: 'Six people were lost in a cave with plenty of battery left. After two hours the guide ordered everyone to switch off their lights. A few minutes later they were saved.',
      truth: 'The torches were so bright that nobody could notice a faint glow. Once their eyes had adjusted to the dark, they saw daylight seeping out of a side passage and followed it to the exit.',
      keys: ['Their eyes had to adjust to the dark', 'Faint daylight was leaking in', 'They followed it to the way out'],
      hints: ['It was not to save battery.', 'Some things cannot be seen when it is bright.'],
    },
  },
  {
    id: 'ts_20',
    level: 'normal',
    zh: {
      title: '陌生人叫我妹妹',
      soup: '深夜的地铁上，一个陌生男人忽然拉住小琪：「妹妹，到站了，快走。」小琪不认识他，也没到站，却跟着他下了车，还连声道谢。',
      truth: '男人发现小琪身后有个人从上车起就一直跟着她、偷拍她。他怕直接说会惊动对方，就装成她哥哥。小琪看懂他的眼神，跟着下车，再一起报了警。',
      keys: ['有另一个人在跟踪小琪', '男人假装成她的哥哥', '他是想带她安全离开'],
      hints: ['车厢里还有第三个人。', '男人说谎是出于好意。'],
    },
    en: {
      title: 'A Stranger Calls Me Sister',
      soup: 'Late on the metro a stranger took Kiki by the arm: come on, sis, this is our stop. She did not know him and it was not her stop, yet she got off with him and thanked him again and again.',
      truth: 'He had noticed a man who had been following her and filming her since she got on. To avoid alarming him he pretended to be her brother. She read his look, got off, and they called the police together.',
      keys: ['Another person was following Kiki', 'The stranger pretended to be her brother', 'He wanted to get her away safely'],
      hints: ['There was a third person in the carriage.', 'The lie was a kind one.'],
    },
  },
  {
    id: 'ts_21',
    level: 'normal',
    zh: {
      title: '最后一壶水',
      soup: '队伍在沙漠里迷了路，只剩一壶水。队长抱着壶，谁也不许喝。三天后他们走出沙漠，他把壶里的东西倒在地上，所有人都哭了。',
      truth: '壶里装的是沙子，水早就喝光了。队长怕大家绝望，骗他们说还有一壶水。大家看着沉甸甸的水壶，觉得还有希望，才坚持走了出来。',
      keys: ['壶里根本没有水', '队长一直在骗大家', '是希望让他们走了出来'],
      hints: ['队长不许喝，不是因为小气。', '想想倒出来的是什么。'],
    },
    en: {
      title: 'The Last Flask',
      soup: 'A group lost in the desert had one flask of water left. The leader held it and let nobody drink. Three days later they walked out, he emptied it on the ground, and everyone wept.',
      truth: 'The flask was full of sand. The water had run out long before. He lied so that nobody would give up, and the sight of that heavy flask kept them walking.',
      keys: ['There was no water in the flask', 'The leader had lied to them', 'Hope kept them going'],
      hints: ['He was not being selfish.', 'What came out of the flask?'],
    },
  },
  {
    id: 'ts_22',
    level: 'normal',
    zh: {
      title: '年年涨房租',
      soup: '房东太太每年都给小伟涨房租，小伟背地里叫她「铁公鸡」。五年后他要搬走，房东递给他一样东西，他哭得像个孩子。',
      truth: '那是一本存折。房东发现小伟一发工资就花光，就把每年多收的钱替他存起来，一分没动，想等他离开时给他当买房的首付。',
      keys: ['多收的房租都存了起来', '房东递给他的是存折', '她是怕小伟乱花钱'],
      hints: ['房东并不缺这点钱。', '那样东西上写着小伟的名字。'],
    },
    en: {
      title: 'The Rent Goes Up',
      soup: 'Every year the landlady raised the rent, and behind her back Wes called her a miser. When he moved out after five years she handed him something, and he cried like a child.',
      truth: 'It was a bank book. She had seen that Wes spent every pay packet at once, so she saved all the extra rent in his name to help him buy a home one day.',
      keys: ['The extra rent had been saved', 'She gave him a bank book', 'She worried about his spending'],
      hints: ['She did not need the money.', 'His name was on the thing she gave him.'],
    },
  },
  {
    id: 'ts_23',
    level: 'normal',
    zh: {
      title: '锁匠选徒弟',
      soup: '老锁匠让两个徒弟各开一个保险箱。大徒弟十分钟就打开了，二徒弟花了半小时。师傅只问了一句话，就把铺子传给了慢的那个。',
      truth: '师傅问：「箱子里有什么？」大徒弟说有很多钱，二徒弟说没看，只顾着开锁。锁匠要进别人的家，师傅最看重的是心里只有锁、没有钱。',
      keys: ['师傅问的是箱子里有什么', '二徒弟没有看里面', '师傅看重的是品德，不是速度'],
      hints: ['这场考试考的不是手艺。', '两个人对同一个问题的回答不同。'],
    },
    en: {
      title: 'The Locksmith Chooses',
      soup: 'An old locksmith had two apprentices open a safe each. One took ten minutes, the other half an hour. He asked them a single question and gave his shop to the slow one.',
      truth: 'He asked what was inside. The fast one said a lot of money. The slow one said he had not looked, he only cared about the lock. A locksmith enters the homes of others, so honesty came first.',
      keys: ['He asked what was in the safe', 'The slow one had not looked', 'Honesty mattered more than speed'],
      hints: ['The test was not about skill.', 'They answered the same question differently.'],
    },
  },
  {
    id: 'ts_24',
    level: 'normal',
    zh: {
      title: '都给我走乱',
      soup: '这支队伍的步子一向整齐得像一个人。可走上一座老桥之前，队长突然下令：「都给我走乱！谁走齐了就罚谁。」',
      truth: '几百人踏着同样的节拍过桥，桥会跟着节拍越晃越厉害，这叫共振，历史上真有桥因此塌过。步子走乱，力量互相抵消，桥就安全了。',
      keys: ['整齐的步子会让桥晃动', '越晃越厉害可能会塌', '走乱是为了安全过桥'],
      hints: ['命令只在过桥时有效。', '问题不在于人太重。'],
    },
    en: {
      title: 'Out of Step',
      soup: 'These soldiers always marched as one. But just before an old bridge their captain shouted: break step, all of you, and whoever marches in time will be punished.',
      truth: 'Hundreds of feet landing in the same rhythm can make a bridge swing more and more. This is called resonance, and bridges have fallen because of it. Out of step, the forces cancel out.',
      keys: ['Marching in step makes the bridge swing', 'The swinging can grow until it breaks', 'Breaking step keeps them safe'],
      hints: ['The order was only for the bridge.', 'Their weight was not the problem.'],
    },
  },

  // ---- hard ----
  {
    id: 'ts_25',
    level: 'hard',
    zh: {
      title: '多了一个句号',
      soup: '儿子在外地工作，每晚都给妈妈发一条短信：「我很好」。有一晚发来的是「我很好。」妈妈看完，连夜坐火车赶了过去。',
      truth: '儿子发短信从来不打标点。多出来的句号说明这条不是他写的。原来他出了车祸住院，怕妈妈担心，请室友替他报平安，室友习惯加句号。',
      keys: ['短信不是儿子本人发的', '儿子从来不打标点', '儿子住院了，请人代发'],
      hints: ['两条短信并不完全一样。', '发短信的人是好心。'],
    },
    en: {
      title: 'One Full Stop',
      soup: 'A son working far away texts his mother every night: I am fine. One night the same words came with a full stop at the end. She read it and took the night train to him.',
      truth: 'He never used punctuation, so somebody else must have typed it. He was in hospital after an accident and, not wanting to worry her, had asked his flatmate to send the usual text. The flatmate added a full stop.',
      keys: ['The son did not write that text', 'He never used punctuation', 'He was in hospital and a friend wrote for him'],
      hints: ['The messages were not quite the same.', 'Whoever sent it meant well.'],
    },
  },
  {
    id: 'ts_26',
    level: 'hard',
    zh: {
      title: '赢了爷爷',
      soup: '小航跟爷爷下了八年象棋，一盘也没赢过。这天他第一次赢了，却没有欢呼，而是推开棋盘，跑去找妈妈，拉着爷爷去了医院。',
      truth: '爷爷把「马」走成了直线，还问小航这个棋子怎么走。他不是让棋，是忘了规则。小航想到这可能是失智症的早期信号，幸好发现得早。',
      keys: ['爷爷走了不合规则的棋', '爷爷忘记了怎么下棋', '小航怀疑爷爷生病了'],
      hints: ['爷爷没有故意让他。', '关键是爷爷怎么输的。'],
    },
    en: {
      title: 'Beating Grandpa',
      soup: 'Henry had played chess with his grandfather for eight years and never won. The day he finally won he did not cheer. He ran to his mother and they took Grandpa to the hospital.',
      truth: 'Grandpa had moved a knight in a straight line and asked how that piece goes. He was not letting the boy win, he had forgotten the rules. Henry feared an early sign of dementia, and it was caught in time.',
      keys: ['Grandpa made an illegal move', 'He had forgotten how to play', 'Henry feared that he was ill'],
      hints: ['Grandpa did not lose on purpose.', 'What matters is how he lost.'],
    },
  },
  {
    id: 'ts_27',
    level: 'hard',
    zh: {
      title: '零分的画',
      soup: '儿童画比赛上，一幅男人的背影打动了所有评委，只有老沈给了零分。比赛结束后，他把这幅画买下来，在家里挂了一辈子。',
      truth: '画是老沈多年没见的女儿画的，画的就是他当年离开家的背影。比赛规定评委不能给亲属打分，他只能给零分退出评审，却一眼就认出了自己。',
      keys: ['画画的孩子是老沈的女儿', '画里的背影就是老沈', '评委不能给亲属打分'],
      hints: ['零分和画得好不好没有关系。', '老沈认识画里的男人。'],
    },
    en: {
      title: 'Zero Points',
      soup: 'At a contest for children a painting of a man seen from behind moved every judge. Only Mr Shen gave it zero. Afterwards he bought it and kept it on his wall for the rest of his life.',
      truth: 'It was painted by the daughter he had not seen for years, and it showed him on the day he left home. Judges may not score relatives, so he gave zero to step aside, but he knew himself at once.',
      keys: ['The painter was his daughter', 'The man in the picture was himself', 'Judges may not score their relatives'],
      hints: ['The zero had nothing to do with quality.', 'He knew the man in the painting.'],
    },
  },
  {
    id: 'ts_28',
    level: 'hard',
    zh: {
      title: '浇假花的人',
      soup: '老钱的阳台上全是塑料花，他却每晚十点准时出来浇水。有一晚他没出来，对面楼一个从没跟他说过话的老太太马上报了警。',
      truth: '两位老人都独居，隔着街每晚十点互相露个面，成了默契：看到对方就知道他平安。那晚老钱没出来，他真的摔倒了，因此及时得救。',
      keys: ['浇水只是出来露面的理由', '两位独居老人在互相报平安', '没出来说明他出事了'],
      hints: ['他知道那些花是假的。', '重要的是时间，不是花。'],
    },
    en: {
      title: 'Watering Plastic Flowers',
      soup: 'The flowers on the balcony of Mr Qian are plastic, yet he waters them at ten every night. One night he did not appear, and an old lady across the street who had never spoken to him called for help.',
      truth: 'Both live alone. Showing up at ten had become a silent agreement: seeing each other meant all was well. That night he had fallen, and her call saved him.',
      keys: ['Watering was an excuse to be seen', 'Two people living alone checked on each other', 'His absence meant trouble'],
      hints: ['He knew that the flowers were fake.', 'The time matters, not the flowers.'],
    },
  },
  {
    id: 'ts_29',
    level: 'hard',
    zh: {
      title: '不存在的村子',
      soup: '老陈画了一辈子地图，以精准出名。退休时他承认，每张地图上他都故意画了一个不存在的村子，老板却说那是他画得最值钱的地方。',
      truth: '假村子是防抄袭的陷阱。别家公司如果照抄他们的地图，就会把这个不存在的村子一起抄走。公司真的靠它在法庭上证明对方抄袭，赢了官司。',
      keys: ['假村子是故意设的陷阱', '抄地图的人会把它一起抄走', '公司靠它证明对方抄袭'],
      hints: ['老板一开始就知道这件事。', '它防的是同行，不是旅客。'],
    },
    en: {
      title: 'The Village That Is Not There',
      soup: 'Old Chen drew maps all his life and was famous for his precision. On retiring he admitted that every map contained a village that does not exist. His boss called it his most valuable work.',
      truth: 'The village was a trap for copycats. Anyone who copied the map would copy the fake village too. The company once used it in court to prove the theft, and won.',
      keys: ['The fake village was a trap', 'Copycats would copy it as well', 'It proved the theft in court'],
      hints: ['The boss had known from the start.', 'It was aimed at rivals, not at travellers.'],
    },
  },
  {
    id: 'ts_30',
    level: 'hard',
    zh: {
      title: '太干净的家',
      soup: '苏女士下班回家，门锁完好，什么都没少，地板还比早上干净。她站在门口想了一会儿，没有进屋，转身报了警。',
      truth: '早上她打翻的咖啡还没来得及擦，现在却干干净净。是有人进来过，为了不留下脚印和指纹，把地擦了。警察后来发现，她的项链被换成了假的。',
      keys: ['早上弄脏的地方被人擦了', '小偷在清除自己的痕迹', '项链被换成了假的'],
      hints: ['她家没有请人打扫。', '她记得早上出门时家里的样子。'],
    },
    en: {
      title: 'Too Clean a Home',
      soup: 'Ms Su came home from work. The lock was intact, nothing was missing, and the floor was cleaner than in the morning. She thought for a moment, did not go in, and called the police.',
      truth: 'She had spilled coffee that morning and had no time to wipe it up, yet it was gone. A thief had cleaned away his footprints and fingerprints. The police later found that her necklace had been swapped for a fake.',
      keys: ['Her spilled coffee had been wiped up', 'A thief was removing his traces', 'The necklace had been swapped for a fake'],
      hints: ['Nobody cleans for her.', 'She remembered how she had left the room.'],
    },
  },
  {
    id: 'ts_31',
    level: 'hard',
    zh: {
      title: '走错房间的客人',
      soup: '我一个人住酒店，听见敲门声就去开门。门外的男人说：「对不起，我以为这是我的房间。」他很有礼貌，我却马上打给了前台。',
      truth: '没有人会敲自己房间的门，直接刷卡就进去了。他敲门是想试探里面有没有人，没人应就撬锁偷东西。前台查监控，抓到了这个惯偷。',
      keys: ['没有人会敲自己的房门', '他敲门是在试探有没有人', '他是小偷'],
      hints: ['他的话和他的动作对不上。', '想想你是怎么进自己房间的。'],
    },
    en: {
      title: 'The Wrong Room',
      soup: 'Alone in a hotel room, I heard a knock and opened. Sorry, said the man, I thought this was my room. He was very polite, and I called the front desk at once.',
      truth: 'Nobody knocks on the door of his own room, he just uses his key. The man was testing whether anyone was in before breaking the lock. The hotel checked its cameras and caught a regular thief.',
      keys: ['Nobody knocks on his own door', 'He was testing if the room was empty', 'He was a thief'],
      hints: ['His words do not fit what he did.', 'How do you enter your own room?'],
    },
  },
  {
    id: 'ts_32',
    level: 'hard',
    zh: {
      title: '烧稻子的老人',
      soup: '丰收的傍晚，住在山坡上的老人一把火烧了自己刚收的稻子。全村人提着水桶骂骂咧咧地跑上山，后来却都跪下来谢他。',
      truth: '地震过后，老人在高处看见海水突然退得很远，知道海啸要来了。喊话来不及，他就点燃稻子，全村人赶上山救火，刚好躲过了巨浪。',
      keys: ['老人发现海啸要来了', '点火是为了把人引上山', '村民因此躲过了巨浪'],
      hints: ['他需要所有人马上来到他这里。', '危险来自山下的大海。'],
    },
    en: {
      title: 'The Burning Harvest',
      soup: 'On a harvest evening an old man on the hill set fire to his own rice. The whole village ran up with buckets, cursing him. Later they all knelt down and thanked him.',
      truth: 'After an earthquake he saw from above that the sea had drawn back far from the shore, the sign of a tsunami. There was no time to warn everyone. The fire brought the village up the hill just before the wave.',
      keys: ['He saw that a tsunami was coming', 'The fire was to draw people uphill', 'The villagers escaped the wave'],
      hints: ['He needed everybody to come up at once.', 'The danger came from the sea.'],
    },
  },
  {
    id: 'ts_33',
    level: 'hard',
    zh: {
      title: '失踪者的录音',
      soup: '富翁失踪了，桌上有一盘磁带。警察按下播放键，听到：「我要去远方，财产都给侄子。」录音一放完，警察就说：这是伪造的。',
      truth: '警察一按播放，录音就从头开始，说明有人录完后把磁带倒了回去。如果富翁录完就走，磁带应该停在末尾。是侄子逼他录音，检查过内容才放在桌上。',
      keys: ['磁带录完会停在末尾', '有人把磁带倒回了开头', '侄子听过并且动过这盘磁带'],
      hints: ['录音里的声音确实是富翁本人。', '磁带不像手机，不会自己回到开头。'],
    },
    en: {
      title: 'The Tape on the Desk',
      soup: 'A rich man vanished and left a cassette tape on his desk. An officer pressed play: I am going far away, my nephew gets everything. When it ended the officer said: this was staged.',
      truth: 'The message started at the very beginning, so somebody had rewound the tape. Had the man recorded it and left, the tape would have stopped at the end. The nephew had forced him to speak and then checked the recording.',
      keys: ['A tape stops where the recording ends', 'Somebody had rewound it', 'The nephew had played and handled the tape'],
      hints: ['The voice really was the rich man.', 'A tape does not jump back by itself.'],
    },
  },
  {
    id: 'ts_34',
    level: 'hard',
    zh: {
      title: '五个人的合影',
      soup: '五个年轻人下山后说，这次只有他们五个人去。警察翻看他们在山顶的合影，五个人都在画面里，立刻派人上山搜救。',
      truth: '五个人都在画面里，镜头又有人扶着在晃，说明拍照的是第六个人。他们和同伴吵架后把他丢在山上，怕被骂才说谎。警察连夜找到了他，人没事。',
      keys: ['拍照的是第六个人', '五个人在说谎', '同伴还被留在山上'],
      hints: ['照片没有用三脚架，也不是自拍。', '有一个人应该在，却没被提到。'],
    },
    en: {
      title: 'Five in the Picture',
      soup: 'Five hikers came down and said that only the five of them had gone. An officer looked at their photo from the top, with all five in it, and at once sent a rescue team up the mountain.',
      truth: 'All five were in the picture and it was clearly taken by hand, so a sixth person held the camera. They had quarrelled, left him behind, and lied to avoid trouble. He was found that night, safe.',
      keys: ['A sixth person took the photo', 'The five were lying', 'Their friend was still on the mountain'],
      hints: ['There was no tripod and it was no selfie.', 'Somebody who should be there was never mentioned.'],
    },
  },
  {
    id: 'ts_35',
    level: 'hard',
    zh: {
      title: '我画的是假画',
      soup: '拍卖会上，一幅画正要以天价成交，老画家站起来喊：「这是假的！」画确实是他亲手画的，他也没有记错。',
      truth: '那是他学生时代临摹一位古代大师的练习作业，后来弄丢了。有人把它做旧，当成大师的真迹来拍卖。画是他画的，所以才不可能是真迹。',
      keys: ['画被当成古代大师的作品在卖', '它是老画家当年的临摹作业', '有人把它做旧来骗钱'],
      hints: ['想想这幅画是以谁的名义在卖。', '正因为是他画的，它才是假的。'],
    },
    en: {
      title: 'I Painted This Fake',
      soup: 'At an auction a painting was about to sell for a fortune when an old painter stood up and shouted: it is a fake! He had painted it with his own hands, and his memory was perfect.',
      truth: 'It was a copy of an old master that he had made as a student and later lost. Somebody had aged it and was selling it as the real thing. Because he had painted it, it could not be genuine.',
      keys: ['It was being sold as an old master', 'It was the copy he made as a student', 'Somebody had aged it to cheat buyers'],
      hints: ['Under whose name was it being sold?', 'It is a fake precisely because he painted it.'],
    },
  },
  {
    id: 'ts_36',
    level: 'hard',
    zh: {
      title: '第九题',
      soup: '两个同桌的考卷，前八题的答案完全相同，而且全对，老师说这很正常。看到第九题，两人答得并不一样，老师却断定有人抄袭。',
      truth: '第九题，一个人写「我不会」，另一个人写「我也不会」。前八题全对可能是两人都会，可「也」字说明，他看到了同桌写的答案。',
      keys: ['第九题两个人都不会', '一个写不会，一个写也不会', '「也」字说明他看过别人的答案'],
      hints: ['第九题两个人都没有得分。', '问题出在一个字上。'],
    },
    en: {
      title: 'Question Nine',
      soup: 'Two classmates sitting side by side had the same eight correct answers. Quite normal, said the teacher. Their answers to question nine were different, and then he was sure that one had copied.',
      truth: 'For question nine one wrote: I do not know. The other wrote: I do not know either. Eight right answers may be chance, but the word either shows that he had read what his neighbour wrote.',
      keys: ['Neither of them knew question nine', 'One wrote that he did not know either', 'That word shows he saw the other answer'],
      hints: ['Both got no points for question nine.', 'A single word gave it away.'],
    },
  },
];

// Other languages, by id: { title, soup, truth, keys, hints }
const MORE = { ja: require('./words/soup-ja'), ko: require('./words/soup-ko'), es: require('./words/soup-es') };

const LEVELS = ['easy', 'normal', 'hard'];

function getPuzzles(level, lang) {
  const lv = LEVELS.includes(level) ? level : 'mix';
  return RAW_PUZZLES
    .filter((p) => lv === 'mix' || p.level === lv)
    .map((p) => {
      const text = (MORE[lang] && MORE[lang][p.id]) || (lang === 'zh' ? p.zh : p.en);
      return {
        id: p.id,
        level: p.level,
        title: text.title,
        soup: text.soup,
        truth: text.truth,
        keys: text.keys.slice(),
        hints: text.hints.slice(),
      };
    });
}

module.exports = {
  RAW_PUZZLES,
  LEVELS,
  getPuzzles,
};
