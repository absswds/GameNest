// public/js/rule-demos.js
// Step-by-step demonstration data, one entry per game (pure data, no animation code).
(function() {
  window.RULE_DEMOS = {
    doudizhu: {
      scene: 'cards',
      steps: [
        {
          zh: '三个人打牌。抢到地主的人多拿 3 张底牌，另外两人是农民，一起对付他。',
          en: 'Three players: the Landlord takes 3 kitty cards, and the two Peasants team up.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 20, text: '农民甲', enText: 'Peasant A' },
            { id: 'p2', k: 'man', x: 82, y: 20, text: '农民乙', enText: 'Peasant B' },
            { id: 'p0', k: 'man', x: 50, y: 80, text: '地主', enText: 'Landlord' },
            { id: 'k1', k: 'card', x: 38, y: 48, back: true },
            { id: 'k2', k: 'card', x: 50, y: 48, back: true },
            { id: 'k3', k: 'card', x: 62, y: 48, back: true }
          ]
        },
        {
          zh: '地主先出，比如一对 5。',
          en: 'The Landlord leads first, for example a pair of 5s.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 20, text: '农民甲', enText: 'Peasant A' },
            { id: 'p2', k: 'man', x: 82, y: 20, text: '农民乙', enText: 'Peasant B' },
            { id: 'p0', k: 'man', x: 50, y: 80, text: '地主', enText: 'Landlord' },
            { id: 'c5a', k: 'card', x: 44, y: 46, text: '5', suit: 's' },
            { id: 'c5b', k: 'card', x: 56, y: 46, text: '5', suit: 'h' }
          ]
        },
        {
          zh: '后面的人要出同样的牌型、更大的牌，比如一对 9；压不住就点「过」。',
          en: 'Next players must play a higher pair like two 9s, or tap Pass.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 20, text: '农民甲', enText: 'Peasant A' },
            { id: 'p2', k: 'man', x: 82, y: 20, text: '农民乙', enText: 'Peasant B' },
            { id: 'p0', k: 'man', x: 50, y: 80, text: '地主', enText: 'Landlord' },
            { id: 'c5a', k: 'card', x: 32, y: 50, text: '5', suit: 's' },
            { id: 'c5b', k: 'card', x: 43, y: 50, text: '5', suit: 'h' },
            { id: 'c9a', k: 'card', x: 57, y: 50, text: '9', suit: 'c' },
            { id: 'c9b', k: 'card', x: 68, y: 50, text: '9', suit: 'd' },
            { id: 'passLbl', k: 'label', x: 85, y: 54, text: '过', enText: 'Pass' }
          ]
        },
        {
          zh: '四张一样的是炸弹，能压普通牌；大王加小王是火箭，最大。',
          en: 'Four of a kind is a Bomb; Red plus Black Joker is a Rocket, the strongest play.',
          items: [
            { id: 'b1', k: 'card', x: 14, y: 42, text: '8', suit: 's' },
            { id: 'b2', k: 'card', x: 25, y: 42, text: '8', suit: 'h' },
            { id: 'b3', k: 'card', x: 36, y: 42, text: '8', suit: 'c' },
            { id: 'b4', k: 'card', x: 47, y: 42, text: '8', suit: 'd' },
            { id: 'bombLbl', k: 'label', x: 30, y: 76, text: '炸弹', enText: 'Bomb', tone: 'warn' },
            { id: 'sj', k: 'card', x: 68, y: 42, text: '小王', enText: 'joker', color: 'black' },
            { id: 'bj', k: 'card', x: 81, y: 42, text: '大王', enText: 'JOKER', color: 'red' },
            { id: 'rocketLbl', k: 'label', x: 74, y: 76, text: '火箭', enText: 'Rocket', tone: 'good' }
          ]
        },
        {
          zh: '地主先出完，地主赢；任意一个农民先出完，两个农民一起赢。',
          en: 'Landlord wins by emptying first; if either Peasant empties first, both Peasants win.',
          items: [
            { id: 'p1', k: 'man', x: 24, y: 30, text: '农民甲', enText: 'Peasant A' },
            { id: 'p2', k: 'man', x: 76, y: 30, text: '农民乙', enText: 'Peasant B' },
            { id: 'p0', k: 'man', x: 50, y: 78, text: '地主', enText: 'Landlord' },
            { id: 'teamLbl', k: 'label', x: 50, y: 24, text: '农民同队', enText: 'Peasants Team', tone: 'good' },
            { id: 'winLbl', k: 'label', x: 50, y: 50, text: '先出完即胜', enText: 'Empty Hand Wins' }
          ]
        }
      ]
    },

    gomoku: {
      scene: 'grid',
      cols: 7,
      rows: 5,
      steps: [
        {
          zh: '黑棋先下，两人轮流把棋子放在交叉点上。',
          en: 'Black goes first, and players take turns placing stones on intersections.',
          items: [
            { id: 'b1', k: 'stone', x: 50, y: 50, color: 'black' }
          ]
        },
        {
          zh: '放下的棋子不能移动，也没有吃子。',
          en: 'Placed stones never move, and there are no captures.',
          items: [
            { id: 'b1', k: 'stone', x: 50, y: 50, color: 'black' },
            { id: 'w1', k: 'stone', x: 38, y: 33, color: 'white' },
            { id: 'b2', k: 'stone', x: 38, y: 50, color: 'black' },
            { id: 'w2', k: 'stone', x: 50, y: 67, color: 'white' }
          ]
        },
        {
          zh: '三颗连着、两头都空，对方就该来堵了。',
          en: 'Three in a row with both ends open should be blocked right away.',
          items: [
            { id: 'b1', k: 'stone', x: 50, y: 50, color: 'black' },
            { id: 'w1', k: 'stone', x: 38, y: 33, color: 'white' },
            { id: 'b2', k: 'stone', x: 38, y: 50, color: 'black' },
            { id: 'w2', k: 'stone', x: 50, y: 67, color: 'white' },
            { id: 'b3', k: 'stone', x: 62, y: 50, color: 'black' }
          ]
        },
        {
          zh: '横、竖、斜，先连成五颗的人赢。',
          en: 'First to line up five stones horizontally, vertically or diagonally wins.',
          items: [
            { id: 'b1', k: 'stone', x: 50, y: 50, color: 'black' },
            { id: 'w1', k: 'stone', x: 38, y: 33, color: 'white' },
            { id: 'b2', k: 'stone', x: 38, y: 50, color: 'black' },
            { id: 'w2', k: 'stone', x: 50, y: 67, color: 'white' },
            { id: 'b3', k: 'stone', x: 62, y: 50, color: 'black' },
            { id: 'w3', k: 'stone', x: 74, y: 50, color: 'white' },
            { id: 'b4', k: 'stone', x: 62, y: 33, color: 'black' },
            { id: 'w4', k: 'stone', x: 26, y: 50, color: 'white' },
            { id: 'b5', k: 'stone', x: 38, y: 67, color: 'black' },
            { id: 'w5', k: 'stone', x: 14, y: 50, color: 'white' },
            { id: 'b6', k: 'stone', x: 74, y: 16, color: 'black' },
            { id: 'w6', k: 'stone', x: 86, y: 50, color: 'white' },
            { id: 'b7', k: 'stone', x: 26, y: 84, color: 'black' },
            { id: 'winline', k: 'line', x: 50, y: 50, x1: 26, y1: 84, x2: 74, y2: 16 }
          ]
        }
      ]
    },

    chinesechess: {
      scene: 'grid',
      cols: 9,
      rows: 6,
      river: true,
      steps: [
        {
          zh: '红棋先走，两人轮流走一步。',
          en: 'Red moves first, and players take turns moving one piece.',
          items: [
            { id: 'bk', k: 'xq', x: 50, y: 14, text: '将', color: 'black' },
            { id: 'rk', k: 'xq', x: 60, y: 86, text: '帅', color: 'red' },
            { id: 'rc', k: 'xq', x: 20, y: 86, text: '车', color: 'red' },
            { id: 'bp', k: 'xq', x: 30, y: 42, text: '卒', color: 'black' },
            { id: 'rp', k: 'xq', x: 70, y: 58, text: '兵', color: 'red' }
          ]
        },
        {
          zh: '车走直线，走多远都行，但不能跳过棋子。',
          en: 'The Chariot moves any distance in a straight line, but cannot jump over pieces.',
          items: [
            { id: 'bk', k: 'xq', x: 50, y: 14, text: '将', color: 'black' },
            { id: 'rk', k: 'xq', x: 60, y: 86, text: '帅', color: 'red' },
            { id: 'rc', k: 'xq', x: 20, y: 28, text: '车', color: 'red' },
            { id: 'bp', k: 'xq', x: 30, y: 42, text: '卒', color: 'black' },
            { id: 'rp', k: 'xq', x: 70, y: 58, text: '兵', color: 'red' }
          ]
        },
        {
          zh: '马走「日」字；旁边紧挨着的那一格有子，就被绊住腿。',
          en: 'The Horse moves in an L shape, unless an adjacent piece blocks its first step.',
          items: [
            { id: 'bk', k: 'xq', x: 50, y: 14, text: '将', color: 'black' },
            { id: 'rk', k: 'xq', x: 60, y: 86, text: '帅', color: 'red' },
            { id: 'rh', k: 'xq', x: 40, y: 72, text: '马', color: 'red' },
            { id: 'bp', k: 'xq', x: 40, y: 58, text: '卒', color: 'black' },
            { id: 'blockLbl', k: 'label', x: 57, y: 58, text: '绊马腿', enText: 'Blocked', tone: 'warn' }
          ]
        },
        {
          zh: '炮吃子时，中间必须正好隔着一个棋子。',
          en: 'The Cannon captures by jumping over exactly one piece in between.',
          items: [
            { id: 'bk', k: 'xq', x: 50, y: 14, text: '将', color: 'black' },
            { id: 'rk', k: 'xq', x: 60, y: 86, text: '帅', color: 'red' },
            { id: 'rpao', k: 'xq', x: 30, y: 72, text: '炮', color: 'red' },
            { id: 'screen', k: 'xq', x: 30, y: 42, text: '兵', color: 'red' },
            { id: 'btarget', k: 'xq', x: 30, y: 14, text: '马', color: 'black' },
            { id: 'screenLbl', k: 'label', x: 14, y: 42, text: '炮架', enText: 'Screen' },
            { id: 'hitLbl', k: 'label', x: 13, y: 14, text: '隔子吃', enText: 'Capture', tone: 'good' }
          ]
        },
        {
          zh: '让对方的将（帅）无处可逃，你就赢了。',
          en: 'Trap the enemy General with no legal escape to win the game.',
          items: [
            { id: 'bk', k: 'xq', x: 50, y: 14, text: '将', color: 'black' },
            { id: 'rc', k: 'xq', x: 10, y: 14, text: '车', color: 'red' },
            { id: 'rc2', k: 'xq', x: 90, y: 28, text: '车', color: 'red' },
            { id: 'rk', k: 'xq', x: 60, y: 86, text: '帅', color: 'red' },
            { id: 'winLbl', k: 'label', x: 50, y: 50, text: '将死', enText: 'Checkmate', tone: 'good' }
          ]
        }
      ]
    },

    uno: {
      scene: 'cards',
      steps: [
        {
          zh: '轮到你时，出一张和桌上那张同颜色、同数字或同符号的牌（万能牌随时能出）。',
          en: 'On your turn, match the top card by colour, number or symbol, or play a Wild.',
          items: [
            { id: 'pile', k: 'uno', x: 24, y: 32, back: true },
            { id: 'top5', k: 'uno', x: 50, y: 32, color: 'red', text: '5' },
            { id: 'h_r8', k: 'uno', x: 29, y: 74, color: 'red', text: '8' },
            { id: 'h_b8', k: 'uno', x: 43, y: 74, color: 'blue', text: '8' },
            { id: 'h_g2', k: 'uno', x: 57, y: 74, color: 'green', text: '2' },
            { id: 'h_y9', k: 'uno', x: 71, y: 74, color: 'yellow', text: '9' }
          ]
        },
        {
          zh: '数字一样也行：红 8 上面可以放蓝 8。',
          en: 'Matching the number works too: a Blue 8 can go on a Red 8.',
          items: [
            { id: 'pile', k: 'uno', x: 24, y: 32, back: true },
            { id: 'h_r8', k: 'uno', x: 46, y: 32, color: 'red', text: '8' },
            { id: 'h_b8', k: 'uno', x: 58, y: 36, color: 'blue', text: '8' },
            { id: 'h_g2', k: 'uno', x: 43, y: 74, color: 'green', text: '2' },
            { id: 'h_y9', k: 'uno', x: 57, y: 74, color: 'yellow', text: '9' }
          ]
        },
        {
          zh: '没有能出的牌时摸 1 张，摸完就结束回合。',
          en: 'With no playable card, draw 1 card and your turn ends.',
          items: [
            { id: 'pile', k: 'uno', x: 24, y: 32, back: true },
            { id: 'h_b8', k: 'uno', x: 50, y: 32, color: 'blue', text: '8' },
            { id: 'h_g2', k: 'uno', x: 50, y: 74, color: 'green', text: '2' },
            { id: 'h_y9', k: 'uno', x: 64, y: 74, color: 'yellow', text: '9' },
            { id: 'drawn', k: 'uno', x: 78, y: 74, back: true },
            { id: 'drawLbl', k: 'label', x: 24, y: 62, text: '摸 1 张', enText: 'Draw 1' }
          ]
        },
        {
          zh: '功能牌能让下家跳过、反转方向或加摸牌；黑色牌可以改颜色。',
          en: 'Action cards skip, reverse or add draw penalties; black Wild cards set a new colour.',
          items: [
            { id: 'act1', k: 'uno', x: 20, y: 48, color: 'blue', text: '跳过', enText: 'Skip' },
            { id: 'act2', k: 'uno', x: 40, y: 48, color: 'green', text: '反转', enText: 'Rev' },
            { id: 'act3', k: 'uno', x: 60, y: 48, color: 'red', text: '+2' },
            { id: 'act4', k: 'uno', x: 80, y: 48, color: 'black', text: '改色', enText: 'Wild' }
          ]
        },
        {
          zh: '打到只剩一张前记得在自己回合喊「UNO」，先出完的人赢。',
          en: 'Call UNO on your turn before dropping to one card; first empty hand wins.',
          items: [
            { id: 'h_y7', k: 'uno', x: 38, y: 58, color: 'yellow', text: '7' },
            { id: 'h_y3', k: 'uno', x: 52, y: 58, color: 'yellow', text: '3' },
            { id: 'unoLbl', k: 'label', x: 68, y: 32, text: 'UNO!', enText: 'UNO!', tone: 'warn' }
          ]
        }
      ]
    },

    mole: {
      scene: 'people',
      steps: [
        {
          zh: '大家是一队人，但里面混着几个互相认识的内鬼。',
          en: 'You are one crew, but some of you are moles who know each other.',
          items: [
            { id: 'm1', k: 'man', x: 17, y: 34, text: '队员', enText: 'Crew' },
            { id: 'm2', k: 'man', x: 39, y: 34, text: '内鬼', enText: 'Mole' },
            { id: 'm3', k: 'man', x: 61, y: 34, text: '线人', enText: 'Informant' },
            { id: 'm4', k: 'man', x: 83, y: 34, text: '内鬼', enText: 'Mole' },
            { id: 'l1', k: 'label', x: 50, y: 74, text: '线人知道谁是内鬼', enText: 'Sees the moles', tone: 'warn' }
          ]
        },
        {
          zh: '队长挑几个人去做任务，可以边听大家讨论边挑。',
          en: 'The leader listens to the talk and picks people for the mission.',
          items: [
            { id: 'm1', k: 'man', x: 17, y: 34, text: '队长', enText: 'Leader' },
            { id: 'm2', k: 'man', x: 39, y: 34, text: '玩家 2', enText: 'P2' },
            { id: 'm3', k: 'man', x: 61, y: 34, text: '玩家 3', enText: 'P3' },
            { id: 'm4', k: 'man', x: 83, y: 34, text: '玩家 4', enText: 'P4' },
            { id: 'l2', k: 'label', x: 28, y: 74, text: '这次派他们', enText: 'Going', tone: 'good' },
            { id: 'l3', k: 'label', x: 72, y: 74, text: '留下', enText: 'Staying' }
          ]
        },
        {
          zh: '所有人一起投票。超过一半同意才出发，否则换队长。',
          en: 'All vote at once. More than half must agree, or the next player leads.',
          items: [
            { id: 'm1', k: 'man', x: 17, y: 34, text: '队长', enText: 'Leader' },
            { id: 'm2', k: 'man', x: 39, y: 34, text: '玩家 2', enText: 'P2' },
            { id: 'm3', k: 'man', x: 61, y: 34, text: '玩家 3', enText: 'P3' },
            { id: 'm4', k: 'man', x: 83, y: 34, text: '玩家 4', enText: 'P4' },
            { id: 'v0', k: 'label', x: 17, y: 74, text: '同意', enText: 'Yes', tone: 'good' },
            { id: 'v1', k: 'label', x: 39, y: 74, text: '同意', enText: 'Yes', tone: 'good' },
            { id: 'v2', k: 'label', x: 61, y: 74, text: '同意', enText: 'Yes', tone: 'good' },
            { id: 'v3', k: 'label', x: 83, y: 74, text: '反对', enText: 'No', tone: 'bad' }
          ]
        },
        {
          zh: '队伍悄悄出牌。只要有一张失败，这次任务就失败。',
          en: 'The team plays cards in secret. One fail card spoils the mission.',
          items: [
            { id: 'c1', k: 'card', x: 28, y: 36, back: true },
            { id: 'c2', k: 'card', x: 72, y: 36, back: true },
            { id: 'r1', k: 'label', x: 28, y: 74, text: '完成任务', enText: 'Done', tone: 'good' },
            { id: 'r2', k: 'label', x: 72, y: 74, text: '搞破坏', enText: 'Spoiled', tone: 'bad' }
          ]
        },
        {
          zh: '成功三次队员赢。但内鬼若认出线人，就能翻盘。',
          en: 'Three clean missions win, unless the moles then name the informant.',
          items: [
            { id: 'm1', k: 'man', x: 17, y: 34, text: '队员', enText: 'Crew' },
            { id: 'm2', k: 'man', x: 39, y: 34, text: '内鬼', enText: 'Mole' },
            { id: 'm3', k: 'man', x: 61, y: 34, text: '线人', enText: 'Informant' },
            { id: 'm4', k: 'man', x: 83, y: 34, text: '内鬼', enText: 'Mole' },
            { id: 'g1', k: 'label', x: 50, y: 74, text: '内鬼最后指一人：是线人吗？', enText: 'Who is it?', tone: 'warn' }
          ]
        }
      ]
    },

    codewords: {
      scene: 'people',
      steps: [
        {
          zh: '桌上摆着一堆词，两队各有几个，谁先找齐谁赢。',
          en: 'Each team owns some of the words on the table. Find yours first.',
          items: [
            { id: 'w1', k: 'label', x: 18, y: 30, text: '老虎', enText: 'Tiger' },
            { id: 'w2', k: 'label', x: 50, y: 30, text: '月亮', enText: 'Moon' },
            { id: 'w3', k: 'label', x: 82, y: 30, text: '企鹅', enText: 'Penguin' },
            { id: 'w4', k: 'label', x: 18, y: 56, text: '蛋糕', enText: 'Cake' },
            { id: 'w5', k: 'label', x: 50, y: 56, text: '鲨鱼', enText: 'Shark' },
            { id: 'w6', k: 'label', x: 82, y: 56, text: '钥匙', enText: 'Key' }
          ]
        },
        {
          zh: '只有情报员看得到颜色：绿的是自己队，红的是陷阱。',
          en: 'Only the contact sees the colours: green is ours, red is the trap.',
          items: [
            { id: 'w1', k: 'label', x: 18, y: 30, text: '老虎', enText: 'Tiger', tone: 'good' },
            { id: 'w2', k: 'label', x: 50, y: 30, text: '月亮', enText: 'Moon' },
            { id: 'w3', k: 'label', x: 82, y: 30, text: '企鹅', enText: 'Penguin', tone: 'good' },
            { id: 'w4', k: 'label', x: 18, y: 56, text: '蛋糕', enText: 'Cake', tone: 'blue' },
            { id: 'w5', k: 'label', x: 50, y: 56, text: '鲨鱼', enText: 'Shark', tone: 'good' },
            { id: 'w6', k: 'label', x: 82, y: 56, text: '钥匙', enText: 'Key', tone: 'bad' }
          ]
        },
        {
          zh: '情报员说一个词和一个数字，把几个词连起来。',
          en: 'The contact links several of them with one word and a number.',
          items: [
            { id: 'w1', k: 'label', x: 18, y: 30, text: '老虎', enText: 'Tiger', tone: 'good' },
            { id: 'w2', k: 'label', x: 50, y: 30, text: '月亮', enText: 'Moon' },
            { id: 'w3', k: 'label', x: 82, y: 30, text: '企鹅', enText: 'Penguin', tone: 'good' },
            { id: 'w4', k: 'label', x: 18, y: 56, text: '蛋糕', enText: 'Cake', tone: 'blue' },
            { id: 'w5', k: 'label', x: 50, y: 56, text: '鲨鱼', enText: 'Shark', tone: 'good' },
            { id: 'w6', k: 'label', x: 82, y: 56, text: '钥匙', enText: 'Key', tone: 'bad' },
            { id: 'clue', k: 'label', x: 50, y: 82, text: '暗号：动物 3', enText: 'Animal 3', tone: 'warn' }
          ]
        },
        {
          zh: '队友商量后翻牌。翻对了可以接着翻。',
          en: 'The team talks and turns cards over. Right ones let you go on.',
          items: [
            { id: 'w1', k: 'label', x: 18, y: 30, text: '老虎', enText: 'Tiger', tone: 'good' },
            { id: 'w2', k: 'label', x: 50, y: 30, text: '月亮', enText: 'Moon' },
            { id: 'w3', k: 'label', x: 82, y: 30, text: '企鹅', enText: 'Penguin', tone: 'good' },
            { id: 'w4', k: 'label', x: 18, y: 56, text: '蛋糕', enText: 'Cake' },
            { id: 'w5', k: 'label', x: 50, y: 56, text: '鲨鱼', enText: 'Shark' },
            { id: 'w6', k: 'label', x: 82, y: 56, text: '钥匙', enText: 'Key' },
            { id: 'clue', k: 'label', x: 50, y: 82, text: '暗号：动物 3', enText: 'Animal 3', tone: 'warn' }
          ]
        },
        {
          zh: '翻错就换对面。翻到陷阱，整队马上输。',
          en: 'A wrong card ends the turn. The trap loses the game at once.',
          items: [
            { id: 'w1', k: 'label', x: 18, y: 30, text: '老虎', enText: 'Tiger', tone: 'good' },
            { id: 'w2', k: 'label', x: 50, y: 30, text: '月亮', enText: 'Moon' },
            { id: 'w3', k: 'label', x: 82, y: 30, text: '企鹅', enText: 'Penguin', tone: 'good' },
            { id: 'w4', k: 'label', x: 18, y: 56, text: '蛋糕', enText: 'Cake' },
            { id: 'w5', k: 'label', x: 50, y: 56, text: '鲨鱼', enText: 'Shark' },
            { id: 'w6', k: 'label', x: 82, y: 56, text: '钥匙', enText: 'Key', tone: 'bad' },
            { id: 'end', k: 'label', x: 50, y: 82, text: '翻到陷阱：输了', enText: 'Trap: you lose', tone: 'bad' }
          ]
        }
      ]
    },

    undercover: {
      scene: 'people',
      steps: [
        {
          zh: '每人拿到一个词。大多数人的词一样，卧底的词很像但不一样。',
          en: 'Everyone gets a word: most share the same word, while the Undercover gets a close one.',
          items: [
            { id: 'm1', k: 'man', x: 17, y: 34, text: '玩家 1', enText: 'P1' },
            { id: 'm2', k: 'man', x: 39, y: 34, text: '玩家 2', enText: 'P2' },
            { id: 'm3', k: 'man', x: 61, y: 34, text: '玩家 3', enText: 'P3' },
            { id: 'm4', k: 'man', x: 83, y: 34, text: '玩家 4', enText: 'P4' },
            { id: 'w1', k: 'card', x: 17, y: 74, back: true },
            { id: 'w2', k: 'card', x: 39, y: 74, back: true },
            { id: 'w3', k: 'card', x: 61, y: 74, back: true },
            { id: 'w4', k: 'card', x: 83, y: 74, back: true }
          ]
        },
        {
          zh: '轮流用一句话形容自己的词，别直接说出来。',
          en: 'Take turns giving a one-line clue without saying the word itself.',
          items: [
            { id: 'm1', k: 'man', x: 17, y: 34, text: '玩家 1', enText: 'P1' },
            { id: 'm2', k: 'man', x: 39, y: 34, text: '玩家 2', enText: 'P2' },
            { id: 'm3', k: 'man', x: 61, y: 34, text: '玩家 3', enText: 'P3' },
            { id: 'm4', k: 'man', x: 83, y: 34, text: '玩家 4', enText: 'P4' },
            { id: 'c1', k: 'label', x: 17, y: 72, text: '很甜', enText: 'Sweet' },
            { id: 'c2', k: 'label', x: 39, y: 72, text: '黄色的', enText: 'Yellow' },
            { id: 'c3', k: 'label', x: 61, y: 72, text: '弯弯的', enText: 'Curved' },
            { id: 'c4', k: 'label', x: 83, y: 72, text: '圆圆的', enText: 'Round' }
          ]
        },
        {
          zh: '大家投票，票数最多的人出局。',
          en: 'Everyone votes, and the player with the most votes is eliminated.',
          items: [
            { id: 'm1', k: 'man', x: 17, y: 40, text: '玩家 1', enText: 'P1' },
            { id: 'm2', k: 'man', x: 39, y: 40, text: '玩家 2', enText: 'P2' },
            { id: 'm3', k: 'man', x: 61, y: 40, text: '玩家 3', enText: 'P3' },
            { id: 'm4', k: 'man', x: 83, y: 40, text: '玩家 4', enText: 'P4', out: true },
            { id: 'outLbl', k: 'label', x: 83, y: 76, text: '出局', enText: 'Out', tone: 'bad' }
          ]
        },
        {
          zh: '卧底全部出局，平民赢；场上只剩 3 人及以下还有卧底，卧底赢。',
          en: 'Civilians win when all Undercovers are out; Undercovers win if 3 or fewer remain with one alive.',
          items: [
            { id: 'm1', k: 'man', x: 24, y: 38, text: '平民', enText: 'Civilian' },
            { id: 'm2', k: 'man', x: 50, y: 38, text: '平民', enText: 'Civilian' },
            { id: 'm3', k: 'man', x: 76, y: 38, text: '卧底', enText: 'Undercover' },
            { id: 'civWin', k: 'label', x: 27, y: 74, text: '平民胜', enText: 'Civilians win', tone: 'good' },
            { id: 'ucWin', k: 'label', x: 75, y: 74, text: '卧底胜', enText: 'Undercover wins', tone: 'warn' }
          ]
        }
      ]
    },

    werewolf: {
      scene: 'people',
      steps: [
        {
          zh: '每人拿一张身份牌，只有自己能看。有狼人，也有好人。',
          en: 'Everyone gets a hidden role card: some are Wolves, and the rest are on the Village side.',
          items: [
            { id: 'wp1', k: 'man', x: 17, y: 34, text: '玩家 1', enText: 'P1' },
            { id: 'wp2', k: 'man', x: 39, y: 34, text: '玩家 2', enText: 'P2' },
            { id: 'wp3', k: 'man', x: 61, y: 34, text: '玩家 3', enText: 'P3' },
            { id: 'wp4', k: 'man', x: 83, y: 34, text: '玩家 4', enText: 'P4' },
            { id: 'rc1', k: 'card', x: 17, y: 74, back: true },
            { id: 'rc2', k: 'card', x: 39, y: 74, back: true },
            { id: 'rc3', k: 'card', x: 61, y: 74, back: true },
            { id: 'rc4', k: 'card', x: 83, y: 74, back: true }
          ]
        },
        {
          zh: '天黑了：狼人一起选一个人，预言家可以查一个人是不是狼。',
          en: 'At night, Wolves pick a target together, and the Seer checks if one player is a Wolf.',
          items: [
            { id: 'wp1', k: 'man', x: 22, y: 34, text: '狼人', enText: 'Wolf' },
            { id: 'wp2', k: 'man', x: 50, y: 34, text: '预言家', enText: 'Seer' },
            { id: 'wp3', k: 'man', x: 78, y: 34, text: '平民', enText: 'Villager' },
            { id: 'nightLbl', k: 'label', x: 22, y: 72, text: '天黑出刀', enText: 'Night target', tone: 'warn' },
            { id: 'checkLbl', k: 'label', x: 64, y: 72, text: '查验身份', enText: 'Seer check' }
          ]
        },
        {
          zh: '天亮了：公布昨晚谁出局，大家轮流发言。',
          en: 'At dawn, night deaths are announced, and surviving players speak in turn.',
          items: [
            { id: 'wp1', k: 'man', x: 17, y: 40, text: '玩家 1', enText: 'P1' },
            { id: 'wp2', k: 'man', x: 39, y: 40, text: '玩家 2', enText: 'P2' },
            { id: 'wp3', k: 'man', x: 61, y: 40, text: '玩家 3', enText: 'P3', out: true },
            { id: 'wp4', k: 'man', x: 83, y: 40, text: '玩家 4', enText: 'P4' },
            { id: 'talkLbl', k: 'label', x: 28, y: 76, text: '轮流发言', enText: 'Speak in turn' }
          ]
        },
        {
          zh: '投票选出最可疑的人，票数最多的出局。',
          en: 'Vote for the most suspicious player; the one with the most votes is exiled.',
          items: [
            { id: 'wp1', k: 'man', x: 17, y: 40, text: '玩家 1', enText: 'P1', out: true },
            { id: 'wp2', k: 'man', x: 39, y: 40, text: '玩家 2', enText: 'P2' },
            { id: 'wp3', k: 'man', x: 61, y: 40, text: '玩家 3', enText: 'P3', out: true },
            { id: 'wp4', k: 'man', x: 83, y: 40, text: '玩家 4', enText: 'P4' },
            { id: 'exileLbl', k: 'label', x: 17, y: 76, text: '放逐出局', enText: 'Exiled', tone: 'bad' }
          ]
        },
        {
          zh: '狼人全部出局，好人赢；神职或平民任意一边全灭，狼人赢。',
          en: 'Village wins when all Wolves are out; Wolves win when all special roles or all villagers are out.',
          items: [
            { id: 'wp2', k: 'man', x: 32, y: 38, text: '好人', enText: 'Village' },
            { id: 'wp4', k: 'man', x: 68, y: 38, text: '狼人', enText: 'Wolves' },
            { id: 'goodWin', k: 'label', x: 32, y: 74, text: '好人胜', enText: 'Village wins', tone: 'good' },
            { id: 'wolfWin', k: 'label', x: 68, y: 74, text: '狼人胜', enText: 'Wolves win', tone: 'bad' }
          ]
        }
      ]
    },

    paodekuai: {
      scene: 'cards',
      steps: [
        {
          zh: '先把手里的牌出完就赢。',
          en: 'Empty your hand first to win the round.',
          items: [
            { id: 'c3', k: 'card', x: 24, y: 54, text: '3', suit: 's' },
            { id: 'c4', k: 'card', x: 37, y: 54, text: '4', suit: 'h' },
            { id: 'c5', k: 'card', x: 50, y: 54, text: '5', suit: 'c' },
            { id: 'c6', k: 'card', x: 63, y: 54, text: '6', suit: 'd' },
            { id: 'c7', k: 'card', x: 76, y: 54, text: '7', suit: 's' },
            { id: 'goalLbl', k: 'label', x: 50, y: 22, text: '最快出完手牌', enText: 'Empty hand first', tone: 'good' }
          ]
        },
        {
          zh: '先出一组顺子，比如 3 到 7。',
          en: 'Lead a straight, such as 3 through 7.',
          items: [
            { id: 'c3', k: 'card', x: 24, y: 40, text: '3', suit: 's' },
            { id: 'c4', k: 'card', x: 37, y: 40, text: '4', suit: 'h' },
            { id: 'c5', k: 'card', x: 50, y: 40, text: '5', suit: 'c' },
            { id: 'c6', k: 'card', x: 63, y: 40, text: '6', suit: 'd' },
            { id: 'c7', k: 'card', x: 76, y: 40, text: '7', suit: 's' },
            { id: 'strLbl', k: 'label', x: 50, y: 76, text: '顺子 3-7', enText: 'Straight 3-7' }
          ]
        },
        {
          zh: '下家要用同样张数、更大的顺子压，比如 4 到 8。',
          en: 'The next player beats it with a higher straight of the same length, like 4 through 8.',
          items: [
            { id: 'c3', k: 'card', x: 24, y: 26, text: '3', suit: 's' },
            { id: 'c4', k: 'card', x: 37, y: 26, text: '4', suit: 'h' },
            { id: 'c5', k: 'card', x: 50, y: 26, text: '5', suit: 'c' },
            { id: 'c6', k: 'card', x: 63, y: 26, text: '6', suit: 'd' },
            { id: 'c7', k: 'card', x: 76, y: 26, text: '7', suit: 's' },
            { id: 'n4', k: 'card', x: 24, y: 68, text: '4', suit: 'c' },
            { id: 'n5', k: 'card', x: 37, y: 68, text: '5', suit: 'd' },
            { id: 'n6', k: 'card', x: 50, y: 68, text: '6', suit: 's' },
            { id: 'n7', k: 'card', x: 63, y: 68, text: '7', suit: 'h' },
            { id: 'n8', k: 'card', x: 76, y: 68, text: '8', suit: 'c' }
          ]
        },
        {
          zh: '默认有能压的牌就必须出，实在没有才能过。',
          en: 'By default you must beat the table if you can; pass only when you cannot.',
          items: [
            { id: 'n4', k: 'card', x: 24, y: 34, text: '4', suit: 'c' },
            { id: 'n5', k: 'card', x: 37, y: 34, text: '5', suit: 'd' },
            { id: 'n6', k: 'card', x: 50, y: 34, text: '6', suit: 's' },
            { id: 'n7', k: 'card', x: 63, y: 34, text: '7', suit: 'h' },
            { id: 'n8', k: 'card', x: 76, y: 34, text: '8', suit: 'c' },
            { id: 'mustLbl', k: 'label', x: 32, y: 74, text: '有大必出', enText: 'Must beat', tone: 'warn' },
            { id: 'passLbl', k: 'label', x: 70, y: 74, text: '无牌才过', enText: 'Pass if stuck' }
          ]
        },
        {
          zh: '没人压得住，你就再出一轮，直到出完。',
          en: 'When everyone else passes, you lead freely again until your hand is empty.',
          items: [
            { id: 'pdk1', k: 'man', x: 22, y: 34, text: '上家', enText: 'Opp 1' },
            { id: 'pdk2', k: 'man', x: 78, y: 34, text: '下家', enText: 'Opp 2' },
            { id: 'pdkMe', k: 'man', x: 50, y: 72, text: '你', enText: 'You' },
            { id: 'leadLbl', k: 'label', x: 50, y: 24, text: '再出一轮', enText: 'Lead again', tone: 'good' }
          ]
        }
      ]
    },

    monopoly: {
      scene: 'cards',
      bg: 'beige',
      steps: [
        {
          zh: '掷两颗骰子，点数加起来是几，就走几格。',
          en: 'Roll two dice and move forward by the total.',
          items: [
            { id: 't1', k: 'tile', x: 17, y: 64, text: '车站', enText: 'Station', price: '$200', color: '#475569' },
            { id: 't4', k: 'tile', x: 39, y: 64, text: '广场', enText: 'Plaza', price: '$180', color: '#2563eb' },
            { id: 't2', k: 'tile', x: 61, y: 64, text: '公园', enText: 'Park', price: '$140', color: '#e0632a' },
            { id: 't3', k: 'tile', x: 83, y: 64, text: '大道', enText: 'Avenue', price: '$160', color: '#e0632a' },
            { id: 'dice1', k: 'dice', x: 42, y: 20, value: 1 },
            { id: 'dice2', k: 'dice', x: 58, y: 20, value: 2 },
            { id: 'tk1', k: 'token', x: 17, y: 42, color: '#2563eb' }
          ]
        },
        {
          zh: '掷出 3 就走三格。停在没人要的地上，可以花钱买下来。',
          en: 'A 3 moves you three spaces. Land on an unowned property and you can buy it.',
          items: [
            { id: 't1', k: 'tile', x: 17, y: 64, text: '车站', enText: 'Station', price: '$200', color: '#475569' },
            { id: 't4', k: 'tile', x: 39, y: 64, text: '广场', enText: 'Plaza', price: '$180', color: '#2563eb' },
            { id: 't2', k: 'tile', x: 61, y: 64, text: '公园', enText: 'Park', price: '$140', color: '#e0632a' },
            { id: 't3', k: 'tile', x: 83, y: 64, text: '大道', enText: 'Avenue', price: '$160', color: '#e0632a', owner: '#2563eb' },
            { id: 'tk1', k: 'token', x: 83, y: 42, color: '#2563eb' },
            { id: 'buyLbl', k: 'label', x: 81, y: 20, text: '买地 -$160', enText: 'Buy -$160', tone: 'good' }
          ]
        },
        {
          zh: '别人停在你的地上，要付你过路费。',
          en: 'When another player lands on your property, they pay you rent.',
          items: [
            { id: 't1', k: 'tile', x: 17, y: 64, text: '车站', enText: 'Station', price: '$200', color: '#475569' },
            { id: 't4', k: 'tile', x: 39, y: 64, text: '广场', enText: 'Plaza', price: '$180', color: '#2563eb' },
            { id: 't2', k: 'tile', x: 61, y: 64, text: '公园', enText: 'Park', price: '$140', color: '#e0632a' },
            { id: 't3', k: 'tile', x: 83, y: 64, text: '大道', enText: 'Avenue', price: '$160', color: '#e0632a', owner: '#2563eb' },
            { id: 'tk1', k: 'token', x: 55, y: 20, color: '#2563eb' },
            { id: 'tk2', k: 'token', x: 83, y: 42, color: '#c0392b' },
            { id: 'rentLbl', k: 'label', x: 76, y: 20, text: '+$ 过路费', enText: '+$ Rent', tone: 'good' }
          ]
        },
        {
          zh: '同色的地集齐，就能盖房子，过路费更高。',
          en: 'Collect every property in a colour group to build houses and raise rent.',
          items: [
            { id: 't1', k: 'tile', x: 17, y: 64, text: '车站', enText: 'Station', price: '$200', color: '#475569' },
            { id: 't4', k: 'tile', x: 39, y: 64, text: '广场', enText: 'Plaza', price: '$180', color: '#2563eb' },
            { id: 't2', k: 'tile', x: 61, y: 64, text: '公园', enText: 'Park', price: '$140', color: '#e0632a', owner: '#2563eb', houses: 2 },
            { id: 't3', k: 'tile', x: 83, y: 64, text: '大道', enText: 'Avenue', price: '$160', color: '#e0632a', owner: '#2563eb', houses: 2 },
            { id: 'houseLbl', k: 'label', x: 66, y: 24, text: '集齐同色 · 盖房涨租', enText: 'Full set · higher rent', tone: 'warn' }
          ]
        },
        {
          zh: '现金变负就破产出局，撑到最后或轮数结束资产最多的人赢。',
          en: 'Negative cash means bankruptcy; last player standing or richest at round limit wins.',
          items: [
            { id: 'mp1', k: 'man', x: 32, y: 40, text: '你', enText: 'You' },
            { id: 'mp2', k: 'man', x: 68, y: 40, text: '对手', enText: 'Rival', out: true },
            { id: 'winLbl', k: 'label', x: 32, y: 76, text: '获胜', enText: 'Winner', tone: 'good' },
            { id: 'bankruptLbl', k: 'label', x: 68, y: 76, text: '破产出局', enText: 'Bankrupt', tone: 'bad' }
          ]
        }
      ]
    },

    chess: {
      scene: 'grid',
      board: 'checker',
      cols: 8,
      rows: 5,
      xMin: 10,
      xMax: 90,
      yMin: 10,
      yMax: 90,
      steps: [
        {
          zh: '白棋先走，不同棋子走法不同，两人轮流走一步。',
          en: 'White moves first; each piece moves its own way as players take turns.',
          items: [
            { id: 'bk', k: 'piece', x: 75, y: 18, text: '♚', color: 'black' },
            { id: 'bp1', k: 'piece', x: 75, y: 34, text: '♟', color: 'black' },
            { id: 'bp2', k: 'piece', x: 85, y: 34, text: '♟', color: 'black' },
            { id: 'bn', k: 'piece', x: 45, y: 50, text: '♞', color: 'black' },
            { id: 'wp', k: 'piece', x: 15, y: 34, text: '♟', color: 'white' },
            { id: 'wn', k: 'piece', x: 45, y: 66, text: '♞', color: 'white' },
            { id: 'wk', k: 'piece', x: 65, y: 82, text: '♚', color: 'white' }
          ]
        },
        {
          zh: '马走「日」字能越子；攻击到对方的王叫「将军」。',
          en: 'Knights jump in an L shape; attacking the enemy King is Check.',
          items: [
            { id: 'bk', k: 'piece', x: 75, y: 18, text: '♚', color: 'black' },
            { id: 'bp1', k: 'piece', x: 75, y: 34, text: '♟', color: 'black' },
            { id: 'bp2', k: 'piece', x: 85, y: 34, text: '♟', color: 'black' },
            { id: 'bn', k: 'piece', x: 45, y: 50, text: '♞', color: 'black' },
            { id: 'wp', k: 'piece', x: 15, y: 34, text: '♟', color: 'white' },
            { id: 'wn', k: 'piece', x: 55, y: 34, text: '♞', color: 'white' },
            { id: 'wk', k: 'piece', x: 65, y: 82, text: '♚', color: 'white' },
            { id: 'chkLbl', k: 'label', x: 35, y: 18, text: '将军', enText: 'Check', tone: 'warn' }
          ]
        },
        {
          zh: '黑王躲到角上；白兵走到底线，就能升变成后。',
          en: 'Black escapes; White pushes the pawn to the back rank and promotes to Queen.',
          items: [
            { id: 'bk', k: 'piece', x: 85, y: 18, text: '♚', color: 'black' },
            { id: 'bp1', k: 'piece', x: 75, y: 34, text: '♟', color: 'black' },
            { id: 'bp2', k: 'piece', x: 85, y: 34, text: '♟', color: 'black' },
            { id: 'bn', k: 'piece', x: 45, y: 50, text: '♞', color: 'black' },
            { id: 'wp', k: 'piece', x: 15, y: 18, text: '♛', color: 'white' },
            { id: 'wn', k: 'piece', x: 55, y: 34, text: '♞', color: 'white' },
            { id: 'wk', k: 'piece', x: 65, y: 82, text: '♚', color: 'white' },
            { id: 'proLbl', k: 'label', x: 22, y: 50, text: '升变为后', enText: 'Promoted', tone: 'good' }
          ]
        },
        {
          zh: '黑马来挡，被后吃掉；黑王再没有地方躲，这叫「将死」。',
          en: 'A Knight blocks but the Queen takes it; the King has no escape. Checkmate!',
          items: [
            { id: 'bk', k: 'piece', x: 85, y: 18, text: '♚', color: 'black' },
            { id: 'bp1', k: 'piece', x: 75, y: 34, text: '♟', color: 'black' },
            { id: 'bp2', k: 'piece', x: 85, y: 34, text: '♟', color: 'black' },
            { id: 'wp', k: 'piece', x: 55, y: 18, text: '♛', color: 'white' },
            { id: 'wn', k: 'piece', x: 55, y: 34, text: '♞', color: 'white' },
            { id: 'wk', k: 'piece', x: 65, y: 82, text: '♚', color: 'white' },
            { id: 'mateLbl', k: 'label', x: 30, y: 18, text: '将死', enText: 'Checkmate', tone: 'good' }
          ]
        }
      ]
    },

    checkers: {
      scene: 'grid',
      board: 'checker',
      cols: 8,
      rows: 5,
      xMin: 10,
      xMax: 90,
      yMin: 10,
      yMax: 90,
      steps: [
        {
          zh: '红方先走，只走深色格，普通棋子只能向前斜走一格。',
          en: 'Red moves first on dark squares only; men step diagonally forward.',
          items: [
            { id: 'b3', k: 'disc', x: 25, y: 18, color: 'black' },
            { id: 'b2', k: 'disc', x: 55, y: 34, color: 'black' },
            { id: 'b1', k: 'disc', x: 35, y: 66, color: 'black' },
            { id: 'r1', k: 'disc', x: 25, y: 82, color: 'red' },
            { id: 'r2', k: 'disc', x: 75, y: 66, color: 'red' }
          ]
        },
        {
          zh: '有子可吃必须跳过吃掉，把被跳过的棋子拿走。',
          en: 'If a capture exists you must jump over the enemy piece and remove it.',
          items: [
            { id: 'b3', k: 'disc', x: 25, y: 18, color: 'black' },
            { id: 'b2', k: 'disc', x: 55, y: 34, color: 'black' },
            { id: 'r1', k: 'disc', x: 45, y: 50, color: 'red' },
            { id: 'r2', k: 'disc', x: 75, y: 66, color: 'red' },
            { id: 'jline', k: 'line', x: 35, y: 66, x1: 25, y1: 82, x2: 45, y2: 50, color: '#d6362c' },
            { id: 'capLbl', k: 'label', x: 18, y: 50, text: '必须跳吃', enText: 'Must jump', tone: 'warn' }
          ]
        },
        {
          zh: '落地后还能吃就要继续连跳；走到底线升为王。',
          en: 'Keep jumping if another capture is open; reaching the far row crowns a King.',
          items: [
            { id: 'b3', k: 'disc', x: 25, y: 18, color: 'black' },
            { id: 'r1', k: 'disc', x: 65, y: 18, color: 'red', king: true },
            { id: 'r2', k: 'disc', x: 75, y: 66, color: 'red' },
            { id: 'jline', k: 'line', x: 53, y: 37, x1: 45, y1: 50, x2: 62, y2: 23, color: '#d6362c' },
            { id: 'kingLbl', k: 'label', x: 27, y: 50, text: '连跳升王', enText: 'Crowned King', tone: 'good' }
          ]
        },
        {
          zh: '王可以往前后四个方向跳吃；吃光对手或堵死对方就赢。',
          en: 'Kings move and jump backward too; take every enemy or block all moves to win.',
          items: [
            { id: 'r1', k: 'disc', x: 35, y: 66, color: 'red', king: true },
            { id: 'r2', k: 'disc', x: 75, y: 66, color: 'red' },
            { id: 'winLbl', k: 'label', x: 50, y: 34, text: '吃光获胜', enText: 'Capture all', tone: 'good' }
          ]
        }
      ]
    },

    jungle: {
      scene: 'grid',
      board: 'cells',
      boardStyle: 'meadow',
      cols: 5,
      rows: 4,
      xMin: 15,
      xMax: 85,
      yMin: 10,
      yMax: 90,
      steps: [
        {
          zh: '八种动物，大的吃小的，一样大也能吃。8 最大，1 最小。',
          en: 'Eight animals: big takes small, and equals take each other. 8 is top, 1 is lowest.',
          items: [
            { id: 'a0', k: 'xq', x: 22, y: 20, text: '象', enText: '8', color: 'red' },
            { id: 'a1', k: 'xq', x: 36, y: 20, text: '狮', enText: '7', color: 'red' },
            { id: 'a2', k: 'xq', x: 64, y: 20, text: '虎', enText: '6', color: 'red' },
            { id: 'a3', k: 'xq', x: 78, y: 20, text: '豹', enText: '5', color: 'red' },
            { id: 'a4', k: 'xq', x: 22, y: 80, text: '狼', enText: '4', color: 'red' },
            { id: 'a5', k: 'xq', x: 36, y: 80, text: '狗', enText: '3', color: 'red' },
            { id: 'a6', k: 'xq', x: 64, y: 80, text: '猫', enText: '2', color: 'red' },
            { id: 'a7', k: 'xq', x: 78, y: 80, text: '鼠', enText: '1', color: 'red' },
            { id: 'ord', k: 'label', x: 64, y: 50, text: '大吃小', enText: 'Big eats small', tone: 'good' }
          ]
        },
        {
          zh: '只有老鼠能反过来吃大象，大象吃不了老鼠。',
          en: 'One exception: the rat takes the elephant, never the other way round.',
          items: [
            { id: 'a7', k: 'xq', x: 36, y: 60, text: '鼠', enText: '1', color: 'red' },
            { id: 'b8', k: 'xq', x: 36, y: 40, text: '象', enText: '8', color: 'black' },
            { id: 'up', k: 'label', x: 71, y: 40, text: '鼠吃象', enText: 'Rat takes 8', tone: 'good' }
          ]
        },
        {
          zh: '河里只有老鼠能走；狮子、老虎能直直跳过河。',
          en: 'Only the rat swims; the lion and the tiger leap straight across the river.',
          items: [
            { id: 'a7', k: 'xq', x: 50, y: 60, text: '鼠', enText: '1', color: 'red' },
            { id: 'a1', k: 'xq', x: 64, y: 40, text: '狮', enText: '7', color: 'red' },
            { id: 'leap', k: 'line', x: 50, y: 30, x1: 36, y1: 40, x2: 58, y2: 40, dashed: true },
            { id: 'lp', k: 'label', x: 22, y: 40, text: '跳河', enText: 'Leap', tone: 'good' }
          ]
        },
        {
          zh: '踩进对方的陷阱就没了力气，谁都能吃它。',
          en: 'Step into an enemy trap and anything may take you, however small.',
          items: [
            { id: 'a1', k: 'xq', x: 64, y: 20, text: '狮', enText: '7', color: 'red' },
            { id: 'b2', k: 'xq', x: 78, y: 20, text: '猫', enText: '2', color: 'black' },
            { id: 'trap', k: 'label', x: 64, y: 40, text: '陷阱', enText: 'Trap', tone: 'warn' }
          ]
        },
        {
          zh: '走进对方的兽穴就赢；自己的兽穴不能进。',
          en: 'Walk into the enemy den to win. You may not enter your own den.',
          items: [
            { id: 'a1', k: 'xq', x: 36, y: 20, text: '狮', enText: '7', color: 'red' },
            { id: 'den', k: 'label', x: 72, y: 20, text: '兽穴：赢了', enText: 'Den: you win', tone: 'good' }
          ]
        }
      ]
    },

    wallrace: {
      scene: 'grid',
      board: 'cells',
      boardStyle: 'plain',
      cols: 5,
      rows: 4,
      xMin: 20,
      xMax: 80,
      yMin: 10,
      yMax: 90,
      steps: [
        {
          zh: '双方从两边出发，先走到对面那一行就赢。',
          en: 'Start on opposite sides; the first to reach the far row wins.',
          items: [
            { id: 'me', k: 'disc', x: 50, y: 80, color: 'red' },
            { id: 'op', k: 'disc', x: 50, y: 20, color: 'black' },
            { id: 'goal', k: 'label', x: 90, y: 20, text: '终点', enText: 'Goal', tone: 'good' }
          ]
        },
        {
          zh: '每回合二选一：走一格，或者放一堵墙。',
          en: 'Each turn: take one step, or build one wall.',
          items: [
            { id: 'me', k: 'disc', x: 50, y: 60, color: 'red' },
            { id: 'op', k: 'disc', x: 50, y: 20, color: 'black' },
            { id: 'goal', k: 'label', x: 90, y: 20, text: '终点', enText: 'Goal', tone: 'good' }
          ]
        },
        {
          zh: '一堵墙挡两格，对手只好绕远路。',
          en: 'A wall blocks two cells and sends a rival the long way round.',
          items: [
            { id: 'me', k: 'disc', x: 50, y: 60, color: 'red' },
            { id: 'op', k: 'disc', x: 50, y: 20, color: 'black' },
            { id: 'w1', k: 'line', x: 56, y: 50, x1: 44, y1: 50, x2: 68, y2: 50, color: '#1c1b19' },
            { id: 'goal', k: 'label', x: 90, y: 20, text: '终点', enText: 'Goal', tone: 'good' }
          ]
        },
        {
          zh: '墙的数量有限，而且不能把人完全围死。',
          en: 'Walls are limited, and nobody may be shut in completely.',
          items: [
            { id: 'me', k: 'disc', x: 38, y: 60, color: 'red' },
            { id: 'op', k: 'disc', x: 38, y: 20, color: 'black' },
            { id: 'w1', k: 'line', x: 56, y: 50, x1: 44, y1: 50, x2: 68, y2: 50, color: '#1c1b19' },
            { id: 'n', k: 'label', x: 50, y: 80, text: '留条路', enText: 'No trap' }
          ]
        },
        {
          zh: '面对面挡住了？直接从他头上跳过去。',
          en: 'Face to face? Jump straight over the other pawn.',
          items: [
            { id: 'me', k: 'disc', x: 38, y: 20, color: 'red' },
            { id: 'op', k: 'disc', x: 38, y: 40, color: 'black' },
            { id: 'w1', k: 'line', x: 56, y: 50, x1: 44, y1: 50, x2: 68, y2: 50, color: '#1c1b19' },
            { id: 'jump', k: 'label', x: 85, y: 40, text: '跳过去', enText: 'Jump', tone: 'good' }
          ]
        }
      ]
    },

    reversi: {
      scene: 'grid',
      board: 'cells',
      boardStyle: 'reversi',
      bg: 'green',
      cols: 4,
      rows: 4,
      xMin: 26,
      xMax: 74,
      yMin: 10,
      yMax: 90,
      steps: [
        {
          zh: '开局中心交叉放四颗子，黑棋先下。',
          en: 'Start with four diagonal stones in the center; Black moves first.',
          items: [
            { id: 's11', k: 'stone', x: 44, y: 40, color: 'white' },
            { id: 's12', k: 'stone', x: 56, y: 40, color: 'black' },
            { id: 's21', k: 'stone', x: 44, y: 60, color: 'black' },
            { id: 's22', k: 'stone', x: 56, y: 60, color: 'white' }
          ]
        },
        {
          zh: '落子夹住对方棋子，被夹住的全翻成你的颜色。',
          en: 'Bracket enemy stones in a line to flip them all to your colour.',
          items: [
            { id: 's10', k: 'stone', x: 32, y: 40, color: 'black' },
            { id: 's11', k: 'stone', x: 44, y: 40, color: 'black' },
            { id: 's12', k: 'stone', x: 56, y: 40, color: 'black' },
            { id: 's21', k: 'stone', x: 44, y: 60, color: 'black' },
            { id: 's22', k: 'stone', x: 56, y: 60, color: 'white' }
          ]
        },
        {
          zh: '两人轮流落子，不能夹住对方棋子的位置不能下。',
          en: 'Players take turns; you cannot place where no enemy stones flip.',
          items: [
            { id: 's10', k: 'stone', x: 32, y: 40, color: 'black' },
            { id: 's11', k: 'stone', x: 44, y: 40, color: 'black' },
            { id: 's12', k: 'stone', x: 56, y: 40, color: 'black' },
            { id: 's20', k: 'stone', x: 32, y: 60, color: 'white' },
            { id: 's21', k: 'stone', x: 44, y: 60, color: 'white' },
            { id: 's22', k: 'stone', x: 56, y: 60, color: 'white' }
          ]
        },
        {
          zh: '横竖斜八个方向都能一次夹翻；角落占住后不会被翻。',
          en: 'Flips work in all 8 directions at once; corners can never be flipped.',
          items: [
            { id: 's10', k: 'stone', x: 32, y: 40, color: 'black' },
            { id: 's11', k: 'stone', x: 44, y: 40, color: 'black' },
            { id: 's12', k: 'stone', x: 56, y: 40, color: 'black' },
            { id: 's20', k: 'stone', x: 32, y: 60, color: 'black' },
            { id: 's21', k: 'stone', x: 44, y: 60, color: 'black' },
            { id: 's22', k: 'stone', x: 56, y: 60, color: 'white' },
            { id: 's30', k: 'stone', x: 32, y: 80, color: 'black' },
            { id: 'corLbl', k: 'label', x: 50, y: 20, text: '角落不翻', enText: 'Safe corner', tone: 'good' }
          ]
        },
        {
          zh: '无子可下要跳过；双方都没法下时，棋子多的人赢。',
          en: 'Pass if you have no legal move; most discs at the end wins.',
          items: [
            { id: 's10', k: 'stone', x: 32, y: 40, color: 'black' },
            { id: 's11', k: 'stone', x: 44, y: 40, color: 'black' },
            { id: 's12', k: 'stone', x: 56, y: 40, color: 'black' },
            { id: 's20', k: 'stone', x: 32, y: 60, color: 'black' },
            { id: 's21', k: 'stone', x: 44, y: 60, color: 'black' },
            { id: 's22', k: 'stone', x: 56, y: 60, color: 'white' },
            { id: 's30', k: 'stone', x: 32, y: 80, color: 'black' },
            { id: 'winLbl', k: 'label', x: 50, y: 20, text: '子多者胜', enText: 'Most discs win', tone: 'good' }
          ]
        }
      ]
    },

    go9: {
      scene: 'grid',
      cols: 7,
      rows: 5,
      steps: [
        {
          zh: '黑棋先下，两人轮流把棋子落到交叉点上，落下就不能移动。',
          en: 'Black goes first; take turns placing stones on intersections that never move.',
          items: [
            { id: 'b1', k: 'stone', x: 38, y: 50, color: 'black' },
            { id: 'w1', k: 'stone', x: 50, y: 50, color: 'white' }
          ]
        },
        {
          zh: '棋子上下左右相邻的空点叫「气」；白子现在只剩最后一口气。',
          en: 'Empty adjacent points are liberties; this white stone has only one left.',
          items: [
            { id: 'b1', k: 'stone', x: 38, y: 50, color: 'black' },
            { id: 'w1', k: 'stone', x: 50, y: 50, color: 'white' },
            { id: 'b2', k: 'stone', x: 50, y: 33, color: 'black' },
            { id: 'w2', k: 'stone', x: 26, y: 33, color: 'white' },
            { id: 'b3', k: 'stone', x: 62, y: 50, color: 'black' },
            { id: 'w3', k: 'stone', x: 74, y: 33, color: 'white' },
            { id: 'libLbl', k: 'label', x: 50, y: 84, text: '剩一口气', enText: '1 liberty', tone: 'warn' }
          ]
        },
        {
          zh: '把对方一块棋的气全部堵死，就能把这些棋子提走。',
          en: 'Block every liberty of an enemy group to capture and remove those stones.',
          items: [
            { id: 'b1', k: 'stone', x: 38, y: 50, color: 'black' },
            { id: 'b2', k: 'stone', x: 50, y: 33, color: 'black' },
            { id: 'w2', k: 'stone', x: 26, y: 33, color: 'white' },
            { id: 'b3', k: 'stone', x: 62, y: 50, color: 'black' },
            { id: 'w3', k: 'stone', x: 74, y: 33, color: 'white' },
            { id: 'b4', k: 'stone', x: 50, y: 67, color: 'black' },
            { id: 'capLbl', k: 'label', x: 50, y: 86, text: '无气被提走', enText: 'Captured', tone: 'good' }
          ]
        },
        {
          zh: '最后比谁围的地盘加棋子更多（黑棋需贴子）。',
          en: 'Count stones plus surrounded points at the end; Black gives komi.',
          items: [
            { id: 'tb1', k: 'stone', x: 62, y: 16, color: 'black' },
            { id: 'tb2', k: 'stone', x: 62, y: 33, color: 'black' },
            { id: 'tb3', k: 'stone', x: 62, y: 50, color: 'black' },
            { id: 'tb4', k: 'stone', x: 62, y: 67, color: 'black' },
            { id: 'tb5', k: 'stone', x: 62, y: 84, color: 'black' },
            { id: 'tw1', k: 'stone', x: 74, y: 16, color: 'white' },
            { id: 'tw2', k: 'stone', x: 74, y: 33, color: 'white' },
            { id: 'tw3', k: 'stone', x: 74, y: 50, color: 'white' },
            { id: 'tw4', k: 'stone', x: 74, y: 67, color: 'white' },
            { id: 'tw5', k: 'stone', x: 74, y: 84, color: 'white' },
            { id: 'terrLbl', k: 'label', x: 30, y: 50, text: '黑围得更大', enText: 'More territory', tone: 'good' }
          ]
        }
      ]
    },

    connect4: {
      scene: 'grid',
      board: 'cells',
      boardStyle: 'connect4',
      bg: 'beige',
      cols: 7,
      rows: 6,
      xMin: 18.5,
      xMax: 81.5,
      yMin: 5,
      yMax: 95,
      steps: [
        {
          zh: '黄棋先下，选一列投入棋子，棋子会落到最底下的空位。',
          en: 'Yellow goes first; pick a column and your disc drops to the lowest empty slot.',
          items: [
            { id: 'y1', k: 'disc', x: 50, y: 87.5, color: 'yellow' },
            { id: 'dline', k: 'line', x: 50, y: 60, x1: 50, y1: 42.5, x2: 50, y2: 76, color: '#f2b705' },
            { id: 'dropLbl', k: 'label', x: 50, y: 27.5, text: '落到最底', enText: 'Drops down', tone: 'warn' }
          ]
        },
        {
          zh: '两人轮流投，同一列后下的棋子会叠在上面。',
          en: 'Players take turns; new discs stack on top of earlier discs in that column.',
          items: [
            { id: 'y1', k: 'disc', x: 50, y: 87.5, color: 'yellow' },
            { id: 'r1', k: 'disc', x: 50, y: 72.5, color: 'red' },
            { id: 'y2', k: 'disc', x: 59, y: 87.5, color: 'yellow' },
            { id: 'r2', k: 'disc', x: 41, y: 87.5, color: 'red' }
          ]
        },
        {
          zh: '看到对方快连成四个、下一格又能落子时，必须先堵住。',
          en: 'Block immediately when the opponent has three in a row with a playable spot.',
          items: [
            { id: 'y1', k: 'disc', x: 50, y: 87.5, color: 'yellow' },
            { id: 'r1', k: 'disc', x: 50, y: 72.5, color: 'red' },
            { id: 'y2', k: 'disc', x: 59, y: 87.5, color: 'yellow' },
            { id: 'r2', k: 'disc', x: 41, y: 87.5, color: 'red' },
            { id: 'y3', k: 'disc', x: 68, y: 87.5, color: 'yellow' },
            { id: 'r3', k: 'disc', x: 77, y: 87.5, color: 'red' },
            { id: 'blkLbl', k: 'label', x: 77, y: 27.5, text: '快堵住', enText: 'Block 3', tone: 'warn' }
          ]
        },
        {
          zh: '横、竖、斜，先连成四颗自己颜色的棋子就赢。',
          en: 'First to connect four discs in a row any direction wins.',
          items: [
            { id: 'y1', k: 'disc', x: 50, y: 87.5, color: 'yellow' },
            { id: 'r1', k: 'disc', x: 50, y: 72.5, color: 'red' },
            { id: 'y2', k: 'disc', x: 59, y: 87.5, color: 'yellow' },
            { id: 'r2', k: 'disc', x: 41, y: 87.5, color: 'red' },
            { id: 'y3', k: 'disc', x: 68, y: 87.5, color: 'yellow' },
            { id: 'r3', k: 'disc', x: 77, y: 87.5, color: 'red' },
            { id: 'y4', k: 'disc', x: 59, y: 72.5, color: 'yellow' },
            { id: 'r4', k: 'disc', x: 68, y: 72.5, color: 'red' },
            { id: 'y5', k: 'disc', x: 68, y: 57.5, color: 'yellow' },
            { id: 'r5', k: 'disc', x: 32, y: 87.5, color: 'red' },
            { id: 'y6', k: 'disc', x: 77, y: 72.5, color: 'yellow' },
            { id: 'r6', k: 'disc', x: 77, y: 57.5, color: 'red' },
            { id: 'y7', k: 'disc', x: 77, y: 42.5, color: 'yellow' },
            { id: 'winline', k: 'line', x: 63.5, y: 65, x1: 50, y1: 87.5, x2: 77, y2: 42.5, color: '#fef08a' }
          ]
        }
      ]
    },

    tictactoe: {
      scene: 'grid',
      board: 'cells',
      bg: 'beige',
      cols: 3,
      rows: 3,
      xMin: 25,
      xMax: 75,
      yMin: 8,
      yMax: 92,
      steps: [
        {
          zh: 'X 先下，两人轮流把棋子放进空格里。',
          en: 'X goes first, and players take turns placing marks in empty cells.',
          items: [
            { id: 'x1', k: 'mark', x: 50, y: 50, text: 'X' }
          ]
        },
        {
          zh: '放下的棋子不能挪动；看到对方两子成线要及时堵。',
          en: 'Marks stay put; block right away when the opponent has two in a row.',
          items: [
            { id: 'x1', k: 'mark', x: 50, y: 50, text: 'X' },
            { id: 'o1', k: 'mark', x: 33.3, y: 22, text: 'O' },
            { id: 'x2', k: 'mark', x: 66.7, y: 22, text: 'X' },
            { id: 'o2', k: 'mark', x: 33.3, y: 78, text: 'O' },
            { id: 'blkLbl', k: 'label', x: 13, y: 78, text: '先堵住', enText: 'Block', tone: 'warn' }
          ]
        },
        {
          zh: '横、竖、斜，谁先把三个棋子连成一条线就赢。',
          en: 'First to line up three marks horizontally, vertically or diagonally wins.',
          items: [
            { id: 'x1', k: 'mark', x: 50, y: 50, text: 'X' },
            { id: 'o1', k: 'mark', x: 33.3, y: 22, text: 'O' },
            { id: 'x2', k: 'mark', x: 66.7, y: 22, text: 'X' },
            { id: 'o2', k: 'mark', x: 33.3, y: 78, text: 'O' },
            { id: 'x3', k: 'mark', x: 66.7, y: 78, text: 'X' },
            { id: 'o3', k: 'mark', x: 50, y: 22, text: 'O' },
            { id: 'x4', k: 'mark', x: 66.7, y: 50, text: 'X' },
            { id: 'winline', k: 'line', x: 66.7, y: 50, x1: 66.7, y1: 22, x2: 66.7, y2: 78, color: '#c93b2b' }
          ]
        },
        {
          zh: '九格全都下满还没人连成线，就是平局。',
          en: 'If all nine cells are filled without a line, the game ends in a draw.',
          items: [
            { id: 'o1', k: 'mark', x: 33.3, y: 22, text: 'O' },
            { id: 'x2', k: 'mark', x: 50, y: 22, text: 'X' },
            { id: 'o2', k: 'mark', x: 66.7, y: 22, text: 'O' },
            { id: 'o3', k: 'mark', x: 33.3, y: 50, text: 'O' },
            { id: 'x1', k: 'mark', x: 50, y: 50, text: 'X' },
            { id: 'x4', k: 'mark', x: 66.7, y: 50, text: 'X' },
            { id: 'x3', k: 'mark', x: 33.3, y: 78, text: 'X' },
            { id: 'o4', k: 'mark', x: 50, y: 78, text: 'O' },
            { id: 'x5', k: 'mark', x: 66.7, y: 78, text: 'X' },
            { id: 'drawLbl', k: 'label', x: 88, y: 50, text: '平局', enText: 'Draw' }
          ]
        }
      ]
    },

    bigtwo: {
      scene: 'cards',
      steps: [
        {
          zh: '拿到方块 3 的人先出，第一手必须带上方块 3。',
          en: 'The player holding the 3 of diamonds leads first and must include it.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 22, text: '下家', enText: 'Next' },
            { id: 'p2', k: 'man', x: 82, y: 22, text: '对家', enText: 'Opp' },
            { id: 'p0', k: 'man', x: 50, y: 78, text: '你', enText: 'You' },
            { id: 'd3', k: 'card', x: 50, y: 44, text: '3', suit: 'd' },
            { id: 'leadLbl', k: 'label', x: 22, y: 54, text: '方块3先出', enText: '3♦ leads', tone: 'warn' }
          ]
        },
        {
          zh: '点数里 2 最大、3 最小；点数相同按黑桃＞红桃＞梅花＞方块比。',
          en: '2 is the highest rank and 3 is lowest; ties break by spade, heart, club, diamond.',
          items: [
            { id: 'd3', k: 'card', x: 18, y: 40, text: '3', suit: 'd' },
            { id: 's2', k: 'card', x: 34, y: 40, text: '2', suit: 's' },
            { id: 'dA', k: 'card', x: 64, y: 40, text: 'A', suit: 'd' },
            { id: 'sA', k: 'card', x: 80, y: 40, text: 'A', suit: 's' },
            { id: 'rankLbl', k: 'label', x: 26, y: 76, text: '2最大', enText: '2 is top', tone: 'good' },
            { id: 'suitLbl', k: 'label', x: 72, y: 76, text: '同点黑桃大', enText: 'Spade wins' }
          ]
        },
        {
          zh: '跟牌要同张数且更大；五张牌里，大牌型能压小牌型。',
          en: 'Follow with the same card count and higher; stronger 5-card kinds beat weaker ones.',
          items: [
            { id: 's3', k: 'card', x: 18, y: 22, text: '3', suit: 's' },
            { id: 'h4', k: 'card', x: 34, y: 22, text: '4', suit: 'h' },
            { id: 'c5', k: 'card', x: 50, y: 22, text: '5', suit: 'c' },
            { id: 'd6', k: 'card', x: 66, y: 22, text: '6', suit: 'd' },
            { id: 's7', k: 'card', x: 82, y: 22, text: '7', suit: 's' },
            { id: 'fhLbl', k: 'label', x: 50, y: 50, text: '葫芦压顺子', enText: 'Beats straight', tone: 'good' },
            { id: 's8', k: 'card', x: 18, y: 78, text: '8', suit: 's' },
            { id: 'h8', k: 'card', x: 34, y: 78, text: '8', suit: 'h' },
            { id: 'c8', k: 'card', x: 50, y: 78, text: '8', suit: 'c' },
            { id: 'dK', k: 'card', x: 66, y: 78, text: 'K', suit: 'd' },
            { id: 'sK', k: 'card', x: 82, y: 78, text: 'K', suit: 's' }
          ]
        },
        {
          zh: '跟牌可以「过」；大家都过，最后出牌的人重新领出。',
          en: 'Pass only when following; when all pass, the last player leads freely.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 34, text: '下家', enText: 'Next' },
            { id: 'p2', k: 'man', x: 82, y: 34, text: '对家', enText: 'Opp' },
            { id: 'p0', k: 'man', x: 50, y: 76, text: '你', enText: 'You' },
            { id: 'passLbl', k: 'label', x: 50, y: 24, text: '全过重领出', enText: 'All pass', tone: 'good' }
          ]
        },
        {
          zh: '先把手牌出完的人赢，其他人按剩下的牌扣分。',
          en: 'First to empty their hand wins; others pay points for cards left.',
          items: [
            { id: 'p0', k: 'man', x: 28, y: 36, text: '你', enText: 'You' },
            { id: 'p1', k: 'man', x: 72, y: 36, text: '对手', enText: 'Opp' },
            { id: 'winLbl', k: 'label', x: 28, y: 76, text: '先出完胜', enText: 'You win', tone: 'good' },
            { id: 'penLbl', k: 'label', x: 72, y: 76, text: '剩牌扣分', enText: 'Pay penalty', tone: 'bad' }
          ]
        }
      ]
    },

    guandan: {
      scene: 'cards',
      steps: [
        {
          zh: '四个人分两队，面对面坐的是队友。',
          en: 'Four players form two teams, with opposite seats as teammates.',
          items: [
            { id: 'gd2', k: 'man', x: 50, y: 18, text: '对家队友', enText: 'Partner' },
            { id: 'gd3', k: 'man', x: 16, y: 50, text: '对手甲', enText: 'Opp A' },
            { id: 'gd1', k: 'man', x: 84, y: 50, text: '对手乙', enText: 'Opp B' },
            { id: 'gd0', k: 'man', x: 50, y: 82, text: '你', enText: 'You' },
            { id: 'teamLbl', k: 'label', x: 50, y: 50, text: '对家一队', enText: '2v2 teams', tone: 'good' }
          ]
        },
        {
          zh: '当前打几，那张牌就比 A 大；红桃级牌是能百搭的「逢人配」。',
          en: 'The current level rank beats Ace, and its two hearts are wild cards.',
          items: [
            { id: 'cA', k: 'card', x: 20, y: 34, text: 'A', suit: 's' },
            { id: 'c2s', k: 'card', x: 38, y: 34, text: '2', suit: 's' },
            { id: 'cSj', k: 'card', x: 56, y: 34, text: '小王', enText: 'joker', color: 'black' },
            { id: 'c2h', k: 'card', x: 80, y: 34, text: '2', suit: 'h' },
            { id: 'lvlLbl', k: 'label', x: 38, y: 76, text: '打2时2＞A', enText: 'Level 2 > A' },
            { id: 'wildLbl', k: 'label', x: 80, y: 76, text: '红桃2百搭', enText: '2♥ is wild', tone: 'warn' }
          ]
        },
        {
          zh: '同花顺比 5 张炸弹大；四张王凑齐是天王炸，全场最大。',
          en: 'A straight flush beats a 5-card bomb; all four jokers are the top bomb.',
          items: [
            { id: 'h4', k: 'card', x: 22, y: 22, text: '4', suit: 'h' },
            { id: 'h5', k: 'card', x: 36, y: 22, text: '5', suit: 'h' },
            { id: 'h6', k: 'card', x: 50, y: 22, text: '6', suit: 'h' },
            { id: 'h7', k: 'card', x: 64, y: 22, text: '7', suit: 'h' },
            { id: 'h8', k: 'card', x: 78, y: 22, text: '8', suit: 'h' },
            { id: 'sfLbl', k: 'label', x: 26, y: 50, text: '同花顺大过5炸', enText: 'Straight flush', tone: 'warn' },
            { id: 'jbLbl', k: 'label', x: 75, y: 50, text: '四王最大', enText: '4 jokers best', tone: 'good' },
            { id: 'sj1', k: 'card', x: 26, y: 78, text: '小王', enText: 'joker', color: 'black' },
            { id: 'sj2', k: 'card', x: 42, y: 78, text: '小王', enText: 'joker', color: 'black' },
            { id: 'bj1', k: 'card', x: 58, y: 78, text: '大王', enText: 'JOKER', color: 'red' },
            { id: 'bj2', k: 'card', x: 74, y: 78, text: '大王', enText: 'JOKER', color: 'red' }
          ]
        },
        {
          zh: '你出完最后一手没人要，轮到对家队友接着领出（接风）。',
          en: 'When you empty your hand and all pass, your partner takes the lead.',
          items: [
            { id: 'gd2', k: 'man', x: 50, y: 20, text: '对家', enText: 'Partner' },
            { id: 'gd3', k: 'man', x: 16, y: 50, text: '对手甲', enText: 'Opp A' },
            { id: 'gd1', k: 'man', x: 84, y: 50, text: '对手乙', enText: 'Opp B' },
            { id: 'gd0', k: 'man', x: 50, y: 80, text: '你(出完)', enText: 'You(out)' },
            { id: 'inhLbl', k: 'label', x: 50, y: 50, text: '对家接风', enText: 'Partner leads', tone: 'good' }
          ]
        },
        {
          zh: '一队两人都出完就赢这局，按名次升 1 到 3 级，过 A 夺冠。',
          en: 'Win when both teammates finish; advance 1 to 3 levels and pass Ace.',
          items: [
            { id: 'gd2', k: 'man', x: 35, y: 36, text: '队友', enText: 'Partner' },
            { id: 'gd0', k: 'man', x: 65, y: 36, text: '你', enText: 'You' },
            { id: 'winLbl', k: 'label', x: 50, y: 76, text: '同队出完即升级', enText: 'Level up', tone: 'good' }
          ]
        }
      ]
    },

    texas: {
      scene: 'cards',
      steps: [
        {
          zh: '每人发两张只有自己能看的底牌，开始第一轮下注。',
          en: 'Each player gets two private hole cards before the first betting round.',
          items: [
            { id: 'p1', k: 'man', x: 22, y: 20, text: '对手', enText: 'Opp' },
            { id: 'p0', k: 'man', x: 78, y: 20, text: '你', enText: 'You' },
            { id: 'o1', k: 'card', x: 15, y: 58, back: true },
            { id: 'o2', k: 'card', x: 29, y: 58, back: true },
            { id: 'h1', k: 'card', x: 71, y: 58, text: 'A', suit: 's' },
            { id: 'h2', k: 'card', x: 85, y: 58, text: 'K', suit: 's' }
          ]
        },
        {
          zh: '桌面依次翻出 3 张翻牌、1 张转牌和 1 张河牌，每轮都下注。',
          en: 'Three flop cards, a turn and a river are dealt with betting each round.',
          items: [
            { id: 'c1', k: 'card', x: 34, y: 28, text: 'Q', suit: 's' },
            { id: 'c2', k: 'card', x: 50, y: 28, text: 'J', suit: 's' },
            { id: 'c3', k: 'card', x: 66, y: 28, text: '10', suit: 's' },
            { id: 'flopLbl', k: 'label', x: 16, y: 78, text: '翻牌圈', enText: 'Flop' },
            { id: 'h1', k: 'card', x: 42, y: 78, text: 'A', suit: 's' },
            { id: 'h2', k: 'card', x: 58, y: 78, text: 'K', suit: 's' }
          ]
        },
        {
          zh: '轮到你时可选过牌、跟注、加注、全下，或者直接弃牌认输。',
          en: 'On your turn you can check, call, raise, go all-in, or fold.',
          items: [
            { id: 'c1', k: 'card', x: 18, y: 26, text: 'Q', suit: 's' },
            { id: 'c2', k: 'card', x: 34, y: 26, text: 'J', suit: 's' },
            { id: 'c3', k: 'card', x: 50, y: 26, text: '10', suit: 's' },
            { id: 'c4', k: 'card', x: 66, y: 26, text: '4', suit: 'h' },
            { id: 'c5', k: 'card', x: 82, y: 26, text: '2', suit: 'c' },
            { id: 'h1', k: 'card', x: 22, y: 76, text: 'A', suit: 's' },
            { id: 'h2', k: 'card', x: 36, y: 76, text: 'K', suit: 's' },
            { id: 'actLbl', k: 'label', x: 72, y: 76, text: '跟注·加注·弃牌', enText: 'Call / Raise', tone: 'warn' }
          ]
        },
        {
          zh: '用自己 2 张手牌加桌面 5 张公共牌，凑出最大的 5 张牌型。',
          en: 'Combine your 2 hole cards with 5 community cards to make the best 5-card hand.',
          items: [
            { id: 'c3', k: 'card', x: 18, y: 34, text: '10', suit: 's' },
            { id: 'c2', k: 'card', x: 34, y: 34, text: 'J', suit: 's' },
            { id: 'c1', k: 'card', x: 50, y: 34, text: 'Q', suit: 's' },
            { id: 'h2', k: 'card', x: 66, y: 34, text: 'K', suit: 's' },
            { id: 'h1', k: 'card', x: 82, y: 34, text: 'A', suit: 's' },
            { id: 'bestLbl', k: 'label', x: 50, y: 76, text: '7选5最强牌', enText: 'Best 5 of 7', tone: 'good' }
          ]
        },
        {
          zh: '别人都弃牌你就直接赢底池，不然摊牌比最大牌型赢走筹码。',
          en: 'Win the pot if everyone else folds, or hold the best hand at showdown.',
          items: [
            { id: 'p1', k: 'man', x: 28, y: 38, text: '对手', enText: 'Opp', out: true },
            { id: 'p0', k: 'man', x: 72, y: 38, text: '你', enText: 'You' },
            { id: 'foldLbl', k: 'label', x: 28, y: 76, text: '全弃牌也赢', enText: 'All fold' },
            { id: 'winLbl', k: 'label', x: 72, y: 76, text: '比大赢底池', enText: 'Best wins pot', tone: 'good' }
          ]
        }
      ]
    },

    blackjack: {
      scene: 'cards',
      steps: [
        {
          zh: '目标是凑到最接近 21 点但不超过；J Q K 算 10，A 算 1 或 11。',
          en: 'Aim near 21 without busting; J, Q, K count 10 and Ace counts 1 or 11.',
          items: [
            { id: 'c7', k: 'card', x: 18, y: 34, text: '7', suit: 's' },
            { id: 'cK', k: 'card', x: 34, y: 34, text: 'K', suit: 'h' },
            { id: 'cA', k: 'card', x: 64, y: 34, text: 'A', suit: 's' },
            { id: 'cQ', k: 'card', x: 80, y: 34, text: 'Q', suit: 'd' },
            { id: 'valLbl', k: 'label', x: 26, y: 76, text: 'JQK=10', enText: 'Face = 10' },
            { id: 'aceLbl', k: 'label', x: 72, y: 76, text: 'A=1或11', enText: 'Ace = 1 or 11', tone: 'good' }
          ]
        },
        {
          zh: '开局发给你两张明牌，庄家拿一张明牌和一张暗牌。',
          en: 'You get two face-up cards; the dealer gets one up-card and one face-down.',
          items: [
            { id: 'dlr', k: 'man', x: 18, y: 28, text: '庄家', enText: 'Dealer' },
            { id: 'd1', k: 'card', x: 38, y: 28, text: '9', suit: 'c' },
            { id: 'd2', k: 'card', x: 54, y: 28, back: true },
            { id: 'plr', k: 'man', x: 18, y: 74, text: '你', enText: 'You' },
            { id: 'p1', k: 'card', x: 38, y: 74, text: '6', suit: 'h' },
            { id: 'p2', k: 'card', x: 54, y: 74, text: '5', suit: 'd' },
            { id: 'sumLbl', k: 'label', x: 80, y: 74, text: '11 点', enText: 'Total 11' }
          ]
        },
        {
          zh: '点「要牌」摸牌（超 21 点直接爆牌），满意就「停牌」，也可「加倍」。',
          en: 'Hit to draw (over 21 busts), Stand to keep your total, or Double on two cards.',
          items: [
            { id: 'dlr', k: 'man', x: 18, y: 28, text: '庄家', enText: 'Dealer' },
            { id: 'd1', k: 'card', x: 36, y: 28, text: '9', suit: 'c' },
            { id: 'd2', k: 'card', x: 50, y: 28, back: true },
            { id: 'actLbl', k: 'label', x: 80, y: 28, text: '要牌 · 停牌', enText: 'Hit / Stand', tone: 'warn' },
            { id: 'plr', k: 'man', x: 18, y: 74, text: '你', enText: 'You' },
            { id: 'p1', k: 'card', x: 36, y: 74, text: '6', suit: 'h' },
            { id: 'p2', k: 'card', x: 50, y: 74, text: '5', suit: 'd' },
            { id: 'p3', k: 'card', x: 64, y: 74, text: '10', suit: 's' },
            { id: 'sumLbl', k: 'label', x: 86, y: 74, text: '21 点', enText: '21!', tone: 'good' }
          ]
        },
        {
          zh: '大家停牌后庄家翻暗牌：不到 17 必须要牌，到 17 点或以上停牌。',
          en: 'Then the dealer flips the hole card, hits under 17, and stands on 17 or more.',
          items: [
            { id: 'dlr', k: 'man', x: 16, y: 28, text: '庄家', enText: 'Dealer' },
            { id: 'd1', k: 'card', x: 34, y: 28, text: '9', suit: 'c' },
            { id: 'd2', k: 'card', x: 47, y: 28, text: '6', suit: 's' },
            { id: 'd3', k: 'card', x: 60, y: 28, text: 'Q', suit: 'h' },
            { id: 'bustLbl', k: 'label', x: 83, y: 28, text: '庄家爆牌', enText: 'Bust 25!', tone: 'bad' },
            { id: 'plr', k: 'man', x: 16, y: 74, text: '你', enText: 'You' },
            { id: 'p1', k: 'card', x: 34, y: 74, text: '6', suit: 'h' },
            { id: 'p2', k: 'card', x: 47, y: 74, text: '5', suit: 'd' },
            { id: 'p3', k: 'card', x: 60, y: 74, text: '10', suit: 's' },
            { id: 'sumLbl', k: 'label', x: 83, y: 74, text: '21 点胜', enText: '21 wins', tone: 'good' }
          ]
        },
        {
          zh: '起手 A 配 10 点牌是黑杰克赔 3:2；其余不爆牌且更近 21 点赢。',
          en: 'Ace plus a 10-card pays 3:2; otherwise, staying under 21 and beating the dealer wins.',
          items: [
            { id: 'cA', k: 'card', x: 20, y: 34, text: 'A', suit: 's' },
            { id: 'cQ', k: 'card', x: 34, y: 34, text: 'Q', suit: 'd' },
            { id: 'bjLbl', k: 'label', x: 68, y: 34, text: '黑杰克 3:2', enText: 'Blackjack 3:2', tone: 'good' },
            { id: 'pushLbl', k: 'label', x: 50, y: 76, text: '更近 21 点赢', enText: 'Closer wins' }
          ]
        }
      ]
    },

    hearts: {
      scene: 'cards',
      steps: [
        {
          zh: '尽量少拿分：每张红桃 1 分，黑桃 Q 值 13 分，越低越好。',
          en: 'Avoid points: each heart is 1 point and the Queen of Spades is 13.',
          items: [
            { id: 'h9', k: 'card', x: 22, y: 34, text: '9', suit: 'h' },
            { id: 'hK', k: 'card', x: 36, y: 34, text: 'K', suit: 'h' },
            { id: 'sq', k: 'card', x: 72, y: 34, text: 'Q', suit: 's' },
            { id: 'hLbl', k: 'label', x: 29, y: 76, text: '红桃每张1分', enText: 'Hearts: 1 pt', tone: 'warn' },
            { id: 'sqLbl', k: 'label', x: 72, y: 76, text: '黑桃Q 13分', enText: 'Q♠: 13 pts', tone: 'bad' }
          ]
        },
        {
          zh: '开局先挑 3 张大牌或危险牌，按轮次方向传给别人。',
          en: 'Before play, pass 3 cards from your hand in the round direction.',
          items: [
            { id: 'p0', k: 'man', x: 15, y: 28, text: '你', enText: 'You' },
            { id: 'p1', k: 'man', x: 85, y: 28, text: '下家', enText: 'Next' },
            { id: 'passLbl', k: 'label', x: 50, y: 28, text: '传出 3 张', enText: 'Pass 3 cards', tone: 'warn' },
            { id: 'sq', k: 'card', x: 36, y: 76, text: 'Q', suit: 's' },
            { id: 'cAs', k: 'card', x: 50, y: 76, text: 'A', suit: 's' },
            { id: 'hK', k: 'card', x: 64, y: 76, text: 'K', suit: 'h' }
          ]
        },
        {
          zh: '拿梅花 2 的人先出；必须跟同花色，同花最大的人收走这墩。',
          en: '2 of clubs leads first; follow suit, and the highest card of that suit wins.',
          items: [
            { id: 'c2', k: 'card', x: 18, y: 30, text: '2', suit: 'c' },
            { id: 'c9', k: 'card', x: 36, y: 30, text: '9', suit: 'c' },
            { id: 'cJ', k: 'card', x: 54, y: 30, text: 'J', suit: 'c' },
            { id: 'c4', k: 'card', x: 72, y: 30, text: '4', suit: 'c' },
            { id: 'leadLbl', k: 'label', x: 22, y: 76, text: '梅花2先出', enText: '2♣ leads' },
            { id: 'winLbl', k: 'label', x: 66, y: 76, text: '同花大吃墩', enText: 'Highest wins', tone: 'warn' }
          ]
        },
        {
          zh: '缺该花色时可以垫出红桃；红桃落地（破冰）后才能主动领出红桃。',
          en: 'Discard hearts when void; hearts cannot be led until one has been played.',
          items: [
            { id: 'c8s', k: 'card', x: 20, y: 30, text: '8', suit: 's' },
            { id: 'cKs', k: 'card', x: 36, y: 30, text: 'K', suit: 's' },
            { id: 'c4s', k: 'card', x: 52, y: 30, text: '4', suit: 's' },
            { id: 'hQ', k: 'card', x: 72, y: 30, text: 'Q', suit: 'h' },
            { id: 'voidLbl', k: 'label', x: 26, y: 76, text: '缺花色垫红桃', enText: 'Dump when void', tone: 'warn' },
            { id: 'brkLbl', k: 'label', x: 74, y: 76, text: '红桃破冰', enText: 'Hearts broken', tone: 'good' }
          ]
        },
        {
          zh: '满 100 分结束，分最低赢；独吞 26 分反让别人各加 26。',
          en: 'Game ends at 100 points and lowest wins; taking all 26 gives others 26 each.',
          items: [
            { id: 'p0', k: 'man', x: 26, y: 36, text: '你', enText: 'You' },
            { id: 'p1', k: 'man', x: 74, y: 36, text: '对手', enText: 'Opp' },
            { id: 'lowLbl', k: 'label', x: 26, y: 76, text: '分最低赢', enText: 'Lowest wins', tone: 'good' },
            { id: 'moonLbl', k: 'label', x: 74, y: 76, text: '全收26反送分', enText: 'All 26 = Moon', tone: 'warn' }
          ]
        }
      ]
    },

    rummikub: {
      scene: 'cards',
      steps: [
        {
          zh: '出牌要凑成至少 3 张的「同色连号」或「同数不同色」。',
          en: 'Lay down sets of 3 or more: a same-colour run or a same-number group.',
          items: [
            { id: 'r3', k: 'rtile', x: 12, y: 34, text: '3', color: 'red' },
            { id: 'r4', k: 'rtile', x: 24, y: 34, text: '4', color: 'red' },
            { id: 'r5', k: 'rtile', x: 36, y: 34, text: '5', color: 'red' },
            { id: 'r7', k: 'rtile', x: 64, y: 34, text: '7', color: 'red' },
            { id: 'b7', k: 'rtile', x: 76, y: 34, text: '7', color: 'blue' },
            { id: 'o7', k: 'rtile', x: 88, y: 34, text: '7', color: 'orange' },
            { id: 'runLbl', k: 'label', x: 24, y: 76, text: '同色连号', enText: 'Same color run', tone: 'good' },
            { id: 'grpLbl', k: 'label', x: 76, y: 76, text: '同数不同色', enText: 'Same num group', tone: 'good' }
          ]
        },
        {
          zh: '第一次出牌（破冰）点数合计必须至少 30 分，不够只能摸一张。',
          en: 'Your first play must total at least 30 points, or you draw 1 tile.',
          items: [
            { id: 'b10', k: 'rtile', x: 32, y: 34, text: '10', color: 'blue' },
            { id: 'b11', k: 'rtile', x: 44, y: 34, text: '11', color: 'blue' },
            { id: 'b12', k: 'rtile', x: 56, y: 34, text: '12', color: 'blue' },
            { id: 'b13', k: 'rtile', x: 68, y: 34, text: '13', color: 'blue' },
            { id: 'meldLbl', k: 'label', x: 50, y: 76, text: '46 分 ≥ 30 破冰', enText: '46 pts: enough', tone: 'good' }
          ]
        },
        {
          zh: '破冰后就能往桌面接牌，或拆开桌面牌组配合手牌重新组合。',
          en: 'After melding, add to table sets or rearrange them using tiles from hand.',
          items: [
            { id: 'b10', k: 'rtile', x: 18, y: 26, text: '10', color: 'blue' },
            { id: 'b11', k: 'rtile', x: 30, y: 26, text: '11', color: 'blue' },
            { id: 'b12', k: 'rtile', x: 42, y: 26, text: '12', color: 'blue' },
            { id: 'b13', k: 'rtile', x: 62, y: 26, text: '13', color: 'blue' },
            { id: 'r13', k: 'rtile', x: 74, y: 26, text: '13', color: 'red' },
            { id: 'k13', k: 'rtile', x: 86, y: 26, text: '13', color: 'black' },
            { id: 'reLbl', k: 'label', x: 50, y: 76, text: '破冰后拆桌重组', enText: 'Split & reuse', tone: 'warn' }
          ]
        },
        {
          zh: '百搭牌可顶替任意牌；最先把手里所有牌出完的人赢。',
          en: 'Jokers substitute for any tile; first player to empty their rack wins.',
          items: [
            { id: 'b10', k: 'rtile', x: 24, y: 34, text: '10', color: 'blue' },
            { id: 'jok', k: 'rtile', x: 36, y: 34, text: '★', color: 'joker' },
            { id: 'b12', k: 'rtile', x: 48, y: 34, text: '12', color: 'blue' },
            { id: 'jokLbl', k: 'label', x: 76, y: 34, text: '百搭顶任意牌', enText: 'Joker = any' },
            { id: 'winLbl', k: 'label', x: 50, y: 76, text: '先出完手牌胜', enText: 'Empty rack win', tone: 'good' }
          ]
        }
      ]
    },

    liarsbar: {
      scene: 'cards',
      steps: [
        {
          zh: '每圈抽一个主题牌（J/Q/K），轮流扣着出 1–3 张并声称全是它。',
          en: 'A target rank (J/Q/K) is drawn; players play 1-3 cards face-down claiming it.',
          items: [
            { id: 'thmLbl', k: 'label', x: 50, y: 18, text: '本轮主题：Q', enText: 'Target: Q', tone: 'warn' },
            { id: 'p1', k: 'man', x: 20, y: 64, text: '出牌者', enText: 'Player' },
            { id: 'c1', k: 'card', x: 46, y: 64, back: true },
            { id: 'c2', k: 'card', x: 60, y: 64, back: true },
            { id: 'claimLbl', k: 'label', x: 83, y: 64, text: '两张 Q', enText: 'Two Qs' }
          ]
        },
        {
          zh: '下家可以质疑；翻开只要有一张不是主题牌，撒谎者就开一枪。',
          en: 'The next player can challenge; if any card is fake, the liar pulls the trigger.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 34, text: '出牌者', enText: 'Player' },
            { id: 'c1', k: 'card', x: 43, y: 34, text: 'Q', suit: 'h' },
            { id: 'c2', k: 'card', x: 57, y: 34, text: 'J', suit: 's' },
            { id: 'p2', k: 'man', x: 82, y: 34, text: '质疑者', enText: 'Doubter' },
            { id: 'chalLbl', k: 'label', x: 26, y: 76, text: '质疑翻牌', enText: 'Challenged!' },
            { id: 'lieLbl', k: 'label', x: 72, y: 76, text: '撒谎者开枪', enText: 'Liar shoots!', tone: 'bad' }
          ]
        },
        {
          zh: '万能牌 ★ 永远算真话；若全是真的，反过来由质疑的人开枪。',
          en: 'Wild ★ always counts as true; if all cards are valid, the challenger shoots.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 34, text: '出牌者', enText: 'Player' },
            { id: 'c1', k: 'card', x: 43, y: 34, text: 'Q', suit: 'h' },
            { id: 'c3', k: 'card', x: 57, y: 34, text: '★', color: 'red' },
            { id: 'p2', k: 'man', x: 82, y: 34, text: '质疑者', enText: 'Doubter' },
            { id: 'wildLbl', k: 'label', x: 26, y: 76, text: '★ 万能算真话', enText: '★ counts true', tone: 'good' },
            { id: 'selfLbl', k: 'label', x: 74, y: 76, text: '质疑者开枪', enText: 'Caller shoots', tone: 'bad' }
          ]
        },
        {
          zh: '鬼牌被质疑则除出牌者外全员开枪；6 发左轮活到最后的人赢。',
          en: 'Challenging a Joker makes everyone else shoot; last survivor wins.',
          items: [
            { id: 'ghCard', k: 'card', x: 26, y: 34, text: '👻', color: 'black' },
            { id: 'p2', k: 'man', x: 74, y: 34, text: '对手', enText: 'Opp', out: true },
            { id: 'ghLbl', k: 'label', x: 26, y: 76, text: '鬼牌一网打尽', enText: 'Joker wipes!', tone: 'warn' },
            { id: 'winLbl', k: 'label', x: 74, y: 76, text: '活到最后即胜', enText: 'Last alive win', tone: 'good' }
          ]
        }
      ]
    },

    'exploding-kittens': {
      scene: 'cards',
      steps: [
        {
          zh: '回合里可以先出任意功能牌，最后必须摸一张牌结束回合。',
          en: 'Play any action cards on your turn, then draw one card to end it.',
          items: [
            { id: 'deck', k: 'ek', x: 24, y: 34, back: true },
            { id: 'k1', k: 'ek', x: 54, y: 34, color: 'blue', text: '跳过', enText: 'Skip' },
            { id: 'k2', k: 'ek', x: 74, y: 34, color: 'purple', text: '预知', enText: 'Future' },
            { id: 'flowLbl', k: 'label', x: 50, y: 76, text: '出牌后再摸1张', enText: 'Play then draw' }
          ]
        },
        {
          zh: '功能牌能免摸牌（跳过/攻击）、偷看牌顶三张（预知）或抢手牌。',
          en: 'Action cards let you skip drawing, send extra turns, peek 3 cards, or steal.',
          items: [
            { id: 'k1', k: 'ek', x: 17, y: 34, color: 'blue', text: '跳过', enText: 'Skip' },
            { id: 'k3', k: 'ek', x: 39, y: 34, color: 'orange', text: '攻击', enText: 'Attack' },
            { id: 'k2', k: 'ek', x: 61, y: 34, color: 'purple', text: '预知', enText: 'Future' },
            { id: 'k4', k: 'ek', x: 83, y: 34, color: 'slate', text: '偷牌', enText: 'Steal' },
            { id: 'actLbl1', k: 'label', x: 25, y: 76, text: '免摸或攻击', enText: 'Skip / Attack', tone: 'warn' },
            { id: 'actLbl2', k: 'label', x: 75, y: 76, text: '偷看或偷牌', enText: 'Peek / Steal' }
          ]
        },
        {
          zh: '摸到爆炸猫时，有「拆除」自动保命，并把它偷偷塞回牌堆任意位置。',
          en: 'Draw a Kitten with a Defuse to survive and secretly place it back in the deck.',
          items: [
            { id: 'deck', k: 'ek', x: 20, y: 34, back: true },
            { id: 'boom', k: 'ek', x: 46, y: 34, color: 'red', text: '爆炸猫', enText: 'Kitten' },
            { id: 'def', k: 'ek', x: 72, y: 34, color: 'green', text: '拆除', enText: 'Defuse' },
            { id: 'defLbl', k: 'label', x: 50, y: 76, text: '拆除后放回牌堆', enText: 'Defuse & hide', tone: 'good' }
          ]
        },
        {
          zh: '手里没有拆除牌摸到爆炸猫就出局；活到最后的人赢。',
          en: 'Draw a Kitten with no Defuse and you are out; last player standing wins.',
          items: [
            { id: 'p1', k: 'man', x: 26, y: 36, text: '对手', enText: 'Opp', out: true },
            { id: 'p0', k: 'man', x: 74, y: 36, text: '你', enText: 'You' },
            { id: 'outLbl', k: 'label', x: 26, y: 76, text: '无拆除出局', enText: 'No Defuse out', tone: 'bad' },
            { id: 'winLbl', k: 'label', x: 74, y: 76, text: '最后存活胜', enText: 'Last survivor', tone: 'good' }
          ]
        }
      ]
    },

    sudoku: {
      scene: 'grid',
      board: 'cells',
      bg: 'beige',
      cols: 6,
      rows: 3,
      boxCols: 3,
      xMin: 14,
      xMax: 86,
      yMin: 16,
      yMax: 82,
      steps: [
        {
          zh: '每一行、每一列、每个九宫格里，1 到 9 都不能重复。',
          en: 'Fill digits 1 to 9 with no repeats in any row, column or 3x3 box.',
          items: [
            { id: 'n00', k: 'num', x: 20, y: 27, text: '5', theme: 'given' },
            { id: 'n01', k: 'num', x: 32, y: 27, text: '3', theme: 'given' },
            { id: 'n03', k: 'num', x: 56, y: 27, text: '6', theme: 'given' },
            { id: 'n05', k: 'num', x: 80, y: 27, text: '8', theme: 'given' },
            { id: 'n10', k: 'num', x: 20, y: 49, text: '6', theme: 'given' },
            { id: 'n12', k: 'num', x: 44, y: 49, text: '2', theme: 'given' },
            { id: 'n13', k: 'num', x: 56, y: 49, text: '1', theme: 'given' },
            { id: 'n14', k: 'num', x: 68, y: 49, text: '9', theme: 'given' },
            { id: 'n15', k: 'num', x: 80, y: 49, text: '5', theme: 'given' },
            { id: 'n21', k: 'num', x: 32, y: 71, text: '9', theme: 'given' },
            { id: 'n22', k: 'num', x: 44, y: 71, text: '8', theme: 'given' },
            { id: 'n24', k: 'num', x: 68, y: 71, text: '4', theme: 'given' },
            { id: 'n25', k: 'num', x: 80, y: 71, text: '2', theme: 'given' },
            { id: 'ruleLbl', k: 'label', x: 50, y: 91, text: '不重复填 1-9', enText: 'No repeats', tone: 'good' }
          ]
        },
        {
          zh: '点空格填入不冲突的数字，这格所在的一宫和一行都没有 7。',
          en: 'Tap a blank and pick a non-repeating digit: 7 fits this row and box.',
          items: [
            { id: 'n00', k: 'num', x: 20, y: 27, text: '5', theme: 'given' },
            { id: 'n01', k: 'num', x: 32, y: 27, text: '3', theme: 'given' },
            { id: 'n03', k: 'num', x: 56, y: 27, text: '6', theme: 'given' },
            { id: 'n05', k: 'num', x: 80, y: 27, text: '8', theme: 'given' },
            { id: 'n10', k: 'num', x: 20, y: 49, text: '6', theme: 'given' },
            { id: 'n11', k: 'num', x: 32, y: 49, text: '7', theme: 'fill' },
            { id: 'n12', k: 'num', x: 44, y: 49, text: '2', theme: 'given' },
            { id: 'n13', k: 'num', x: 56, y: 49, text: '1', theme: 'given' },
            { id: 'n14', k: 'num', x: 68, y: 49, text: '9', theme: 'given' },
            { id: 'n15', k: 'num', x: 80, y: 49, text: '5', theme: 'given' },
            { id: 'n21', k: 'num', x: 32, y: 71, text: '9', theme: 'given' },
            { id: 'n22', k: 'num', x: 44, y: 71, text: '8', theme: 'given' },
            { id: 'n24', k: 'num', x: 68, y: 71, text: '4', theme: 'given' },
            { id: 'n25', k: 'num', x: 80, y: 71, text: '2', theme: 'given' },
            { id: 'okLbl', k: 'label', x: 50, y: 91, text: '填对 +1', enText: 'Correct', tone: 'good' }
          ]
        },
        {
          zh: '填错会扣 1 条命（共 3 条命），3 条命用完就出局。',
          en: 'A wrong digit costs 1 of your 3 lives; lose all 3 and you are out.',
          items: [
            { id: 'n00', k: 'num', x: 20, y: 27, text: '5', theme: 'given' },
            { id: 'n01', k: 'num', x: 32, y: 27, text: '3', theme: 'given' },
            { id: 'n02', k: 'num', x: 44, y: 27, text: '5', theme: 'bad' },
            { id: 'n03', k: 'num', x: 56, y: 27, text: '6', theme: 'given' },
            { id: 'n05', k: 'num', x: 80, y: 27, text: '8', theme: 'given' },
            { id: 'n10', k: 'num', x: 20, y: 49, text: '6', theme: 'given' },
            { id: 'n11', k: 'num', x: 32, y: 49, text: '7', theme: 'fill' },
            { id: 'n12', k: 'num', x: 44, y: 49, text: '2', theme: 'given' },
            { id: 'n13', k: 'num', x: 56, y: 49, text: '1', theme: 'given' },
            { id: 'n14', k: 'num', x: 68, y: 49, text: '9', theme: 'given' },
            { id: 'n15', k: 'num', x: 80, y: 49, text: '5', theme: 'given' },
            { id: 'n21', k: 'num', x: 32, y: 71, text: '9', theme: 'given' },
            { id: 'n22', k: 'num', x: 44, y: 71, text: '8', theme: 'given' },
            { id: 'n24', k: 'num', x: 68, y: 71, text: '4', theme: 'given' },
            { id: 'n25', k: 'num', x: 80, y: 71, text: '2', theme: 'given' },
            { id: 'badLbl', k: 'label', x: 50, y: 91, text: '同宫冲突 · 命 -1', enText: 'Conflict · -1', tone: 'bad' }
          ]
        },
        {
          zh: '所有玩家做同一道题同时竞速，最先全部填对的人赢。',
          en: 'Everyone races on the same puzzle; the first to finish all blanks wins.',
          items: [
            { id: 'n00', k: 'num', x: 20, y: 27, text: '5', theme: 'given' },
            { id: 'n01', k: 'num', x: 32, y: 27, text: '3', theme: 'given' },
            { id: 'n02', k: 'num', x: 44, y: 27, text: '4', theme: 'good' },
            { id: 'n03', k: 'num', x: 56, y: 27, text: '6', theme: 'given' },
            { id: 'n04', k: 'num', x: 68, y: 27, text: '7', theme: 'good' },
            { id: 'n05', k: 'num', x: 80, y: 27, text: '8', theme: 'given' },
            { id: 'n10', k: 'num', x: 20, y: 49, text: '6', theme: 'given' },
            { id: 'n11', k: 'num', x: 32, y: 49, text: '7', theme: 'fill' },
            { id: 'n12', k: 'num', x: 44, y: 49, text: '2', theme: 'given' },
            { id: 'n13', k: 'num', x: 56, y: 49, text: '1', theme: 'given' },
            { id: 'n14', k: 'num', x: 68, y: 49, text: '9', theme: 'given' },
            { id: 'n15', k: 'num', x: 80, y: 49, text: '5', theme: 'given' },
            { id: 'n20', k: 'num', x: 20, y: 71, text: '1', theme: 'good' },
            { id: 'n21', k: 'num', x: 32, y: 71, text: '9', theme: 'given' },
            { id: 'n22', k: 'num', x: 44, y: 71, text: '8', theme: 'given' },
            { id: 'n23', k: 'num', x: 56, y: 71, text: '3', theme: 'good' },
            { id: 'n24', k: 'num', x: 68, y: 71, text: '4', theme: 'given' },
            { id: 'n25', k: 'num', x: 80, y: 71, text: '2', theme: 'given' },
            { id: 'winLbl', k: 'label', x: 50, y: 91, text: '先填完获胜', enText: 'Finish first', tone: 'good' }
          ]
        }
      ]
    },

    minesweeper: {
      scene: 'grid',
      board: 'cells',
      bg: 'beige',
      cols: 5,
      rows: 4,
      xMin: 20,
      xMax: 80,
      yMin: 8,
      yMax: 80,
      steps: [
        {
          zh: '开局盖着格子，先点一格翻开安全区，第一下永远不会是雷。',
          en: 'Tap any covered cell to start; your very first click is always safe.',
          items: [
            { id: 'c00', k: 'num', x: 26, y: 17, text: '', theme: 'cover' },
            { id: 'c01', k: 'num', x: 38, y: 17, text: '', theme: 'cover' },
            { id: 'c02', k: 'num', x: 50, y: 17, text: '', theme: 'cover' },
            { id: 'c03', k: 'num', x: 62, y: 17, text: '', theme: 'cover', hasMine: true },
            { id: 'c04', k: 'num', x: 74, y: 17, text: '', theme: 'cover' },
            { id: 'c10', k: 'num', x: 26, y: 35, text: '', theme: 'cover' },
            { id: 'c11', k: 'num', x: 38, y: 35, text: '', theme: 'cover' },
            { id: 'c12', k: 'num', x: 50, y: 35, text: '', theme: 'cover' },
            { id: 'c13', k: 'num', x: 62, y: 35, text: '', theme: 'cover' },
            { id: 'c14', k: 'num', x: 74, y: 35, text: '', theme: 'cover', hasMine: true },
            { id: 'c20', k: 'num', x: 26, y: 53, text: '', theme: 'cover' },
            { id: 'c21', k: 'num', x: 38, y: 53, text: '', theme: 'cover', hasMine: true },
            { id: 'c22', k: 'num', x: 50, y: 53, text: '', theme: 'cover' },
            { id: 'c23', k: 'num', x: 62, y: 53, text: '', theme: 'cover' },
            { id: 'c24', k: 'num', x: 74, y: 53, text: '', theme: 'cover' },
            { id: 'c30', k: 'num', x: 26, y: 71, text: '', theme: 'cover' },
            { id: 'c31', k: 'num', x: 38, y: 71, text: '', theme: 'cover' },
            { id: 'c32', k: 'num', x: 50, y: 71, text: '', theme: 'cover' },
            { id: 'c33', k: 'num', x: 62, y: 71, text: '', theme: 'cover' },
            { id: 'c34', k: 'num', x: 74, y: 71, text: '', theme: 'cover' },
            { id: 'safeLbl', k: 'label', x: 50, y: 91, text: '首击必安全', enText: 'First tap safe', tone: 'good' }
          ]
        },
        {
          zh: '数字表示周围 8 格有几颗雷；点到 0 会自动连片翻开。',
          en: 'Numbers count mines in the 8 neighbors; zeros open safe areas at once.',
          items: [
            { id: 'c00', k: 'num', x: 26, y: 17, text: '', theme: 'ms' },
            { id: 'c01', k: 'num', x: 38, y: 17, text: '', theme: 'ms' },
            { id: 'c02', k: 'num', x: 50, y: 17, text: '1', theme: 'ms' },
            { id: 'c03', k: 'num', x: 62, y: 17, text: '', theme: 'cover', hasMine: true },
            { id: 'c04', k: 'num', x: 74, y: 17, text: '', theme: 'cover' },
            { id: 'c10', k: 'num', x: 26, y: 35, text: '1', theme: 'ms' },
            { id: 'c11', k: 'num', x: 38, y: 35, text: '1', theme: 'ms' },
            { id: 'c12', k: 'num', x: 50, y: 35, text: '2', theme: 'ms' },
            { id: 'c13', k: 'num', x: 62, y: 35, text: '', theme: 'cover' },
            { id: 'c14', k: 'num', x: 74, y: 35, text: '', theme: 'cover', hasMine: true },
            { id: 'c20', k: 'num', x: 26, y: 53, text: '', theme: 'cover' },
            { id: 'c21', k: 'num', x: 38, y: 53, text: '', theme: 'cover', hasMine: true },
            { id: 'c22', k: 'num', x: 50, y: 53, text: '', theme: 'cover' },
            { id: 'c23', k: 'num', x: 62, y: 53, text: '', theme: 'cover' },
            { id: 'c24', k: 'num', x: 74, y: 53, text: '', theme: 'cover' },
            { id: 'c30', k: 'num', x: 26, y: 71, text: '', theme: 'cover' },
            { id: 'c31', k: 'num', x: 38, y: 71, text: '', theme: 'cover' },
            { id: 'c32', k: 'num', x: 50, y: 71, text: '', theme: 'cover' },
            { id: 'c33', k: 'num', x: 62, y: 71, text: '', theme: 'cover' },
            { id: 'c34', k: 'num', x: 74, y: 71, text: '', theme: 'cover' },
            { id: 'cntLbl', k: 'label', x: 50, y: 91, text: '数字 = 周围雷数', enText: 'Count nearby', tone: 'warn' }
          ]
        },
        {
          zh: '确定是雷的格子就插上旗做记号，插旗的格不会误点翻开。',
          en: 'Flag suspected mines to mark them; flagged cells cannot be clicked.',
          items: [
            { id: 'c00', k: 'num', x: 26, y: 17, text: '', theme: 'ms' },
            { id: 'c01', k: 'num', x: 38, y: 17, text: '', theme: 'ms' },
            { id: 'c02', k: 'num', x: 50, y: 17, text: '1', theme: 'ms' },
            { id: 'c03', k: 'num', x: 62, y: 17, text: '', theme: 'cover', hasMine: true },
            { id: 'c04', k: 'num', x: 74, y: 17, text: '', theme: 'cover' },
            { id: 'c10', k: 'num', x: 26, y: 35, text: '1', theme: 'ms' },
            { id: 'c11', k: 'num', x: 38, y: 35, text: '1', theme: 'ms' },
            { id: 'c12', k: 'num', x: 50, y: 35, text: '2', theme: 'ms' },
            { id: 'c13', k: 'num', x: 62, y: 35, text: '', theme: 'cover' },
            { id: 'c14', k: 'num', x: 74, y: 35, text: '', theme: 'cover', hasMine: true },
            { id: 'c20', k: 'num', x: 26, y: 53, text: '', theme: 'cover' },
            { id: 'c21', k: 'num', x: 38, y: 53, text: '', theme: 'cover', hasMine: true },
            { id: 'f21', k: 'flag', x: 38, y: 53 },
            { id: 'c22', k: 'num', x: 50, y: 53, text: '', theme: 'cover' },
            { id: 'c23', k: 'num', x: 62, y: 53, text: '', theme: 'cover' },
            { id: 'c24', k: 'num', x: 74, y: 53, text: '', theme: 'cover' },
            { id: 'c30', k: 'num', x: 26, y: 71, text: '', theme: 'cover' },
            { id: 'c31', k: 'num', x: 38, y: 71, text: '', theme: 'cover' },
            { id: 'c32', k: 'num', x: 50, y: 71, text: '', theme: 'cover' },
            { id: 'c33', k: 'num', x: 62, y: 71, text: '', theme: 'cover' },
            { id: 'c34', k: 'num', x: 74, y: 71, text: '', theme: 'cover' },
            { id: 'flgLbl', k: 'label', x: 50, y: 91, text: '插旗标记防误触', enText: 'Flag safely', tone: 'good' }
          ]
        },
        {
          zh: '点到雷就出局；最先翻完所有安全格，或最后存活的人赢。',
          en: 'Hitting a mine puts you out; clear all safe cells or outlast rivals.',
          items: [
            { id: 'c00', k: 'num', x: 26, y: 17, text: '', theme: 'ms' },
            { id: 'c01', k: 'num', x: 38, y: 17, text: '', theme: 'ms' },
            { id: 'c02', k: 'num', x: 50, y: 17, text: '1', theme: 'ms' },
            { id: 'm03', k: 'mine', x: 62, y: 17, exploded: true },
            { id: 'c04', k: 'num', x: 74, y: 17, text: '', theme: 'cover' },
            { id: 'c10', k: 'num', x: 26, y: 35, text: '1', theme: 'ms' },
            { id: 'c11', k: 'num', x: 38, y: 35, text: '1', theme: 'ms' },
            { id: 'c12', k: 'num', x: 50, y: 35, text: '2', theme: 'ms' },
            { id: 'c13', k: 'num', x: 62, y: 35, text: '', theme: 'cover' },
            { id: 'm14', k: 'mine', x: 74, y: 35 },
            { id: 'c20', k: 'num', x: 26, y: 53, text: '', theme: 'cover' },
            { id: 'm21', k: 'mine', x: 38, y: 53 },
            { id: 'c22', k: 'num', x: 50, y: 53, text: '', theme: 'cover' },
            { id: 'c23', k: 'num', x: 62, y: 53, text: '', theme: 'cover' },
            { id: 'c24', k: 'num', x: 74, y: 53, text: '', theme: 'cover' },
            { id: 'c30', k: 'num', x: 26, y: 71, text: '', theme: 'cover' },
            { id: 'c31', k: 'num', x: 38, y: 71, text: '', theme: 'cover' },
            { id: 'c32', k: 'num', x: 50, y: 71, text: '', theme: 'cover' },
            { id: 'c33', k: 'num', x: 62, y: 71, text: '', theme: 'cover' },
            { id: 'c34', k: 'num', x: 74, y: 71, text: '', theme: 'cover' },
            { id: 'boomLbl', k: 'label', x: 50, y: 91, text: '踩雷出局', enText: 'Mine · Out', tone: 'bad' }
          ]
        }
      ]
    },

    battleship: {
      scene: 'grid',
      board: 'cells',
      boardStyle: 'sea',
      bg: 'beige',
      cols: 5,
      rows: 4,
      xMin: 20,
      xMax: 80,
      yMin: 8,
      yMax: 80,
      steps: [
        {
          zh: '先把战舰横竖摆进格子藏好，摆完同时开战。',
          en: 'Hide your ships horizontally or vertically on the grid to start.',
          items: [
            { id: 's1a', k: 'ship', x: 38, y: 35 },
            { id: 's1b', k: 'ship', x: 50, y: 35 },
            { id: 's1c', k: 'ship', x: 62, y: 35 },
            { id: 's2a', k: 'ship', x: 26, y: 53 },
            { id: 's2b', k: 'ship', x: 26, y: 71 },
            { id: 'plcLbl', k: 'label', x: 50, y: 91, text: '隐藏摆船', enText: 'Place ships', tone: 'good' }
          ]
        },
        {
          zh: '双方轮流选一格开炮，没打中显示水花，换对方打。',
          en: 'Take turns firing at cells; a miss splashes and passes the turn.',
          items: [
            { id: 's1a', k: 'ship', x: 38, y: 35 },
            { id: 's1b', k: 'ship', x: 50, y: 35 },
            { id: 's1c', k: 'ship', x: 62, y: 35 },
            { id: 's2a', k: 'ship', x: 26, y: 53 },
            { id: 's2b', k: 'ship', x: 26, y: 71 },
            { id: 'miss1', k: 'miss', x: 62, y: 17 },
            { id: 'missLbl', k: 'label', x: 50, y: 91, text: '未命中 · 换手', enText: 'Miss · Next', tone: 'warn' }
          ]
        },
        {
          zh: '打中船身会标记命中（不连打，一样轮流开炮）。',
          en: 'A hit marks the target cell, and the turn still passes.',
          items: [
            { id: 's1a', k: 'ship', x: 38, y: 35 },
            { id: 's1b', k: 'ship', x: 50, y: 35 },
            { id: 's1c', k: 'ship', x: 62, y: 35 },
            { id: 's2a', k: 'ship', x: 26, y: 53 },
            { id: 's2b', k: 'ship', x: 26, y: 71 },
            { id: 'miss1', k: 'miss', x: 62, y: 17 },
            { id: 'hit1', k: 'hit', x: 38, y: 35 },
            { id: 'hitLbl', k: 'label', x: 50, y: 91, text: '命中一格', enText: 'Direct hit', tone: 'bad' }
          ]
        },
        {
          zh: '同一艘船的格子全被打中就击沉；先击沉对方全部战舰赢。',
          en: 'Hit every cell of a ship to sink it; sink the whole fleet to win.',
          items: [
            { id: 's1a', k: 'ship', x: 38, y: 35, sunk: true },
            { id: 's1b', k: 'ship', x: 50, y: 35, sunk: true },
            { id: 's1c', k: 'ship', x: 62, y: 35, sunk: true },
            { id: 's2a', k: 'ship', x: 26, y: 53, sunk: true },
            { id: 's2b', k: 'ship', x: 26, y: 71, sunk: true },
            { id: 'miss1', k: 'miss', x: 62, y: 17 },
            { id: 'hit1', k: 'hit', x: 38, y: 35 },
            { id: 'hit2', k: 'hit', x: 50, y: 35 },
            { id: 'hit3', k: 'hit', x: 62, y: 35 },
            { id: 'hit4', k: 'hit', x: 26, y: 53 },
            { id: 'hit5', k: 'hit', x: 26, y: 71 },
            { id: 'winLbl', k: 'label', x: 50, y: 91, text: '全舰击沉获胜', enText: 'All sunk · Win', tone: 'good' }
          ]
        }
      ]
    },

    '2048': {
      scene: 'grid',
      board: 'cells',
      boardStyle: 'g2048',
      bg: 'beige',
      cols: 4,
      rows: 4,
      xMin: 28,
      xMax: 72,
      yMin: 8,
      yMax: 80,
      steps: [
        {
          zh: '开局棋盘上有两块数字，每次只能朝上下左右一个方向滑。',
          en: 'Start with two tiles; each turn, slide every tile in one direction.',
          items: [
            { id: 't1', k: 'num', x: 44.5, y: 17, text: '2', theme: '2048' },
            { id: 't2', k: 'num', x: 66.5, y: 17, text: '2', theme: '2048' },
            { id: 'dirLbl', k: 'label', x: 50, y: 91, text: '上下左右滑动', enText: 'Slide any way' }
          ]
        },
        {
          dir: 'left',
          zh: '向左滑，同一行相同的两个 2 合并成 4，空格新出一块。',
          en: 'Slide left: two 2s merge into 4, and a new tile spawns.',
          items: [
            { id: 't1', k: 'num', x: 33.5, y: 17, text: '4', theme: '2048' },
            { id: 't3', k: 'num', x: 55.5, y: 17, text: '2', theme: '2048' },
            { id: 'm1Lbl', k: 'label', x: 50, y: 91, text: '← 左滑 · 2+2=4', enText: 'Left: 2+2 = 4', tone: 'good' }
          ]
        },
        {
          dir: 'down',
          zh: '向下滑，所有方块一起滑到底，每次有效滑动都会出新块。',
          en: 'Slide down: all tiles slide to the bottom and a new tile appears.',
          items: [
            { id: 't1', k: 'num', x: 33.5, y: 71, text: '4', theme: '2048' },
            { id: 't3', k: 'num', x: 55.5, y: 71, text: '2', theme: '2048' },
            { id: 't4', k: 'num', x: 55.5, y: 35, text: '2', theme: '2048' },
            { id: 'dLbl', k: 'label', x: 50, y: 91, text: '↓ 下滑 · 出新块', enText: 'Down + new 2', tone: 'warn' }
          ]
        },
        {
          dir: 'down',
          zh: '不断合并凑出 2048 就赢，棋盘塞满没法动就比最高分。',
          en: 'Keep merging to make 2048 and win; if locked, highest score wins.',
          items: [
            { id: 't1', k: 'num', x: 33.5, y: 71, text: '4', theme: '2048' },
            { id: 't3', k: 'num', x: 55.5, y: 71, text: '4', theme: '2048' },
            { id: 't5', k: 'num', x: 66.5, y: 17, text: '2', theme: '2048' },
            { id: 'winLbl', k: 'label', x: 50, y: 91, text: '↓ 合并 · 冲2048', enText: 'Merge to 2048', tone: 'good' }
          ]
        }
      ]
    },

    numberbomb: {
      scene: 'cards',
      bg: 'beige',
      steps: [
        {
          zh: '系统在 1 到 100 里藏一个炸弹数字，每人 3 条命轮流猜。',
          en: 'A bomb number hides between 1 and 100; players have 3 lives.',
          items: [
            { id: 'lo', k: 'num', x: 22, y: 30, text: '1', theme: 'given' },
            { id: 'rangeLbl', k: 'label', x: 50, y: 30, text: '猜 1 ~ 100', enText: 'Range 1-100' },
            { id: 'hi', k: 'num', x: 78, y: 30, text: '100', theme: 'given' },
            { id: 'boom', k: 'mine', x: 34, y: 74 },
            { id: 'lifeLbl', k: 'label', x: 62, y: 74, text: '每人 3 条命', enText: '3 lives each', tone: 'warn' }
          ]
        },
        {
          zh: '猜 50 大了，上限就缩成 49；猜小了就把下限往上缩。',
          en: 'Guess 50 too high and the top shrinks to 49; too low raises the floor.',
          items: [
            { id: 'lo', k: 'num', x: 22, y: 30, text: '1', theme: 'given' },
            { id: 'rangeLbl', k: 'label', x: 50, y: 30, text: '猜50大了', enText: '50 too high', tone: 'warn' },
            { id: 'hi', k: 'num', x: 78, y: 30, text: '49', theme: 'warn' },
            { id: 'g1', k: 'num', x: 50, y: 74, text: '50', theme: 'warn' }
          ]
        },
        {
          zh: '猜 32 小了，范围继续缩成 33 到 49，越往后越窄。',
          en: 'Guess 32 too low and the range tightens to 33-49.',
          items: [
            { id: 'lo', k: 'num', x: 22, y: 30, text: '33', theme: 'fill' },
            { id: 'rangeLbl', k: 'label', x: 50, y: 30, text: '猜32小了', enText: '32 too low' },
            { id: 'hi', k: 'num', x: 78, y: 30, text: '49', theme: 'warn' },
            { id: 'g2', k: 'num', x: 50, y: 74, text: '32', theme: 'fill' }
          ]
        },
        {
          zh: '猜中炸弹扣 1 条命并重开一轮；最后还有命的人赢。',
          en: 'Hitting the bomb costs 1 life and resets; last survivor wins.',
          items: [
            { id: 'p1', k: 'man', x: 24, y: 38, text: '猜中者', enText: 'Hitter', out: true },
            { id: 'boom', k: 'mine', x: 50, y: 38, exploded: true },
            { id: 'p2', k: 'man', x: 76, y: 38, text: '对手', enText: 'Rival' },
            { id: 'hitLbl', k: 'label', x: 24, y: 76, text: '中弹扣1命', enText: 'Bomb · -1 life', tone: 'bad' },
            { id: 'winLbl', k: 'label', x: 76, y: 76, text: '活到最后胜', enText: 'Last one wins', tone: 'good' }
          ]
        }
      ]
    },

    twentyfour: {
      scene: 'cards',
      steps: [
        {
          zh: '每轮发 4 张牌，用加减乘除和括号算出 24，每张只能用一次。',
          en: 'Use all 4 cards once each with + - x / and brackets to make 24.',
          items: [
            { id: 'c3', k: 'card', x: 20, y: 34, text: '3', suit: 's' },
            { id: 'c4', k: 'card', x: 40, y: 34, text: '4', suit: 'h' },
            { id: 'c5', k: 'card', x: 60, y: 34, text: '5', suit: 'c' },
            { id: 'c6', k: 'card', x: 80, y: 34, text: '6', suit: 'd' },
            { id: 'goalLbl', k: 'label', x: 50, y: 76, text: '凑出 24 点', enText: 'Make 24', tone: 'good' }
          ]
        },
        {
          zh: '比如先把 5、3、4 算成 4。',
          en: 'For example, first combine 5 + 3 - 4 to get 4.',
          items: [
            { id: 'c5', k: 'card', x: 18, y: 34, text: '5', suit: 'c' },
            { id: 'c3', k: 'card', x: 34, y: 34, text: '3', suit: 's' },
            { id: 'c4', k: 'card', x: 50, y: 34, text: '4', suit: 'h' },
            { id: 'c6', k: 'card', x: 80, y: 34, text: '6', suit: 'd' },
            { id: 'subLbl', k: 'label', x: 34, y: 76, text: '5 + 3 - 4 = 4', enText: '5 + 3 - 4 = 4' }
          ]
        },
        {
          expr: '(5 + 3 - 4) * 6',
          zh: '再乘上剩下的 6，四张牌都用完正好等于 24。',
          en: 'Then multiply by the remaining 6 to reach 24.',
          items: [
            { id: 'c5', k: 'card', x: 18, y: 34, text: '5', suit: 'c' },
            { id: 'c3', k: 'card', x: 34, y: 34, text: '3', suit: 's' },
            { id: 'c4', k: 'card', x: 50, y: 34, text: '4', suit: 'h' },
            { id: 'c6', k: 'card', x: 80, y: 34, text: '6', suit: 'd' },
            { id: 'ansLbl', k: 'label', x: 50, y: 76, text: '(5+3-4)×6 = 24', enText: '(5+3-4)x6 = 24', tone: 'good' }
          ]
        },
        {
          zh: '大家同时抢答，最先算出 24 点的人赢下这一轮。',
          en: 'Everyone races at once; the fastest correct answer wins the round.',
          items: [
            { id: 'p0', k: 'man', x: 28, y: 36, text: '你', enText: 'You' },
            { id: 'p1', k: 'man', x: 72, y: 36, text: '对手', enText: 'Opp' },
            { id: 'winLbl', k: 'label', x: 28, y: 76, text: '最快答对赢', enText: 'Fastest wins', tone: 'good' },
            { id: 'allLbl', k: 'label', x: 72, y: 76, text: '全员同题抢答', enText: 'Race to solve' }
          ]
        }
      ]
    },

    davinci: {
      scene: 'cards',
      steps: [
        {
          zh: '所有牌按数字从小到大排好，同数字时黑色在左边、白色在右边。',
          en: 'Tiles are sorted small to big; with equal numbers, black sits left.',
          items: [
            { id: 'm1', k: 'num', x: 28, y: 36, text: '2', theme: 'dv-b' },
            { id: 'm2', k: 'num', x: 43, y: 36, text: '2', theme: 'dv-w' },
            { id: 'm3', k: 'num', x: 58, y: 36, text: '6', theme: 'dv-b' },
            { id: 'm4', k: 'num', x: 73, y: 36, text: '9', theme: 'dv-w' },
            { id: 'sortLbl', k: 'label', x: 50, y: 76, text: '从小到大 · 黑左白右', enText: 'Low to high', tone: 'good' }
          ]
        },
        {
          zh: '轮到你先摸一张牌再猜对手暗牌，猜对了对方就把这张翻开。',
          en: 'Draw then guess an opponent tile; if right, that tile flips open.',
          items: [
            { id: 'o1', k: 'num', x: 35, y: 24, text: '?', theme: 'dv-b' },
            { id: 'o2', k: 'num', x: 50, y: 24, text: '5', theme: 'dv-w' },
            { id: 'o3', k: 'num', x: 65, y: 24, text: '?', theme: 'dv-b' },
            { id: 'hitLbl', k: 'label', x: 50, y: 50, text: '猜对翻开', enText: 'Correct!', tone: 'good' },
            { id: 'm1', k: 'num', x: 28, y: 76, text: '2', theme: 'dv-b' },
            { id: 'm2', k: 'num', x: 43, y: 76, text: '2', theme: 'dv-w' },
            { id: 'm3', k: 'num', x: 58, y: 76, text: '6', theme: 'dv-b' },
            { id: 'm4', k: 'num', x: 73, y: 76, text: '9', theme: 'dv-w' }
          ]
        },
        {
          zh: '猜错了，就把刚摸的牌插回手牌，再选自己一张暗牌翻开。',
          en: 'If wrong, insert your drawn tile and flip one of your own tiles.',
          items: [
            { id: 'o1', k: 'num', x: 35, y: 24, text: '?', theme: 'dv-b' },
            { id: 'o2', k: 'num', x: 50, y: 24, text: '5', theme: 'dv-w' },
            { id: 'o3', k: 'num', x: 65, y: 24, text: '?', theme: 'dv-b' },
            { id: 'penLbl', k: 'label', x: 50, y: 50, text: '猜错罚翻自己', enText: 'Wrong guess', tone: 'bad' },
            { id: 'm1', k: 'num', x: 28, y: 76, text: '2', theme: 'dv-b' },
            { id: 'm2', k: 'num', x: 43, y: 76, text: '2', theme: 'dv-w' },
            { id: 'm3', k: 'num', x: 58, y: 76, text: '6', theme: 'dv-b-bad' },
            { id: 'm4', k: 'num', x: 73, y: 76, text: '9', theme: 'dv-w' }
          ]
        },
        {
          zh: '谁的牌全部被翻开就淘汰，最后还留着暗牌的人赢。',
          en: 'Once all your tiles are revealed you are out; last survivor wins.',
          items: [
            { id: 'op', k: 'man', x: 24, y: 26, text: '对手', enText: 'Opp', out: true },
            { id: 'o1', k: 'num', x: 52, y: 26, text: '3', theme: 'dv-b' },
            { id: 'o2', k: 'num', x: 66, y: 26, text: '5', theme: 'dv-w' },
            { id: 'o3', k: 'num', x: 80, y: 26, text: '7', theme: 'dv-b' },
            { id: 'me', k: 'man', x: 24, y: 74, text: '你', enText: 'You' },
            { id: 'winLbl', k: 'label', x: 64, y: 74, text: '全翻出局 · 胜', enText: 'All revealed', tone: 'good' }
          ]
        }
      ]
    },

    oldmaid: {
      scene: 'cards',
      steps: [
        {
          zh: '开局先把手里点数相同的两张牌配对弃掉，鬼牌不能配对。',
          en: 'Discard any pairs of the same rank at the start; the Joker never pairs.',
          items: [
            { id: 'c7a', k: 'card', x: 30, y: 34, text: '7', suit: 's' },
            { id: 'c7b', k: 'card', x: 45, y: 34, text: '7', suit: 'h' },
            { id: 'cK', k: 'card', x: 70, y: 34, text: 'K', suit: 'c' },
            { id: 'pairLbl', k: 'label', x: 38, y: 76, text: '同点数成对弃掉', enText: 'Discard pairs', tone: 'good' }
          ]
        },
        {
          zh: '轮到你时，从下一位还有牌的玩家手里盲抽一张背面牌。',
          en: 'On your turn, draw one face-down card from the next player.',
          items: [
            { id: 'p1', k: 'man', x: 20, y: 26, text: '下家', enText: 'Next' },
            { id: 'd1', k: 'card', x: 50, y: 26, back: true },
            { id: 'd2', k: 'card', x: 65, y: 26, back: true },
            { id: 'cK', k: 'card', x: 24, y: 74, text: 'K', suit: 'c' },
            { id: 'c9', k: 'card', x: 38, y: 74, text: '9', suit: 'd' },
            { id: 'drawLbl', k: 'label', x: 72, y: 74, text: '盲抽一张', enText: 'Draw 1 card' }
          ]
        },
        {
          zh: '抽到的牌若和手里某张同点数，就会自动配成对子弃掉。',
          en: 'If the drawn card matches a rank in your hand, both discard.',
          items: [
            { id: 'p1', k: 'man', x: 20, y: 26, text: '下家', enText: 'Next' },
            { id: 'd2', k: 'card', x: 50, y: 26, back: true },
            { id: 'cK', k: 'card', x: 24, y: 74, text: 'K', suit: 'c' },
            { id: 'd1', k: 'card', x: 38, y: 74, text: 'K', suit: 's' },
            { id: 'c9', k: 'card', x: 52, y: 74, text: '9', suit: 'd' },
            { id: 'pairLbl', k: 'label', x: 76, y: 74, text: '凑对弃掉', enText: 'Pair out', tone: 'good' }
          ]
        },
        {
          zh: '出完牌的人直接脱身；最后唯一还拿着鬼牌的人输。',
          en: 'Empty your hand to be safe; the last player holding the Joker loses.',
          items: [
            { id: 'p0', k: 'man', x: 24, y: 34, text: '你', enText: 'You' },
            { id: 'winLbl', k: 'label', x: 24, y: 76, text: '出完牌获胜', enText: 'Empty = safe', tone: 'good' },
            { id: 'p1', k: 'man', x: 58, y: 34, text: '对手', enText: 'Opp', out: true },
            { id: 'd2', k: 'card', x: 80, y: 34, text: '鬼牌', enText: 'Joker', color: 'red' },
            { id: 'loseLbl', k: 'label', x: 70, y: 76, text: '剩鬼牌输', enText: 'Joker loses', tone: 'bad' }
          ]
        }
      ]
    },

    liarsdice: {
      scene: 'cards',
      steps: [
        {
          zh: '每轮每人摇自己的骰子，只能看到自己的点数。',
          en: 'Each round everyone rolls hidden dice and only sees their own.',
          items: [
            { id: 'da1', k: 'dice', x: 32, y: 34, value: 1 },
            { id: 'da2', k: 'dice', x: 50, y: 34, value: 4 },
            { id: 'da3', k: 'dice', x: 68, y: 34, value: 6 },
            { id: 'peekLbl', k: 'label', x: 50, y: 76, text: '只看自己的骰子', enText: 'Only see yours' }
          ]
        },
        {
          zh: '轮流叫全场总数；默认 1 点可当任何点数（叫 1 点后失效）。',
          en: 'Bid on total dice; 1s are wild by default unless someone bids 1s.',
          items: [
            { id: 'da1', k: 'dice', x: 20, y: 34, value: 1 },
            { id: 'da2', k: 'dice', x: 34, y: 34, value: 4 },
            { id: 'da3', k: 'dice', x: 48, y: 34, value: 6 },
            { id: 'onesLbl', k: 'label', x: 76, y: 34, text: '1 点万能', enText: '1s are wild' },
            { id: 'bidLbl', k: 'label', x: 50, y: 76, text: '叫：3 个 4', enText: 'Bid: 3 x 4', tone: 'warn' }
          ]
        },
        {
          zh: '下家要么把个数往上加，要么同个数换更大点数（1 点最大）。',
          en: 'Raise by bidding more dice or a higher face (1 beats 2 to 6).',
          items: [
            { id: 'da1', k: 'dice', x: 20, y: 34, value: 1 },
            { id: 'da2', k: 'dice', x: 34, y: 34, value: 4 },
            { id: 'da3', k: 'dice', x: 48, y: 34, value: 6 },
            { id: 'onesLbl', k: 'label', x: 76, y: 34, text: '1 点万能', enText: '1s are wild' },
            { id: 'p1', k: 'man', x: 20, y: 74, text: '你', enText: 'You' },
            { id: 'bidLbl', k: 'label', x: 50, y: 74, text: '加叫 4 个 4', enText: 'Raise: 4 x 4', tone: 'warn' },
            { id: 'p2', k: 'man', x: 80, y: 74, text: '对手', enText: 'Opp' }
          ]
        },
        {
          bidQty: 4,
          bidFace: 4,
          onesWild: true,
          zh: '开骰亮出全桌：3 个 4 加 1 个万能 1 共 4 个，够数了挑战者扣骰！',
          en: 'Reveal all: three 4s plus one wild 1 make 4, so the challenger loses one.',
          items: [
            { id: 'da1', k: 'dice', x: 16, y: 28, value: 1 },
            { id: 'da2', k: 'dice', x: 30, y: 28, value: 4 },
            { id: 'da3', k: 'dice', x: 44, y: 28, value: 6 },
            { id: 'db1', k: 'dice', x: 62, y: 28, value: 4 },
            { id: 'db2', k: 'dice', x: 76, y: 28, value: 4 },
            { id: 'db3', k: 'dice', x: 90, y: 28, value: 2 },
            { id: 'cntLbl', k: 'label', x: 50, y: 74, text: '共 4 个 4 · 够数', enText: 'Four 4s: true', tone: 'good' }
          ]
        }
      ]
    },

    'mahjong-cantonese': {
      scene: 'cards',
      bg: 'green',
      steps: [
        {
          zh: '胡牌要凑成 4 副面子（顺子或刻子）加 1 对将，共 14 张牌。',
          en: 'Win with 14 tiles: 4 melds (sequences or triplets) plus 1 pair.',
          items: [
            { id: 'm1', k: 'mj', x: 10, y: 24, text: '二万', enText: '2 Wan', suit: 'wan', n: 2 },
            { id: 'm2', k: 'mj', x: 20, y: 24, text: '三万', enText: '3 Wan', suit: 'wan', n: 3 },
            { id: 'm3', k: 'mj', x: 30, y: 24, text: '四万', enText: '4 Wan', suit: 'wan', n: 4 },
            { id: 'm4', k: 'mj', x: 44, y: 24, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'm5', k: 'mj', x: 54, y: 24, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'm6', k: 'mj', x: 64, y: 24, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'meldLbl', k: 'label', x: 84, y: 24, text: '4 副面子', enText: '4 melds', tone: 'good' },
            { id: 'm7', k: 'mj', x: 12, y: 72, text: '东风', enText: 'E Wnd', suit: 'feng', n: 1 },
            { id: 'm8', k: 'mj', x: 22, y: 72, text: '东风', enText: 'E Wnd', suit: 'feng', n: 1 },
            { id: 'm9', k: 'mj', x: 32, y: 72, text: '东风', enText: 'E Wnd', suit: 'feng', n: 1 },
            { id: 'm10', k: 'mj', x: 45, y: 72, text: '六条', enText: '6 Tiao', suit: 'tiao', n: 6 },
            { id: 'm11', k: 'mj', x: 55, y: 72, text: '七条', enText: '7 Tiao', suit: 'tiao', n: 7 },
            { id: 'm12', k: 'mj', x: 65, y: 72, text: '八条', enText: '8 Tiao', suit: 'tiao', n: 8 },
            { id: 'm13', k: 'mj', x: 79, y: 72, text: '红中', enText: 'Red Drg', suit: 'jian', n: 1, color: 'red' },
            { id: 'm14', k: 'mj', x: 89, y: 72, text: '红中', enText: 'Red Drg', suit: 'jian', n: 1, color: 'red' }
          ]
        },
        {
          zh: '广东麻将可以「吃」上家打出的牌，凑成连续 3 张的顺子。',
          en: 'Cantonese Mahjong allows Chowing a discard from the upstream player.',
          items: [
            { id: 'm3', k: 'mj', x: 24, y: 32, text: '四万', enText: '4 Wan', suit: 'wan', n: 4 },
            { id: 'm1', k: 'mj', x: 54, y: 32, text: '二万', enText: '2 Wan', suit: 'wan', n: 2 },
            { id: 'm2', k: 'mj', x: 66, y: 32, text: '三万', enText: '3 Wan', suit: 'wan', n: 3 },
            { id: 'chowLbl', k: 'label', x: 50, y: 76, text: '吃上家 · 顺子', enText: 'Chow: a run', tone: 'good' }
          ]
        },
        {
          zh: '凑 3 张一样可以「碰」，4 张一样可以「杠」并从牌尾补一张。',
          en: 'Claim 3 of a kind to Pung, or 4 of a kind to Kong and draw a tile.',
          items: [
            { id: 'm4', k: 'mj', x: 16, y: 32, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'm5', k: 'mj', x: 26, y: 32, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'm6', k: 'mj', x: 36, y: 32, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'm7', k: 'mj', x: 58, y: 32, text: '东风', enText: 'E Wnd', suit: 'feng', n: 1 },
            { id: 'm8', k: 'mj', x: 68, y: 32, text: '东风', enText: 'E Wnd', suit: 'feng', n: 1 },
            { id: 'm9', k: 'mj', x: 78, y: 32, text: '东风', enText: 'E Wnd', suit: 'feng', n: 1 },
            { id: 'm15', k: 'mj', x: 88, y: 32, text: '东风', enText: 'E Wnd', suit: 'feng', n: 1 },
            { id: 'pLbl', k: 'label', x: 26, y: 76, text: '碰 · 3张一样', enText: 'Pung · 3 same' },
            { id: 'kLbl', k: 'label', x: 73, y: 76, text: '杠 · 4张补牌', enText: 'Kong · +1 draw', tone: 'warn' }
          ]
        },
        {
          zh: '响应按胡＞杠＞碰＞吃优先，任意一家胡牌这一局就立刻结束。',
          en: 'Priority is Win > Kong > Pung > Chow; one win ends the round.',
          items: [
            { id: 'p0', k: 'man', x: 24, y: 34, text: '你', enText: 'You' },
            { id: 'p1', k: 'man', x: 76, y: 34, text: '对手', enText: 'Opp', out: true },
            { id: 'winLbl', k: 'label', x: 26, y: 76, text: '一家胡即结束', enText: '1 win ends it', tone: 'good' },
            { id: 'priLbl', k: 'label', x: 74, y: 76, text: '胡＞杠＞碰＞吃', enText: 'Win>Kong>Pung', tone: 'warn' }
          ]
        }
      ]
    },

    'mahjong-sichuan': {
      scene: 'cards',
      bg: 'green',
      steps: [
        {
          zh: '四川麻将只有万筒条；开局每人选一门「定缺」，打光才能胡。',
          en: 'Only 3 suits are used; pick one void suit and discard it all to win.',
          items: [
            { id: 'w2', k: 'mj', x: 13, y: 32, text: '二万', enText: '2 Wan', suit: 'wan', n: 2 },
            { id: 'w3', k: 'mj', x: 24, y: 32, text: '三万', enText: '3 Wan', suit: 'wan', n: 3 },
            { id: 'w4', k: 'mj', x: 35, y: 32, text: '四万', enText: '4 Wan', suit: 'wan', n: 4 },
            { id: 't6', k: 'mj', x: 48, y: 32, text: '六条', enText: '6 Tiao', suit: 'tiao', n: 6 },
            { id: 't7', k: 'mj', x: 59, y: 32, text: '七条', enText: '7 Tiao', suit: 'tiao', n: 7 },
            { id: 'd2', k: 'mj', x: 74, y: 32, text: '二筒', enText: '2 Tong', suit: 'tong', n: 2 },
            { id: 'd9', k: 'mj', x: 85, y: 32, text: '九筒', enText: '9 Tong', suit: 'tong', n: 9 },
            { id: 'sLbl', k: 'label', x: 32, y: 76, text: '只有万筒条', enText: '3 suits only' },
            { id: 'vLbl', k: 'label', x: 76, y: 76, text: '缺筒 · 先打光', enText: 'Void Tong', tone: 'warn' }
          ]
        },
        {
          zh: '四川麻将不能吃牌，只能碰和杠；四张一样的杠还额外加分。',
          en: 'No Chowing is allowed: only Pung and Kong, which also score bonus fan.',
          items: [
            { id: 'p1', k: 'mj', x: 14, y: 32, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'p2', k: 'mj', x: 25, y: 32, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'p3', k: 'mj', x: 36, y: 32, text: '五筒', enText: '5 Tong', suit: 'tong', n: 5 },
            { id: 'w2', k: 'mj', x: 62, y: 32, text: '二万', enText: '2 Wan', suit: 'wan', n: 2 },
            { id: 'w3', k: 'mj', x: 73, y: 32, text: '三万', enText: '3 Wan', suit: 'wan', n: 3 },
            { id: 'w4', k: 'mj', x: 84, y: 32, text: '四万', enText: '4 Wan', suit: 'wan', n: 4 },
            { id: 'okLbl', k: 'label', x: 25, y: 76, text: '可碰可杠', enText: 'Pung / Kong', tone: 'good' },
            { id: 'noLbl', k: 'label', x: 73, y: 76, text: '不能吃牌', enText: 'No Chow', tone: 'bad' }
          ]
        },
        {
          voidSuit: 'tong',
          zh: '手里没有缺门花色，再凑齐 4 副面子和 1 对将（或七对）就能胡。',
          en: 'With zero void-suit tiles left, 4 melds plus 1 pair (or 7 pairs) wins.',
          items: [
            { id: 'w2', k: 'mj', x: 10, y: 24, text: '二万', enText: '2 Wan', suit: 'wan', n: 2 },
            { id: 'w3', k: 'mj', x: 20, y: 24, text: '三万', enText: '3 Wan', suit: 'wan', n: 3 },
            { id: 'w4', k: 'mj', x: 30, y: 24, text: '四万', enText: '4 Wan', suit: 'wan', n: 4 },
            { id: 'w6a', k: 'mj', x: 44, y: 24, text: '六万', enText: '6 Wan', suit: 'wan', n: 6 },
            { id: 'w6b', k: 'mj', x: 54, y: 24, text: '六万', enText: '6 Wan', suit: 'wan', n: 6 },
            { id: 'w6c', k: 'mj', x: 64, y: 24, text: '六万', enText: '6 Wan', suit: 'wan', n: 6 },
            { id: 'vLbl', k: 'label', x: 85, y: 24, text: '无缺门', enText: 'No void', tone: 'good' },
            { id: 't3', k: 'mj', x: 12, y: 72, text: '三条', enText: '3 Tiao', suit: 'tiao', n: 3 },
            { id: 't4', k: 'mj', x: 22, y: 72, text: '四条', enText: '4 Tiao', suit: 'tiao', n: 4 },
            { id: 't5', k: 'mj', x: 32, y: 72, text: '五条', enText: '5 Tiao', suit: 'tiao', n: 5 },
            { id: 't7a', k: 'mj', x: 45, y: 72, text: '七条', enText: '7 Tiao', suit: 'tiao', n: 7 },
            { id: 't7b', k: 'mj', x: 55, y: 72, text: '七条', enText: '7 Tiao', suit: 'tiao', n: 7 },
            { id: 't7c', k: 'mj', x: 65, y: 72, text: '七条', enText: '7 Tiao', suit: 'tiao', n: 7 },
            { id: 't9a', k: 'mj', x: 79, y: 72, text: '九条', enText: '9 Tiao', suit: 'tiao', n: 9 },
            { id: 't9b', k: 'mj', x: 89, y: 72, text: '九条', enText: '9 Tiao', suit: 'tiao', n: 9 }
          ]
        },
        {
          zh: '一家胡了不结束，剩下的人继续「血战到底」，打到三家胡或摸完。',
          en: 'One win does not end play: the rest battle on until 3 win or wall ends.',
          items: [
            { id: 'p0', k: 'man', x: 20, y: 36, text: '先胡退出', enText: 'Won · Out', out: true },
            { id: 'p1', k: 'man', x: 50, y: 36, text: '玩家 2', enText: 'P2' },
            { id: 'p2', k: 'man', x: 80, y: 36, text: '玩家 3', enText: 'P3' },
            { id: 'lbl1', k: 'label', x: 25, y: 76, text: '一家胡不结束', enText: 'Play goes on', tone: 'warn' },
            { id: 'lbl2', k: 'label', x: 75, y: 76, text: '打到三家胡为止', enText: 'Until 3 win', tone: 'good' }
          ]
        }
      ]
    },

    flightchess: {
      scene: 'grid',
      board: 'flight',
      bg: 'beige',
      steps: [
        {
          zh: '飞机停在机场，必须掷出 6 点才能起飞到起点（掷 6 还能再掷）。',
          en: 'Planes wait at base; roll a 6 to launch onto start and roll again.',
          items: [
            { id: 'b1', k: 'plane', x: 15, y: 24, color: 'blue' },
            { id: 'd6', k: 'dice', x: 46, y: 24, value: 6 },
            { id: 'r1', k: 'plane', x: 59.8, y: 58, color: 'red' },
            { id: 'lbl', k: 'label', x: 50, y: 84, text: '掷出 6 起飞', enText: 'Roll 6 to fly', tone: 'good' }
          ]
        },
        {
          zh: '起飞后再掷出 4 点，往前走 4 格正好踩到自己的蓝色格。',
          en: 'Then roll a 4 to advance 4 steps onto your own blue square.',
          items: [
            { id: 'b1', k: 'plane', x: 10.9, y: 58, color: 'blue' },
            { id: 'd4', k: 'dice', x: 46, y: 24, value: 4 },
            { id: 'r1', k: 'plane', x: 59.8, y: 58, color: 'red' },
            { id: 'lbl', k: 'label', x: 50, y: 84, text: '起飞后再掷 4', enText: 'Launched · 4' }
          ]
        },
        {
          zh: '踩到和自己同色的格子，会直接往前再跳 4 格。',
          en: 'Landing on a cell of your own colour jumps 4 more cells ahead.',
          items: [
            { id: 'b1', k: 'plane', x: 89.1, y: 58, color: 'blue' },
            { id: 'jline', k: 'line', x: 69.5, y: 58, x1: 50, y1: 58, x2: 89.1, y2: 58, color: '#2563eb' },
            { id: 'r1', k: 'plane', x: 59.8, y: 58, color: 'red' },
            { id: 'lbl', k: 'label', x: 50, y: 84, text: '同色跳 +4 格', enText: 'Same color +4', tone: 'good' }
          ]
        },
        {
          zh: '落到对方飞机那一格，会把对方的飞机撞回机场重飞。',
          en: 'Land on an enemy plane to send it straight back to its base.',
          items: [
            { id: 'b1', k: 'plane', x: 15, y: 24, color: 'blue' },
            { id: 'd3', k: 'dice', x: 46, y: 24, value: 3 },
            { id: 'r1', k: 'plane', x: 89.1, y: 58, color: 'red' },
            { id: 'lbl', k: 'label', x: 50, y: 84, text: '被踩回机场', enText: 'Sent to base', tone: 'bad' }
          ]
        },
        {
          zh: '最后刚好踩进终点才算到家（多出要弹回），4 架全到家赢。',
          en: 'Reach home on an exact roll (overshoots bounce); all 4 home wins.',
          items: [
            { id: 'b1', k: 'plane', x: 76, y: 18, color: 'blue' },
            { id: 'b2', k: 'plane', x: 88, y: 18, color: 'blue' },
            { id: 'b3', k: 'plane', x: 76, y: 32, color: 'blue' },
            { id: 'b4', k: 'plane', x: 88, y: 32, color: 'blue' },
            { id: 'r1', k: 'plane', x: 89.1, y: 58, color: 'red' },
            { id: 'lbl', k: 'label', x: 50, y: 84, text: '4 架全到家胜', enText: 'All 4 home win', tone: 'good' }
          ]
        }
      ]
    },

    sanguo: {
      scene: 'cards',
      steps: [
        {
          zh: '主公公开且多 1 点体力上限，忠臣、反贼、内奸身份暗置。',
          en: 'The Lord is public with +1 max HP; Loyalist, Rebel and Spy stay hidden.',
          items: [
            { id: 'p0', k: 'man', x: 14, y: 36, text: '主公', enText: 'Lord' },
            { id: 'p1', k: 'man', x: 39, y: 36, text: '忠臣', enText: 'Loyalist' },
            { id: 'p2', k: 'man', x: 65, y: 36, text: '反贼', enText: 'Rebel' },
            { id: 'p3', k: 'man', x: 87, y: 36, text: '内奸', enText: 'Spy' },
            { id: 'lbl1', k: 'label', x: 26, y: 76, text: '主公亮身份', enText: 'Lord is open', tone: 'warn' },
            { id: 'lbl2', k: 'label', x: 74, y: 76, text: '其余人暗置', enText: 'Others hidden' }
          ]
        },
        {
          zh: '出「杀」打人，对方出「闪」能躲过，掉血或濒死时出「桃」救。',
          en: 'Play Slash to hit, Dodge to avoid it, and Peach to heal or save.',
          items: [
            { id: 'cSha', k: 'card', x: 20, y: 34, text: '杀', enText: 'Slash', suit: 's' },
            { id: 'cShan', k: 'card', x: 50, y: 34, text: '闪', enText: 'Dodge', suit: 'd' },
            { id: 'cTao', k: 'card', x: 80, y: 34, text: '桃', enText: 'Peach', suit: 'h' },
            { id: 'l1', k: 'label', x: 20, y: 76, text: '出杀攻击', enText: 'Attack', tone: 'bad' },
            { id: 'l2', k: 'label', x: 50, y: 76, text: '出闪躲过', enText: 'Avoid hit' },
            { id: 'l3', k: 'label', x: 80, y: 76, text: '吃桃回血', enText: 'Heal +1', tone: 'good' }
          ]
        },
        {
          zh: '默认只能杀左右相邻的人；装武器加范围，-1 马能拉近距离。',
          en: 'Default range hits neighbors; weapons extend reach and -1 horses help.',
          items: [
            { id: 'pA', k: 'man', x: 18, y: 36, text: '刘备', enText: 'Liu Bei' },
            { id: 'pB', k: 'man', x: 50, y: 36, text: '曹操', enText: 'Cao Cao' },
            { id: 'pC', k: 'man', x: 82, y: 36, text: '吕布', enText: 'Lu Bu' },
            { id: 'l1', k: 'label', x: 28, y: 76, text: '武器加射程', enText: 'Weapon range' },
            { id: 'l2', k: 'label', x: 72, y: 76, text: '-1 马拉近距离', enText: '-1 horse near', tone: 'good' }
          ]
        },
        {
          zh: '主忠消灭反贼和内奸赢；反贼杀主公赢；内奸最后单挑杀主公赢。',
          en: 'Lord and Loyalist clear foes; Rebels kill Lord; Spy wins last duel.',
          items: [
            { id: 'p0', k: 'man', x: 14, y: 36, text: '主公', enText: 'Lord' },
            { id: 'p1', k: 'man', x: 39, y: 36, text: '忠臣', enText: 'Loyalist' },
            { id: 'p2', k: 'man', x: 65, y: 36, text: '反贼', enText: 'Rebel' },
            { id: 'p3', k: 'man', x: 87, y: 36, text: '内奸', enText: 'Spy' },
            { id: 'l1', k: 'label', x: 24, y: 76, text: '主忠清反内', enText: 'Lord side wins', tone: 'good' },
            { id: 'l2', k: 'label', x: 72, y: 76, text: '反杀主 · 内单挑', enText: 'Rebel / Spy', tone: 'warn' }
          ]
        }
      ]
    },

    airhockey: {
      scene: 'grid',
      board: 'airhockey',
      bg: 'beige',
      steps: [
        {
          zh: '两人各守一端球门，用球拍把冰球打进对方球门得分。',
          en: 'Guard your goal and knock the puck into the rival goal to score.',
          items: [
            { id: 'm1', k: 'ball', x: 22, y: 50, d: 26, color: '#ef5350', ring: '#b71c1c', mallet: true },
            { id: 'm2', k: 'ball', x: 78, y: 50, d: 26, color: '#42a5f5', ring: '#1565c0', mallet: true },
            { id: 'puck', k: 'ball', x: 50, y: 50, d: 18, color: '#263238', puck: true },
            { id: 'goalLbl', k: 'label', x: 50, y: 80, text: '打进对方球门', enText: 'Score in goal' }
          ]
        },
        {
          zh: '拖动球拍在自己半场移动，不能越过中线，快速推出击球更猛。',
          en: 'Drag your mallet in your own half only; faster pushes hit harder.',
          items: [
            { id: 'm1', k: 'ball', x: 38, y: 50, d: 26, color: '#ef5350', ring: '#b71c1c', mallet: true },
            { id: 'm2', k: 'ball', x: 78, y: 42, d: 26, color: '#42a5f5', ring: '#1565c0', mallet: true },
            { id: 'puck', k: 'ball', x: 58, y: 30, d: 18, color: '#263238', puck: true },
            { id: 'aim', k: 'line', x: 48, y: 40, x1: 38, y1: 50, x2: 58, y2: 30, color: '#b71c1c', dashed: true },
            { id: 'ctrlLbl', k: 'label', x: 30, y: 80, text: '限己方半场拖动', enText: 'Stay in half' }
          ]
        },
        {
          zh: '冰球碰边库会反弹，可斜射绕过对方球拍；球心过门线即得分。',
          en: 'Bank shots off rails to pass the rival; crossing the line scores.',
          items: [
            { id: 'm1', k: 'ball', x: 40, y: 54, d: 26, color: '#ef5350', ring: '#b71c1c', mallet: true },
            { id: 'm2', k: 'ball', x: 78, y: 66, d: 26, color: '#42a5f5', ring: '#1565c0', mallet: true },
            { id: 'puck', k: 'ball', x: 92, y: 46, d: 18, color: '#263238', puck: true },
            { id: 'b1', k: 'line', x: 54, y: 31, x1: 42, y1: 50, x2: 66, y2: 12, color: '#b71c1c', dashed: true },
            { id: 'b2', k: 'line', x: 79, y: 29, x1: 66, y1: 12, x2: 92, y2: 46, color: '#b71c1c', dashed: true },
            { id: 'bankLbl', k: 'label', x: 30, y: 22, text: '借边库绕开球拍', enText: 'Bank off rail', tone: 'good' }
          ]
        },
        {
          zh: '先拿到目标分数（默认 7 分，可选 5 或 9 分）的一方获胜。',
          en: 'First player to reach the target score (default 7) wins.',
          items: [
            { id: 'm1', k: 'ball', x: 34, y: 50, d: 26, color: '#ef5350', ring: '#b71c1c', mallet: true },
            { id: 'm2', k: 'ball', x: 78, y: 58, d: 26, color: '#42a5f5', ring: '#1565c0', mallet: true },
            { id: 'puck', k: 'ball', x: 96, y: 50, d: 18, color: '#263238', puck: true },
            { id: 'winLbl', k: 'label', x: 50, y: 20, text: '7 : 4 · 先到胜', enText: '7 - 4 · Win!', tone: 'good' }
          ]
        }
      ]
    },

    bubblegulp: {
      scene: 'grid',
      board: 'arena',
      bg: 'beige',
      steps: [
        {
          zh: '操控细胞在场地里吃豆子和小泡变大，并吞掉比自己小的对手。',
          en: 'Steer your cell to eat dots, grow bigger, and engulf smaller rivals.',
          items: [
            { id: 'f1', k: 'ball', x: 46, y: 36, d: 8, color: '#22c55e' },
            { id: 'f2', k: 'ball', x: 56, y: 54, d: 8, color: '#f59e0b' },
            { id: 'f3', k: 'ball', x: 64, y: 30, d: 8, color: '#8b5cf6' },
            { id: 'me1', k: 'ball', x: 28, y: 46, d: 24, color: '#2563eb' },
            { id: 'r1', k: 'ball', x: 76, y: 46, d: 18, color: '#dc2626' },
            { id: 'lbl1', k: 'label', x: 50, y: 82, text: '吃豆变大吞小泡', enText: 'Eat to grow' }
          ]
        },
        {
          zh: '拖动控制方向，细胞越大走得越慢；还能吐出小泡喂给其他细胞。',
          en: 'Drag to steer; larger cells move slower, and you can eject pellets.',
          items: [
            { id: 'f3', k: 'ball', x: 64, y: 30, d: 8, color: '#8b5cf6' },
            { id: 'me1', k: 'ball', x: 50, y: 46, d: 32, color: '#2563eb' },
            { id: 'pel', k: 'ball', x: 70, y: 46, d: 10, color: '#60a5fa' },
            { id: 'r1', k: 'ball', x: 82, y: 30, d: 18, color: '#dc2626' },
            { id: 'lbl1', k: 'label', x: 50, y: 82, text: '拖动转向 · 吐泡', enText: 'Steer or eject' }
          ]
        },
        {
          zh: '体积够大可向移动方向分裂冲刺；半径小于你 85% 的对手可被吞掉。',
          en: 'Split forward when big enough; engulf rivals under 85 percent size.',
          items: [
            { id: 'me1', k: 'ball', x: 34, y: 46, d: 28, color: '#2563eb' },
            { id: 'me2', k: 'ball', x: 64, y: 46, d: 28, color: '#2563eb' },
            { id: 'r1', k: 'ball', x: 69, y: 46, d: 16, color: '#dc2626' },
            { id: 'aim', k: 'line', x: 49, y: 46, x1: 38, y1: 46, x2: 60, y2: 46, color: '#2563eb', dashed: true },
            { id: 'lbl1', k: 'label', x: 50, y: 82, text: '分裂冲刺 · 吞小泡', enText: 'Split and eat', tone: 'good' }
          ]
        },
        {
          zh: '倒计时结束时，场上存活细胞总体积最大的玩家获胜（同分并列）。',
          en: 'When time runs out, the highest total living mass wins (ties share).',
          items: [
            { id: 'me1', k: 'ball', x: 42, y: 44, d: 44, color: '#2563eb' },
            { id: 'r1', k: 'ball', x: 78, y: 34, d: 20, color: '#dc2626', shield: true },
            { id: 'lbl1', k: 'label', x: 50, y: 82, text: '限时总体积最大胜', enText: 'Top mass wins', tone: 'good' }
          ]
        }
      ]
    },

    charades: {
      scene: 'cards',
      steps: [
        {
          zh: '轮流表演：只有小明看到「长颈鹿」，小红看到 3 个字提示。',
          en: 'Bob sees Giraffe secretly while Sue only sees the 7-letter hint.',
          items: [
            { id: 'p0', k: 'man', x: 20, y: 45, text: '小明', enText: 'Bob' },
            { id: 'w1', k: 'prompt', x: 50, y: 34, title: '只有你看得到', enTitle: 'Secret Word', text: '长颈鹿', enText: 'Giraffe', tone: 'blue' },
            { id: 'p1', k: 'man', x: 80, y: 45, text: '小红', enText: 'Sue' },
            { id: 'hintLbl', k: 'label', x: 80, y: 78, text: '3 个字', enText: '7 letters' }
          ]
        },
        {
          zh: '小明伸长脖子走路比划，小红看他比划大声喊「长颈鹿！」',
          en: 'Bob stretches his neck to act it out, and Sue shouts Giraffe!',
          items: [
            { id: 'p0', k: 'man', x: 22, y: 44, text: '小明 · 比划', enText: 'Bob: Acting' },
            { id: 'actLbl', k: 'label', x: 22, y: 78, text: '伸长脖子', enText: 'Long neck', tone: 'warn' },
            { id: 'p1', k: 'man', x: 78, y: 44, text: '小红', enText: 'Sue' },
            { id: 'shoutLbl', k: 'label', x: 78, y: 78, text: '长颈鹿！', enText: 'Giraffe!', tone: 'good' }
          ]
        },
        {
          zh: '谁先喊对就点谁的头像：小明点小红，两人各 +1 分。',
          en: 'Bob taps Sue as the winner, and both players earn +1 point.',
          items: [
            { id: 'p0', k: 'man', x: 24, y: 38, text: '小明 +1', enText: 'Bob +1' },
            { id: 'p1', k: 'man', x: 76, y: 38, text: '小红 +1', enText: 'Sue +1' },
            { id: 'tapLbl', k: 'label', x: 50, y: 76, text: '点小红 · 各+1', enText: 'Tap Sue: +1', tone: 'good' }
          ]
        },
        {
          zh: '限时结束可改判归属或跳过；全部轮完后总分最高者获胜。',
          en: 'Reassign mistakes in review; highest total score wins at the end.',
          items: [
            { id: 'r1', k: 'label', x: 28, y: 26, text: '长颈鹿 · 小红', enText: 'Giraffe: Sue', tone: 'good' },
            { id: 'r2', k: 'label', x: 72, y: 26, text: '企鹅 · 跳过', enText: 'Penguin: Skip', tone: 'warn' },
            { id: 'p0', k: 'man', x: 20, y: 72, text: '小明 3 分', enText: 'Bob · 3' },
            { id: 'winLbl', k: 'label', x: 50, y: 72, text: '总分最高胜', enText: 'Top wins', tone: 'good' },
            { id: 'p1', k: 'man', x: 80, y: 72, text: '小红 2 分', enText: 'Sue · 2' }
          ]
        }
      ]
    },

    drawguess: {
      scene: 'grid',
      board: 'canvas',
      bg: 'beige',
      steps: [
        {
          zh: '画家选词在画板上作画，支持舞台抢答和悄悄话传画两种模式。',
          en: 'Artists draw a chosen word in live Stage mode or Telephone Chain mode.',
          items: [
            { id: 'p0', k: 'man', x: 20, y: 46, text: '画家', enText: 'Artist' },
            { id: 'w1', k: 'label', x: 62, y: 20, text: '题目：猫', enText: 'Word: Cat' },
            { id: 'sk1', k: 'sketch', x: 62, y: 50, shape: 'cat' }
          ]
        },
        {
          zh: '舞台模式全员同时抢答，越早猜中得分越高，画家也加分。',
          en: 'In Stage mode everyone races to guess; faster guesses earn more points.',
          items: [
            { id: 'p0', k: 'man', x: 20, y: 36, text: '画家', enText: 'Artist' },
            { id: 'sk1', k: 'sketch', x: 62, y: 36, shape: 'cat' },
            { id: 'g1', k: 'label', x: 28, y: 78, text: '小明: 猫 +8', enText: 'Bob: Cat +8', tone: 'good' },
            { id: 'g2', k: 'label', x: 74, y: 78, text: '小红: 猫 +5', enText: 'Sue: Cat +5', tone: 'good' }
          ]
        },
        {
          zh: '传画模式按画→猜→画交替传递，最后全员投票是否符合原词。',
          en: 'Chain mode alternates draw and guess, then everyone votes on the match.',
          items: [
            { id: 'w1', k: 'label', x: 18, y: 30, text: '原词：猫', enText: 'Word: Cat' },
            { id: 'sk1', k: 'sketch', x: 48, y: 30, shape: 'cat' },
            { id: 'g1', k: 'label', x: 79, y: 30, text: '猜：老虎', enText: 'Guess: Tiger', tone: 'warn' },
            { id: 'voteLbl', k: 'label', x: 50, y: 76, text: '传画投票是否跑偏', enText: 'Vote on match' }
          ]
        },
        {
          zh: '传画投票过半符合起点得 3 分；全部轮完后总分最高者获胜。',
          en: 'A matching chain awards 3 points; highest total score wins the match.',
          items: [
            { id: 'p0', k: 'man', x: 26, y: 34, text: '小明 14分', enText: 'Bob · 14' },
            { id: 'p1', k: 'man', x: 74, y: 34, text: '小红 9分', enText: 'Sue · 9' },
            { id: 'winLbl', k: 'label', x: 50, y: 76, text: '总分最高者胜', enText: 'Top score wins', tone: 'good' }
          ]
        }
      ]
    },

    minigolf: {
      scene: 'grid',
      board: 'golf',
      bg: 'green',
      steps: [
        {
          zh: '轮流推杆打完 3/6/9 个球洞，总杆数最少的玩家获胜（同杆并列）。',
          en: 'Take turns putting through 3, 6 or 9 holes; fewest total strokes wins.',
          items: [
            { id: 'b1', k: 'ball', x: 18, y: 46, d: 14, color: '#fffdf8' },
            { id: 'b2', k: 'ball', x: 18, y: 56, d: 14, color: '#fbbf24' },
            { id: 'goalLbl', k: 'label', x: 50, y: 20, text: '推杆进洞 · 少杆胜', enText: 'Fewest strokes', tone: 'good' }
          ]
        },
        {
          zh: '向后拖动像弹弓一样瞄准出球方向，拖得越远力度越大，松手击球。',
          en: 'Drag back like a slingshot to aim and set power, then release to putt.',
          items: [
            { id: 'b1', k: 'ball', x: 18, y: 48, d: 14, color: '#fffdf8' },
            { id: 'b2', k: 'ball', x: 18, y: 58, d: 14, color: '#fbbf24' },
            { id: 'aim', k: 'line', x: 34, y: 42, x1: 18, y1: 48, x2: 50, y2: 36, color: '#fffdf8', dashed: true },
            { id: 'dragLbl', k: 'label', x: 32, y: 80, text: '向后拖弹弓瞄准', enText: 'Drag to aim' }
          ]
        },
        {
          zh: '球落水罚 1 杆并放回击球点；速度太快擦过洞口会弹开不进洞。',
          en: 'Water adds 1 penalty stroke and resets the ball; fast shots lip out.',
          items: [
            { id: 'b1', k: 'ball', x: 46, y: 66, d: 14, color: '#fffdf8' },
            { id: 'b2', k: 'ball', x: 56, y: 38, d: 14, color: '#fbbf24' },
            { id: 'hazLbl', k: 'label', x: 50, y: 86, text: '落水 +1 杆放回', enText: 'Water: +1 shot', tone: 'bad' }
          ]
        },
        {
          zh: '慢速滚过洞杯即可进洞；每洞最多 6 杆，未进记 7 杆拿起。',
          en: 'Roll slowly over the cup to sink it; 6 strokes max or score 7.',
          items: [
            { id: 'b1', k: 'ball', x: 82, y: 50, d: 14, color: '#fffdf8' },
            { id: 'b2', k: 'ball', x: 68, y: 44, d: 14, color: '#fbbf24' },
            { id: 'aim', k: 'line', x: 68, y: 48, x1: 54, y1: 46, x2: 82, y2: 50, color: '#fde047', dashed: true },
            { id: 'winLbl', k: 'label', x: 44, y: 80, text: '进洞 · 最多 6 杆', enText: 'Max 6 per hole', tone: 'good' }
          ]
        }
      ]
    },

    pool: {
      scene: 'grid',
      board: 'pool',
      bg: 'green',
      steps: [
        {
          zh: '支持中式八球和斯诺克。八球先清己方花色再打进 8 号球获胜。',
          en: 'Play 8-Ball or Snooker. In 8-Ball, clear your group then pot the 8.',
          items: [
            { id: 'cue', k: 'ball', x: 26, y: 50, d: 16, color: '#fffdf8' },
            { id: 'b3', k: 'ball', x: 62, y: 42, d: 16, color: '#dc2626', text: '3', ballId: 3 },
            { id: 'b11', k: 'ball', x: 68, y: 58, d: 16, color: '#dc2626', stripe: true, text: '11', ballId: 11 },
            { id: 'b8', k: 'ball', x: 76, y: 50, d: 16, color: '#1c1b19', text: '8', ballId: 8 },
            { id: 'modeLbl', k: 'label', x: 50, y: 20, text: '中式八球 / 斯诺克', enText: '8-Ball/Snooker' }
          ]
        },
        {
          zh: '拖动瞄准并调力度，非开球回合先击打并打进同花色球就定花色。',
          en: 'Drag to aim and set power; the first ball you pot cleanly sets your group.',
          items: [
            { id: 'cue', k: 'ball', x: 46, y: 46, d: 16, color: '#fffdf8' },
            { id: 'b3', k: 'ball', x: 93, y: 11, d: 16, color: '#dc2626', text: '3', ballId: 3 },
            { id: 'b11', k: 'ball', x: 68, y: 58, d: 16, color: '#dc2626', stripe: true, text: '11', ballId: 11 },
            { id: 'b8', k: 'ball', x: 76, y: 50, d: 16, color: '#1c1b19', text: '8', ballId: 8 },
            { id: 'aim', k: 'line', x: 69.5, y: 28.5, x1: 46, y1: 46, x2: 93, y2: 11, color: '#fffdf8', dashed: true },
            { id: 'grpLbl', k: 'label', x: 34, y: 78, text: '先碰再进定花色', enText: 'Pot sets group', tone: 'good' }
          ]
        },
        {
          zh: '母球落袋或碰错球判犯规，对手获自由球；斯诺克按红球→彩球交替打。',
          en: 'Scratches or wrong hits grant ball-in-hand; Snooker goes red, colour, red.',
          items: [
            { id: 'cue', k: 'ball', x: 30, y: 50, d: 16, color: '#fffdf8' },
            { id: 'b11', k: 'ball', x: 64, y: 56, d: 16, color: '#dc2626', stripe: true, text: '11', ballId: 11 },
            { id: 'b8', k: 'ball', x: 76, y: 44, d: 16, color: '#1c1b19', text: '8', ballId: 8 },
            { id: 'foulLbl', k: 'label', x: 32, y: 78, text: '犯规送自由球', enText: 'Foul: in hand', tone: 'bad' },
            { id: 'snkLbl', k: 'label', x: 64, y: 20, text: '斯诺克红彩交替', enText: 'Red then color' }
          ]
        },
        {
          zh: '清空己方花色后合法打进 8 号球获胜；误进或犯规进 8 号直接判负。',
          en: 'Legally pot the 8-ball after clearing your group to win the frame.',
          items: [
            { id: 'cue', k: 'ball', x: 54, y: 44, d: 16, color: '#fffdf8' },
            { id: 'b11', k: 'ball', x: 38, y: 60, d: 16, color: '#dc2626', stripe: true, text: '11', ballId: 11 },
            { id: 'b8', k: 'ball', x: 93, y: 11, d: 16, color: '#1c1b19', text: '8', ballId: 8 },
            { id: 'aim', k: 'line', x: 73.5, y: 27.5, x1: 54, y1: 44, x2: 93, y2: 11, color: '#fde047', dashed: true },
            { id: 'winLbl', k: 'label', x: 64, y: 78, text: '清完再进 8 号胜', enText: 'Clean 8 wins', tone: 'good' }
          ]
        }
      ]
    },

    quizrace: {
      scene: 'cards',
      steps: [
        {
          zh: '全员同时看同一道 4 选 1 题目，在倒计时结束前抢答。',
          en: 'Everyone races on the same 4-choice question before the timer ends.',
          items: [
            { id: 'qcard', k: 'prompt', wide: true, x: 50, y: 28, title: '第 1 题', enTitle: 'Question 1', text: '12 × 3 + 4 = ?', enText: '12 x 3 + 4 = ?', tone: 'blue' },
            { id: 'o1', k: 'label', x: 18, y: 66, text: '36', enText: '36' },
            { id: 'o2', k: 'label', x: 39, y: 66, text: '40', enText: '40' },
            { id: 'o3', k: 'label', x: 61, y: 66, text: '44', enText: '44' },
            { id: 'o4', k: 'label', x: 82, y: 66, text: '48', enText: '48' }
          ]
        },
        {
          zh: '选定后锁定不能改，答对基础 500 分，剩余时间越长加分越多。',
          en: 'Answers lock in; correct picks score 500 plus up to 500 speed bonus.',
          items: [
            { id: 'qcard', k: 'prompt', wide: true, x: 50, y: 24, title: '第 1 题', enTitle: 'Question 1', text: '12 × 3 + 4 = ?', enText: '12 x 3 + 4 = ?', tone: 'blue' },
            { id: 'o1', k: 'label', x: 18, y: 54, text: '36', enText: '36' },
            { id: 'o2', k: 'label', x: 39, y: 54, text: '40', enText: '40', tone: 'good' },
            { id: 'o3', k: 'label', x: 61, y: 54, text: '44', enText: '44' },
            { id: 'o4', k: 'label', x: 82, y: 54, text: '48', enText: '48' },
            { id: 'spdLbl', k: 'label', x: 50, y: 82, text: '答对越快分越高', enText: 'Faster = more', tone: 'good' }
          ]
        },
        {
          zh: '连续答对第 3 题起每题 +100 连对分；最后 3 题基础与时间分翻倍。',
          en: 'A 3+ streak adds +100 per question; the final 3 questions score double.',
          items: [
            { id: 'qcard', k: 'prompt', wide: true, x: 50, y: 24, title: '最后 3 题 · 双倍', enTitle: 'Last 3: Double', text: '15 - 6 × 2 = ?', enText: '15 - 6 x 2 = ?', tone: 'warn' },
            { id: 'o2', k: 'label', x: 24, y: 56, text: '3', enText: '3', tone: 'good' },
            { id: 'strkLbl', k: 'label', x: 66, y: 56, text: '3 连对 +100', enText: '3 streak +100', tone: 'good' },
            { id: 'dblLbl', k: 'label', x: 50, y: 82, text: '基础与时间分 ×2', enText: 'Double points', tone: 'warn' }
          ]
        },
        {
          zh: '全部题目答完后，总积分最高的玩家获胜（同分则平局）。',
          en: 'After all questions, the highest total score wins (ties draw).',
          items: [
            { id: 'p0', k: 'man', x: 28, y: 34, text: '你', enText: 'You' },
            { id: 'p1', k: 'man', x: 72, y: 34, text: '对手', enText: 'Opp' },
            { id: 's0', k: 'label', x: 28, y: 76, text: '2450 分 · 胜', enText: '2450 · Win!', tone: 'good' },
            { id: 's1', k: 'label', x: 72, y: 76, text: '1820 分', enText: '1820 pts' }
          ]
        }
      ]
    },

    reflexparty: {
      scene: 'cards',
      steps: [
        {
          zh: '每轮全员同时挑战一个 5～7 秒小游戏（共 16 种），比谁更快更准。',
          en: 'Everyone races on the same 5-7s mini-challenge across 16 modes.',
          items: [
            { id: 'ch1', k: 'prompt', x: 28, y: 34, title: '心算', enTitle: 'Maths', text: '8 × 7 = ?', enText: '8 x 7 = ?', tone: 'blue' },
            { id: 'ch2', k: 'label', x: 72, y: 24, text: '56', enText: '56', tone: 'good' },
            { id: 'ch3', k: 'label', x: 72, y: 48, text: '54', enText: '54' },
            { id: 'goalLbl', k: 'label', x: 50, y: 80, text: '16 种反应小挑战', enText: '16 mini-games' }
          ]
        },
        {
          zh: '按规则快速点击：变绿再点别抢跑，遇到红箭头要按反方向。',
          en: 'Tap fast by the rules: wait for green, and reverse any red arrow.',
          items: [
            { id: 'dot', k: 'ball', x: 26, y: 32, d: 30, color: '#22c55e' },
            { id: 'arr', k: 'prompt', x: 70, y: 32, title: '红箭头', enTitle: 'Red Arrow', text: '← 点右', enText: '<- Tap ->', tone: 'bad' },
            { id: 'goLbl', k: 'label', x: 26, y: 76, text: '变绿立刻点', enText: 'Tap on green', tone: 'good' },
            { id: 'arrLbl', k: 'label', x: 72, y: 76, text: '红箭头点反方向', enText: 'Red = opposite', tone: 'bad' }
          ]
        },
        {
          zh: '答对按用时排名得 10/8/6… 分；答错或抢跑 0 分，后三轮双倍。',
          en: 'Fastest right answers score 10, 8, 6...; wrong is 0, last 3 double.',
          items: [
            { id: 'p1', k: 'man', x: 18, y: 34, text: '第1名', enText: '1st' },
            { id: 'p2', k: 'man', x: 50, y: 34, text: '第2名', enText: '2nd' },
            { id: 'p3', k: 'man', x: 82, y: 34, text: '抢跑', enText: 'Early', out: true },
            { id: 'r1', k: 'label', x: 18, y: 76, text: '+10 分', enText: '+10 pts', tone: 'good' },
            { id: 'r2', k: 'label', x: 50, y: 76, text: '+8 分', enText: '+8 pts' },
            { id: 'r3', k: 'label', x: 82, y: 76, text: '0 分', enText: '0 pts', tone: 'bad' }
          ]
        },
        {
          zh: '全部回合结束后，总积分最高的玩家获胜（同分并列）。',
          en: 'After all rounds, the highest total score wins (ties share).',
          items: [
            { id: 'p1', k: 'man', x: 28, y: 34, text: '你', enText: 'You' },
            { id: 'p2', k: 'man', x: 72, y: 34, text: '对手', enText: 'Opp' },
            { id: 'r1', k: 'label', x: 28, y: 76, text: '64 分 · 胜', enText: '64 pts · Win', tone: 'good' },
            { id: 'r2', k: 'label', x: 72, y: 76, text: '52 分', enText: '52 pts' }
          ]
        }
      ]
    },

    sheeptile: {
      scene: 'grid',
      board: 'sheeptile',
      bg: 'green',
      steps: [
        {
          zh: '点击未被压住的牌放入下方 7 格槽，凑齐 3 张相同图案自动消除。',
          en: 'Tap uncovered tiles into the 7-slot tray; 3 identical tiles clear.',
          items: [
            { id: 't4', k: 'st', x: 30, y: 20, pat: 'corn', covered: true },
            { id: 't1', k: 'st', x: 34, y: 28, pat: 'leaf' },
            { id: 't2', k: 'st', x: 47, y: 28, pat: 'leaf' },
            { id: 't3', k: 'st', x: 40, y: 44, pat: 'grape' },
            { id: 's1', k: 'st', x: 20, y: 80, pat: 'leaf' },
            { id: 's2', k: 'st', x: 30, y: 80, pat: 'carrot' },
            { id: 'lbl', k: 'label', x: 76, y: 32, text: '3 张相同消除', enText: 'Match 3 clears', tone: 'good' }
          ]
        },
        {
          zh: '上层牌移走后，下面露出的牌才能点；点进槽里的牌不能超过 7 格。',
          en: 'Lower tiles unlock once uncovered; keep the 7-slot tray from filling.',
          items: [
            { id: 't4', k: 'st', x: 30, y: 20, pat: 'corn', covered: false },
            { id: 't2', k: 'st', x: 47, y: 28, pat: 'leaf' },
            { id: 't3', k: 'st', x: 40, y: 44, pat: 'grape' },
            { id: 's1', k: 'st', x: 20, y: 80, pat: 'leaf' },
            { id: 's2', k: 'st', x: 30, y: 80, pat: 'carrot' },
            { id: 't1', k: 'st', x: 40, y: 80, pat: 'leaf' },
            { id: 'lbl', k: 'label', x: 76, y: 32, text: '移走上层才可点', enText: 'Uncover to tap', tone: 'warn' }
          ]
        },
        {
          zh: '凑齐 3 张相同图案立即消除并得 3 分，还可用撤销、洗牌、移出道具。',
          en: 'Three matching tiles clear for 3 points; Undo, Shuffle and Pop 3 help.',
          items: [
            { id: 't4', k: 'st', x: 30, y: 20, pat: 'corn', covered: false },
            { id: 't3', k: 'st', x: 40, y: 44, pat: 'grape' },
            { id: 's2', k: 'st', x: 20, y: 80, pat: 'carrot' },
            { id: 'lbl', k: 'label', x: 60, y: 80, text: '3 张相同消除 +3', enText: '3 match clears', tone: 'good' }
          ]
        },
        {
          zh: '槽位占满 7 格即出局；最先通关第 2 关或最后存活、分高者胜。',
          en: 'Filling all 7 slots knocks you out; clear level 2 first to win.',
          items: [
            { id: 'p0', k: 'man', x: 24, y: 24, text: '先过第2关', enText: 'Clear L2' },
            { id: 'p1', k: 'man', x: 76, y: 24, text: '槽满淘汰', enText: '7 = Out', out: true },
            { id: 'winLbl', k: 'label', x: 24, y: 58, text: '通关胜', enText: 'Winner', tone: 'good' },
            { id: 'loseLbl', k: 'label', x: 76, y: 58, text: '满 7 格出局', enText: '7 full = out', tone: 'bad' }
          ]
        }
      ]
    },

    snakebattle: {
      scene: 'grid',
      cols: 11,
      rows: 7,
      xMin: 6,
      xMax: 94,
      yMin: 8,
      yMax: 92,
      steps: [
        {
          zh: '最多 6 人同场操控贪吃蛇，蛇开长 3 格，活到最后的人获胜。',
          en: 'Up to 6 players steer snakes starting at length 3; last alive wins.',
          items: [
            { id: 'b0', k: 'snake', x: 26, y: 38, color: 'blue', head: true, dir: 'right' },
            { id: 'b1', k: 'snake', x: 18, y: 38, color: 'blue' },
            { id: 'b2', k: 'snake', x: 10, y: 38, color: 'blue' },
            { id: 'r0', k: 'snake', x: 74, y: 62, color: 'red', head: true, dir: 'left' },
            { id: 'r1', k: 'snake', x: 82, y: 62, color: 'red' },
            { id: 'r2', k: 'snake', x: 90, y: 62, color: 'red' },
            { id: 'apple', k: 'ball', x: 42, y: 38, d: 14, color: '#dc2626' },
            { id: 'goalLbl', k: 'label', x: 50, y: 14, text: '开长 3 格 · 活到最后', enText: 'Last one wins' }
          ]
        },
        {
          zh: '方向键或滑动控制转向（不能 180 度掉头），吃苹果身体加长 1 格。',
          en: 'Steer with arrows or swipe (no 180-degree reverse); apples add 1 cell.',
          items: [
            { id: 'b0', k: 'snake', x: 42, y: 38, color: 'blue', head: true, dir: 'right' },
            { id: 'b1', k: 'snake', x: 34, y: 38, color: 'blue' },
            { id: 'b2', k: 'snake', x: 26, y: 38, color: 'blue' },
            { id: 'b3', k: 'snake', x: 18, y: 38, color: 'blue' },
            { id: 'r0', k: 'snake', x: 58, y: 62, color: 'red', head: true, dir: 'left' },
            { id: 'r1', k: 'snake', x: 66, y: 62, color: 'red' },
            { id: 'r2', k: 'snake', x: 74, y: 62, color: 'red' },
            { id: 'apple', k: 'ball', x: 50, y: 74, d: 14, color: '#dc2626' },
            { id: 'eatLbl', k: 'label', x: 50, y: 14, text: '吃苹果 +1 格', enText: 'Eat = +1 cell', tone: 'good' }
          ]
        },
        {
          zh: '撞墙、撞自己或别人身体都会死，死蛇身体会留在场上当障碍。',
          en: 'Hitting a wall or any body kills you; corpses remain as obstacles.',
          items: [
            { id: 'b0', k: 'snake', x: 42, y: 74, color: 'blue', head: true, dir: 'down' },
            { id: 'b1', k: 'snake', x: 42, y: 62, color: 'blue' },
            { id: 'b2', k: 'snake', x: 42, y: 50, color: 'blue' },
            { id: 'b3', k: 'snake', x: 42, y: 38, color: 'blue' },
            { id: 'r0', k: 'snake', x: 50, y: 62, color: 'red', head: true, dir: 'left', dead: true },
            { id: 'r1', k: 'snake', x: 58, y: 62, color: 'red', dead: true },
            { id: 'r2', k: 'snake', x: 66, y: 62, color: 'red', dead: true },
            { id: 'apple', k: 'ball', x: 50, y: 74, d: 14, color: '#dc2626' },
            { id: 'deadLbl', k: 'label', x: 74, y: 26, text: '撞蛇身即死留尸体', enText: 'Crash = corpse', tone: 'bad' }
          ]
        },
        {
          zh: '场上只剩最后一条蛇即获胜；若 3 分钟超时，活着的里面最长胜。',
          en: 'Last snake alive wins; if the 3-minute timer ends, longest survivor wins.',
          items: [
            { id: 'b0', k: 'snake', x: 50, y: 74, color: 'blue', head: true, dir: 'right' },
            { id: 'b1', k: 'snake', x: 42, y: 74, color: 'blue' },
            { id: 'b2', k: 'snake', x: 42, y: 62, color: 'blue' },
            { id: 'b3', k: 'snake', x: 42, y: 50, color: 'blue' },
            { id: 'b4', k: 'snake', x: 42, y: 38, color: 'blue' },
            { id: 'r0', k: 'snake', x: 50, y: 62, color: 'red', head: true, dir: 'left', dead: true },
            { id: 'r1', k: 'snake', x: 58, y: 62, color: 'red', dead: true },
            { id: 'r2', k: 'snake', x: 66, y: 62, color: 'red', dead: true },
            { id: 'winLbl', k: 'label', x: 74, y: 26, text: '最后存活蛇胜', enText: 'Survivor wins', tone: 'good' }
          ]
        }
      ]
    },

    suikabattle: {
      scene: 'grid',
      board: 'suika',
      bg: 'beige',
      steps: [
        {
          zh: '往盒子里投水果，两个相同水果碰在一起会合成更大的一种。',
          en: 'Drop fruit into the box; two matching fruits merge into the next tier.',
          items: [
            { id: 'c2', k: 'ball', x: 32, y: 82, d: 16, color: '#E74C3C', fruitType: 0 },
            { id: 'c1', k: 'ball', x: 32, y: 15, d: 16, color: '#E74C3C', fruitType: 0 },
            { id: 'aim', k: 'line', x: 32, y: 48, x1: 32, y1: 15, x2: 32, y2: 82, color: '#d97706', dashed: true },
            { id: 'dropLbl', k: 'label', x: 77, y: 50, text: '点按投下水果', enText: 'Tap to drop' }
          ]
        },
        {
          zh: '两个樱桃合成草莓得 3 分；水果共 11 级，依次变大。',
          en: 'Two cherries merge into a strawberry for 3 points across 11 tiers.',
          items: [
            { id: 's1', k: 'ball', x: 32, y: 80, d: 21, color: '#FF4E6A', fruitType: 1 },
            { id: 'g1', k: 'ball', x: 24, y: 15, d: 16, color: '#E74C3C', fruitType: 0 },
            { id: 'mLbl', k: 'label', x: 77, y: 50, text: '两同合大 +3 分', enText: 'Merge up (+3)', tone: 'good' }
          ]
        },
        {
          zh: '最大的两个西瓜碰在一起会同时消失，直接获得 66 分。',
          en: 'Two watermelons (the top tier) vanish together for 66 points.',
          items: [
            { id: 'w1', k: 'ball', x: 24, y: 74, d: 40, color: '#2ECC71', fruitType: 10 },
            { id: 'w2', k: 'ball', x: 40, y: 74, d: 40, color: '#2ECC71', fruitType: 10 },
            { id: 'wmLbl', k: 'label', x: 77, y: 38, text: '双西瓜消 +66', enText: '2 Melons +66', tone: 'good' },
            { id: 'tierLbl', k: 'label', x: 77, y: 66, text: '共 11 级水果', enText: '11 fruit tiers' }
          ]
        },
        {
          zh: '水果静止高过红线约 2 秒就出局，多人时最后没爆满的人赢。',
          en: 'Settling above the red line for 2s knocks you out; last survivor wins.',
          items: [
            { id: 'f1', k: 'ball', x: 33, y: 81.5, d: 37, color: '#8B6914', fruitType: 9 },
            { id: 'f2', k: 'ball', x: 31, y: 60.5, d: 34, color: '#F1C40F', fruitType: 8 },
            { id: 'f3', k: 'ball', x: 34, y: 41, d: 31, color: '#FFA07A', fruitType: 7 },
            { id: 's1', k: 'ball', x: 32, y: 25.5, d: 21, color: '#FF4E6A', fruitType: 1 },
            { id: 'lineLbl', k: 'label', x: 77, y: 36, text: '超红线 2 秒出局', enText: 'Overflow = out', tone: 'bad' },
            { id: 'winLbl', k: 'label', x: 77, y: 66, text: '最后未满者胜', enText: 'Last safe wins', tone: 'good' }
          ]
        }
      ]
    },

    truthdare: {
      scene: 'cards',
      steps: [
        {
          zh: '聚会抽题小工具，先线下猜拳或比小游戏定输赢，输的人来抽卡。',
          en: 'A party prompt tool: decide the loser offline, then draw a card here.',
          items: [
            { id: 'p0', k: 'man', x: 24, y: 34, text: '玩家 1', enText: 'Player 1' },
            { id: 'p1', k: 'man', x: 76, y: 34, text: '输家抽卡', enText: 'Loser draws' },
            { id: 'goalLbl', k: 'label', x: 50, y: 76, text: '聚会抽题 · 无胜负', enText: 'Party prompt' }
          ]
        },
        {
          zh: '随时可点「真心话」「大冒险」或「随机」抽卡，没有回合限制。',
          en: 'Anyone can tap Truth, Dare or Random anytime with no turn order.',
          items: [
            { id: 'btnT', k: 'label', x: 20, y: 24, text: '真心话', enText: 'Truth' },
            { id: 'btnD', k: 'label', x: 50, y: 24, text: '大冒险', enText: 'Dare', tone: 'warn' },
            { id: 'btnR', k: 'label', x: 80, y: 24, text: '随机', enText: 'Random', tone: 'good' },
            { id: 'card1', k: 'prompt', wide: true, x: 50, y: 66, title: '真心话', enTitle: 'Truth', text: '最想重来今天哪一刻？', enText: 'Redo one moment today?', tone: 'blue' }
          ]
        },
        {
          zh: '抽出的题目全员同屏显示，保留最近 12 条，房间可自定义题库。',
          en: 'Prompts sync to every screen (12 kept); hosts can add custom decks.',
          items: [
            { id: 'card1', k: 'prompt', wide: true, x: 50, y: 32, title: '真心话', enTitle: 'Truth', text: '最想重来今天哪一刻？', enText: 'Redo one moment today?', tone: 'blue' },
            { id: 'syncLbl', k: 'label', x: 26, y: 76, text: '全员同屏显示', enText: 'Synced to all' },
            { id: 'custLbl', k: 'label', x: 74, y: 76, text: '支持自定义题库', enText: 'Custom decks', tone: 'good' }
          ]
        },
        {
          zh: '按大家约定的规则完成题目即可，没有积分、胜负或结束条件。',
          en: 'Complete the card by your group rules; there is no score or winner.',
          items: [
            { id: 'p0', k: 'man', x: 26, y: 34, text: '玩家 1', enText: 'Player 1' },
            { id: 'p1', k: 'man', x: 74, y: 34, text: '玩家 2', enText: 'Player 2' },
            { id: 'doneLbl', k: 'label', x: 50, y: 76, text: '按约定完成或换题', enText: 'Play or redraw', tone: 'good' }
          ]
        }
      ]
    },

    turtlesoup: {
      scene: 'cards',
      steps: [
        {
          zh: '轮流当主持人选一题公开「汤面」，只有主持人能看到「汤底」。',
          en: 'Take turns hosting: share the surface story while keeping the truth hidden.',
          items: [
            { id: 'bowl', k: 'soup', x: 20, y: 34 },
            { id: 'p0', k: 'man', x: 50, y: 34, text: '主持人', enText: 'Host' },
            { id: 'p1', k: 'man', x: 80, y: 34, text: '猜题者', enText: 'Players' },
            { id: 'pickLbl', k: 'label', x: 50, y: 76, text: '只主持人看汤底', enText: 'Host knows all' }
          ]
        },
        {
          zh: '其他人提问，主持人只能答「是 / 不是 / 无关 / 接近了」。',
          en: 'Players ask questions; the host only answers Yes, No, Irrelevant or Close.',
          items: [
            { id: 'qCard', k: 'prompt', wide: true, x: 50, y: 28, title: '汤面：鱼缸空了，鱼却平安', enTitle: 'Empty bowl, safe fish', text: '问：鱼被移到大缸了吗？', enText: 'Q: Moved to a big tank?', tone: 'blue' },
            { id: 'a1', k: 'label', x: 12, y: 74, text: '是', enText: 'Yes', tone: 'good' },
            { id: 'a2', k: 'label', x: 30, y: 74, text: '不是', enText: 'No', tone: 'bad' },
            { id: 'a3', k: 'label', x: 57, y: 74, text: '无关', enText: 'Irrelevant' },
            { id: 'a4', k: 'label', x: 86, y: 74, text: '接近了', enText: 'Close', tone: 'warn' }
          ]
        },
        {
          zh: '每猜中汤底的一个关键点得 1 分（主持人不计分），可放 2 条提示。',
          en: 'Guessing a key clue earns 1 point (host scores 0); up to 2 hints exist.',
          items: [
            { id: 'qCard', k: 'prompt', wide: true, x: 50, y: 28, title: '关键点（共 3–4 个）', enTitle: 'Key Clues (3 to 4)', text: '1. 鱼已被安全移到大缸', enText: '1. Moved to big tank', tone: 'good' },
            { id: 'kLbl', k: 'label', x: 28, y: 74, text: '说中关键点 +1', enText: 'Clue found: +1', tone: 'good' },
            { id: 'hLbl', k: 'label', x: 75, y: 74, text: '最多放 2 条提示', enText: 'Up to 2 hints', tone: 'warn' }
          ]
        },
        {
          zh: '所有人当过主持人后，总分最高的玩家获胜（同分可并列）。',
          en: 'Once everyone has hosted equally, the highest total score wins.',
          items: [
            { id: 'bowl', k: 'soup', x: 20, y: 34 },
            { id: 'p0', k: 'man', x: 50, y: 34, text: '主持 0分', enText: 'Host · 0' },
            { id: 'p1', k: 'man', x: 80, y: 34, text: '侦探 3分', enText: 'Player · 3' },
            { id: 'winLbl', k: 'label', x: 50, y: 76, text: '全员主持后高分胜', enText: 'Top score wins', tone: 'good' }
          ]
        }
      ]
    }
  };
})();
