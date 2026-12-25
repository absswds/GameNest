// Charades (你比我猜) word bank — 6 categories, >= 60 ZH and >= 60 EN words each.
// Family-friendly, actable/describable, no real people, brands, titles, or apostrophes.

const { BANKS } = require('./word-langs');

const CATEGORIES = ['animal', 'food', 'action', 'job', 'life', 'place'];

const PACKS = {
  animal: {
    zh: [
      '大象', '长颈鹿', '袋鼠', '企鹅', '猴子', '孔雀', '螃蟹', '章鱼',
      '青蛙', '蝴蝶', '蜜蜂', '松鼠', '刺猬', '熊猫', '狮子', '老虎',
      '斑马', '河马', '犀牛', '鳄鱼', '海豚', '鲸鱼', '鲨鱼', '水母',
      '海星', '猫头鹰', '啄木鸟', '老鹰', '鸵鸟', '火烈鸟', '天鹅', '鸭子',
      '公鸡', '奶牛', '绵羊', '山羊', '小猪', '骏马', '毛驴', '骆驼',
      '狐狸', '灰狼', '北极熊', '考拉', '树懒', '变色龙', '乌龟', '眼镜蛇',
      '蜗牛', '蚂蚁', '蜻蜓', '螳螂', '蚊子', '苍蝇', '金鱼', '小丑鱼',
      '海龟', '蝙蝠', '仓鼠', '兔子', '猫咪', '小狗', '大猩猩', '驯鹿',
    ],
    en: [
      'Elephant', 'Giraffe', 'Kangaroo', 'Penguin', 'Monkey', 'Peacock', 'Crab', 'Octopus',
      'Frog', 'Butterfly', 'Bee', 'Squirrel', 'Hedgehog', 'Panda', 'Lion', 'Tiger',
      'Zebra', 'Hippo', 'Rhino', 'Crocodile', 'Dolphin', 'Whale', 'Shark', 'Jellyfish',
      'Starfish', 'Owl', 'Woodpecker', 'Eagle', 'Ostrich', 'Flamingo', 'Swan', 'Duck',
      'Rooster', 'Cow', 'Sheep', 'Goat', 'Pig', 'Horse', 'Donkey', 'Camel',
      'Fox', 'Wolf', 'Polar Bear', 'Koala', 'Sloth', 'Chameleon', 'Turtle', 'Cobra',
      'Snail', 'Ant', 'Dragonfly', 'Praying Mantis', 'Mosquito', 'Fly', 'Goldfish', 'Clownfish',
      'Sea Turtle', 'Bat', 'Hamster', 'Rabbit', 'Cat', 'Dog', 'Gorilla', 'Reindeer',
    ],
  },
  food: {
    zh: [
      '西瓜', '香蕉', '苹果', '草莓', '葡萄', '菠萝', '柠檬', '榴莲',
      '椰子', '樱桃', '桃子', '芒果', '包子', '饺子', '面条', '炒饭',
      '火锅', '烤鸭', '烤串', '汉堡', '披萨', '薯条', '热狗', '三明治',
      '寿司', '蛋糕', '冰淇淋', '甜甜圈', '爆米花', '巧克力', '棒棒糖', '棉花糖',
      '蛋挞', '牛角包', '煎饼', '鸡蛋', '荷包蛋', '牛奶', '咖啡', '珍珠奶茶',
      '果汁', '汽水', '矿泉水', '豆腐', '玉米', '胡萝卜', '西红柿', '土豆',
      '黄瓜', '茄子', '南瓜', '蘑菇', '辣椒', '大蒜', '洋葱', '龙虾',
      '烤鱼', '牛排', '鸡翅', '香肠', '油条', '豆浆', '汤圆', '粽子',
    ],
    en: [
      'Watermelon', 'Banana', 'Apple', 'Strawberry', 'Grapes', 'Pineapple', 'Lemon', 'Durian',
      'Coconut', 'Cherry', 'Peach', 'Mango', 'Steamed Bun', 'Dumpling', 'Noodles', 'Fried Rice',
      'Hot Pot', 'Roast Duck', 'Skewer', 'Burger', 'Pizza', 'French Fries', 'Hot Dog', 'Sandwich',
      'Sushi', 'Cake', 'Ice Cream', 'Donut', 'Popcorn', 'Chocolate', 'Lollipop', 'Cotton Candy',
      'Egg Tart', 'Croissant', 'Pancake', 'Egg', 'Fried Egg', 'Milk', 'Coffee', 'Bubble Tea',
      'Juice', 'Soda', 'Mineral Water', 'Tofu', 'Corn', 'Carrot', 'Tomato', 'Potato',
      'Cucumber', 'Eggplant', 'Pumpkin', 'Mushroom', 'Chili Pepper', 'Garlic', 'Onion', 'Lobster',
      'Grilled Fish', 'Steak', 'Chicken Wing', 'Sausage', 'Doughnut Stick', 'Soy Milk', 'Rice Ball', 'Sticky Rice',
    ],
  },
  action: {
    zh: [
      '刷牙', '洗脸', '梳头', '照镜子', '打哈欠', '伸懒腰', '打喷嚏', '咳嗽',
      '眨眼睛', '鼓掌', '招手', '敬礼', '握手', '拥抱', '鞠躬', '踮脚尖',
      '单脚跳', '蛙跳', '俯卧撑', '仰卧起坐', '深蹲', '跳绳', '跑步', '游泳',
      '蛙泳', '滑雪', '滑冰', '骑自行车', '开汽车', '划船', '爬山', '爬树',
      '放风筝', '钓鱼', '射箭', '打篮球', '踢足球', '打羽毛球', '打乒乓球', '打网球',
      '打高尔夫', '举重', '拳击', '跳舞', '芭蕾舞', '弹钢琴', '拉小提琴', '弹吉他',
      '打鼓', '吹喇叭', '唱歌', '拍照', '自拍', '打电话', '敲门', '扫地',
      '拖地', '洗碗', '切菜', '炒菜', '喝汤', '吹蜡烛', '拆礼物', '睡觉',
    ],
    en: [
      'Brushing Teeth', 'Washing Face', 'Combing Hair', 'Mirror Check', 'Yawning', 'Stretching', 'Sneezing', 'Coughing',
      'Winking', 'Clapping', 'Waving', 'Saluting', 'Handshake', 'Hugging', 'Bowing', 'Tiptoeing',
      'Hopping', 'Frog Jump', 'Push Up', 'Sit Up', 'Squatting', 'Jump Rope', 'Running', 'Swimming',
      'Breaststroke', 'Skiing', 'Ice Skating', 'Cycling', 'Driving', 'Rowing', 'Hiking', 'Tree Climbing',
      'Flying a Kite', 'Fishing', 'Archery', 'Basketball', 'Soccer', 'Badminton', 'Ping Pong', 'Tennis',
      'Golf', 'Weightlifting', 'Boxing', 'Dancing', 'Ballet', 'Playing Piano', 'Playing Violin', 'Playing Guitar',
      'Drumming', 'Playing Trumpet', 'Singing', 'Taking a Photo', 'Selfie', 'Phone Call', 'Knocking', 'Sweeping',
      'Mopping', 'Washing Dishes', 'Chopping', 'Stir Frying', 'Sipping Soup', 'Blowing Candles', 'Unwrapping', 'Sleeping',
    ],
  },
  job: {
    zh: [
      '医生', '护士', '牙医', '老师', '警察', '消防员', '厨师', '面包师',
      '服务员', '理发师', '裁缝', '画家', '摄影师', '歌手', '舞者', '演员',
      '魔术师', '小丑', '宇航员', '飞行员', '船长', '司机', '快递员', '外卖员',
      '建筑工人', '木匠', '电工', '水管工', '修理工', '农民', '园丁', '渔夫',
      '科学家', '程序员', '记者', '主持人', '裁判', '教练', '救生员', '兽医',
      '药剂师', '图书管理员', '导游', '侦探', '法官', '律师', '会计', '设计师',
      '雕塑家', '陶艺师', '音乐家', '指挥家', '杂技演员', '驯兽师', '登山向导', '邮递员',
      '收银员', '保安', '清洁工', '化妆师', '瑜伽教练', '糕点师', '花艺师', '考古学家',
    ],
    en: [
      'Doctor', 'Nurse', 'Dentist', 'Teacher', 'Police Officer', 'Firefighter', 'Chef', 'Baker',
      'Waiter', 'Barber', 'Tailor', 'Painter', 'Photographer', 'Singer', 'Dancer', 'Actor',
      'Magician', 'Clown', 'Astronaut', 'Pilot', 'Captain', 'Driver', 'Courier', 'Delivery Rider',
      'Builder', 'Carpenter', 'Electrician', 'Plumber', 'Mechanic', 'Farmer', 'Gardener', 'Fisherman',
      'Scientist', 'Programmer', 'Reporter', 'TV Host', 'Referee', 'Coach', 'Lifeguard', 'Vet',
      'Pharmacist', 'Librarian', 'Tour Guide', 'Detective', 'Judge', 'Lawyer', 'Accountant', 'Designer',
      'Sculptor', 'Potter', 'Musician', 'Conductor', 'Acrobat', 'Animal Trainer', 'Mountain Guide', 'Mail Carrier',
      'Cashier', 'Security Guard', 'Cleaner', 'Makeup Artist', 'Yoga Teacher', 'Pastry Chef', 'Florist', 'Archaeologist',
    ],
  },
  life: {
    zh: [
      '闹钟', '雨伞', '牙刷', '毛巾', '吹风机', '剪刀', '钥匙', '钱包',
      '眼镜', '太阳镜', '手表', '背包', '行李箱', '手机', '耳机', '相机',
      '电视', '遥控器', '空调', '电风扇', '冰箱', '洗衣机', '微波炉', '电饭煲',
      '吸尘器', '扫帚', '垃圾桶', '枕头', '被子', '台灯', '手电筒', '蜡烛',
      '打火机', '放大镜', '望远镜', '指南针', '地图', '日历', '笔记本', '铅笔',
      '橡皮擦', '订书机', '胶水', '算盘', '计算器', '水杯', '保温杯', '筷子',
      '勺子', '叉子', '盘子', '锅铲', '菜刀', '砧板', '创可贴', '体温计',
      '口罩', '充电宝', '鼠标', '键盘', '滑板', '轮椅', '婴儿车', '帐篷',
    ],
    en: [
      'Alarm Clock', 'Umbrella', 'Toothbrush', 'Towel', 'Hair Dryer', 'Scissors', 'Key', 'Wallet',
      'Glasses', 'Sunglasses', 'Wristwatch', 'Backpack', 'Suitcase', 'Smartphone', 'Headphones', 'Camera',
      'Television', 'Remote Control', 'Air Conditioner', 'Electric Fan', 'Fridge', 'Washing Machine', 'Microwave', 'Rice Cooker',
      'Vacuum Cleaner', 'Broom', 'Trash Can', 'Pillow', 'Blanket', 'Desk Lamp', 'Flashlight', 'Candle',
      'Lighter', 'Magnifying Glass', 'Binoculars', 'Compass', 'Map', 'Calendar', 'Notebook', 'Pencil',
      'Eraser', 'Stapler', 'Glue Stick', 'Abacus', 'Calculator', 'Drinking Cup', 'Thermos', 'Chopsticks',
      'Spoon', 'Fork', 'Plate', 'Spatula', 'Kitchen Knife', 'Cutting Board', 'Bandage', 'Thermometer',
      'Face Mask', 'Power Bank', 'Computer Mouse', 'Keyboard', 'Skateboard', 'Wheelchair', 'Stroller', 'Tent',
    ],
  },
  place: {
    zh: [
      '学校', '医院', '图书馆', '超市', '菜市场', '餐厅', '咖啡馆', '面包店',
      '电影院', '游乐园', '动物园', '水族馆', '博物馆', '美术馆', '体育馆', '游泳池',
      '健身房', '公园', '广场', '海滩', '森林', '沙漠', '雪山', '火山',
      '瀑布', '岛屿', '露营地', '农场', '果园', '火车站', '飞机场', '地铁站',
      '公交站', '港口', '加油站', '停车场', '银行', '邮局', '警察局', '消防局',
      '理发店', '书店', '玩具店', '花店', '药店', '酒店', '民宿', '教堂',
      '寺庙', '城堡', '灯塔', '操场', '大桥', '太空站', '潜水艇', '实验室',
      '录音棚', '舞台', '擂台', '滑雪场', '溜冰场', '温泉', '夜市', '温室',
    ],
    en: [
      'School', 'Hospital', 'Library', 'Supermarket', 'Food Market', 'Restaurant', 'Cafe', 'Bakery',
      'Cinema', 'Amusement Park', 'Zoo', 'Aquarium', 'Museum', 'Art Gallery', 'Stadium', 'Swimming Pool',
      'Gym', 'Park', 'Town Square', 'Beach', 'Forest', 'Desert', 'Snow Mountain', 'Volcano',
      'Waterfall', 'Island', 'Campsite', 'Farm', 'Orchard', 'Train Station', 'Airport', 'Subway Station',
      'Bus Stop', 'Harbor', 'Gas Station', 'Parking Lot', 'Bank', 'Post Office', 'Police Station', 'Fire Station',
      'Barbershop', 'Bookstore', 'Toy Shop', 'Flower Shop', 'Pharmacy', 'Hotel', 'Guesthouse', 'Church',
      'Temple', 'Castle', 'Lighthouse', 'Playground', 'Bridge', 'Space Station', 'Submarine', 'Laboratory',
      'Recording Studio', 'Theater Stage', 'Boxing Ring', 'Ski Resort', 'Ice Rink', 'Hot Spring', 'Night Market', 'Greenhouse',
    ],
  },
};

function getWords(pack, lang) {
  const of = (cat) => (BANKS[lang] ? BANKS[lang].charades[cat] : PACKS[cat][lang === 'en' ? 'en' : 'zh']);
  if (CATEGORIES.includes(pack)) {
    return of(pack).slice();
  }
  const all = [];
  for (const cat of CATEGORIES) {
    all.push(...of(cat));
  }
  return all;
}

module.exports = {
  CATEGORIES,
  PACKS,
  getWords,
};
