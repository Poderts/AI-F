// 游戏配置数据（普通脚本，全局变量）
var TILE = 48;          // 每格像素
var MAP_W = 15;         // 房间宽(格)
var MAP_H = 11;         // 房间高(格)
var MAX_LAYER = 3;      // 总层数

// 蓝量与连击规则：取消自然回蓝，回蓝只来自普攻/击杀/蓝瓶/升级
var COMBO_MAX = 5;                              // 连击点上限
var ATK_MP = 2;                                 // 普攻命中回蓝
var KILL_MP = { bug: 3, err: 5, boss: 8 };      // 击杀回蓝：小怪/精英/BOSS

// 地块类型：墙、地板、出口门、陷阱
var T_WALL = 0, T_FLOOR = 1, T_DOOR = 2, T_TRAP = 3;

// 每层名称
var LAYER_NAMES = ['第一层 · 语法荒野', '第二层 · 逻辑迷宫', '第三层 · 内核深渊'];

// 房间类型名称
var ROOM_NAMES = { fight: '战斗房', trap: '陷阱房', treasure: '宝藏房', boss: 'BOSS房' };
var ROOM_ICON = { fight: '战', trap: '陷', treasure: '宝', boss: '王' };

// 敌人模板：hp 生命，atk 攻击，exp 经验
var ENEMY_TYPES = {
  bug:  { name: 'Bug虫',     hp: 12, atk: 3,  exp: 8 },
  err:  { name: '报错怪',    hp: 28, atk: 6,  exp: 20 },
  boss: { name: '系统崩溃怪', hp: 70, atk: 8,  exp: 100 }
};

// 道具：只保留血瓶、蓝瓶
var ITEM_TYPES = {
  hp: { name: '血瓶', desc: '恢复30点生命（Q）' },
  mp: { name: '蓝瓶', desc: '恢复20点蓝量（E）' }
};

// 技能：cost 耗蓝，cb 连击点消耗（伤害类 2、治疗 3、辅助类 0），cd 冷却回合；每个职业 4 个专属技能 + 通用治疗，每个最高 3 级
var SKILLS = {
  // 战士
  smash:    { name: '重击',   cost: 8,  cd: 2, cb: 2, cls: 'warrior',  desc: '对相邻单个敌人造成 220% 伤害' },
  nova:     { name: '旋风斩', cost: 12, cd: 3, cb: 2, cls: 'warrior',  desc: '攻击周围8格所有敌人，120% 伤害' },
  shield:   { name: '护盾',   cost: 8,  cd: 5, cb: 0, cls: 'warrior',  desc: '获得12点护盾，吸收伤害' },
  charge:   { name: '冲锋',   cost: 10, cd: 4, cb: 2, cls: 'warrior',  desc: '冲向面朝方向3格内的敌人，180% 伤害' },
  // 刺客
  backstab: { name: '背刺',   cost: 10, cd: 3, cb: 2, cls: 'assassin', desc: '对相邻单个敌人造成 260% 伤害' },
  shadow:   { name: '暗影步', cost: 6,  cd: 3, cb: 0, cls: 'assassin', desc: '向面朝方向瞬移最多3格，不会穿墙或越过障碍' },
  venom:    { name: '淬毒',   cost: 8,  cd: 4, cb: 0, cls: 'assassin', desc: '3回合内攻击附加 60% 毒伤' },
  dodge:    { name: '闪避本能', cost: 12, cd: 6, cb: 0, cls: 'assassin', desc: '持续2回合，期间闪避所有近战攻击' },
  // 弓箭手
  aim:      { name: '精准射击', cost: 8,  cd: 2, cb: 2, cls: 'archer', desc: '对射程内最近的敌人造成 240% 伤害' },
  multi:    { name: '多重射击', cost: 12, cd: 3, cb: 2, cls: 'archer', desc: '射击面朝直线上最多3个敌人，各 140% 伤害' },
  pierce:   { name: '穿云箭', cost: 14, cd: 4, cb: 2, cls: 'archer', desc: '穿透面朝直线上所有敌人，各 120% 伤害' },
  roll:     { name: '后跃',   cost: 5,  cd: 3, cb: 0, cls: 'archer', desc: '向面朝反方向弹开最多2格，不会穿墙或越过障碍' },
  // 通用
  heal:     { name: '治疗',   cost: 10, cd: 5, cb: 3, cls: 'all',    desc: '恢复 8 点 + 20% 生命上限的生命，消耗 3 点连击' }
};

// 各职业的技能组（第 1 个为初始技能，最后一个治疗为各职业通用）
var CLASS_SKILLS = {
  warrior:  ['smash', 'nova', 'shield', 'charge', 'heal'],
  assassin: ['backstab', 'shadow', 'venom', 'dodge', 'heal'],
  archer:   ['aim', 'multi', 'pierce', 'roll', 'heal']
};

// 升级奖励中的 roguelike 增益（最多 3 级）
var BUFFS = {
  leech:  { name: '吸血', max: 3, desc: '每次攻击回复 3 点生命 / 级' },
  thorns: { name: '荆棘', max: 3, desc: '被近战击中反弹 3 点伤害 / 级' },
  critb:  { name: '会心', max: 3, desc: '暴击率 +8% / 级' },
  expb:   { name: '洞察', max: 3, desc: '击败敌人获得经验 +20% / 级' }
};

// 天赋：用天赋点提升的被动加成，max 为最高等级（回蓝天赋已随自然回蓝一起移除）
var TALENTS = {
  atk:   { name: '锋利', max: 5, desc: '攻击 +2 / 级' },
  hp:    { name: '坚韧', max: 5, desc: '生命上限 +12 / 级' },
  crit:  { name: '暴击', max: 4, desc: '暴击率 +10% / 级，暴击双倍伤害' },
  cdr:   { name: '敏捷', max: 2, desc: '所有技能冷却 -1 回合 / 级' }
};

// 玩家初始属性
var PLAYER_INIT = { hp: 50, maxHp: 50, mp: 30, maxMp: 30, atk: 8, exp: 0, level: 1, need: 20 };

// 职业：range 为攻击键的直线射程（上下左右），crit 为额外暴击率，start 为初始技能，pal 为像素造型配色
var CLASSES = {
  warrior: {
    name: '战士', hp: 60, mp: 30, atk: 8, range: 2, crit: 0, start: 'smash',
    tip: '攻守均衡，可隔一格挥击',
    pal: { '1': '#1b1b2f', '2': '#b0b7c6', '3': '#ffd9b3', '4': '#c9184a', '5': '#dfe9f0', '6': '#4a3018' }
  },
  assassin: {
    name: '刺客', hp: 44, mp: 34, atk: 10, range: 1, crit: 0.15, start: 'backstab',
    tip: '高攻高暴击，暗影位移保命',
    pal: { '1': '#1b1b2f', '2': '#2a2438', '3': '#ffd9b3', '4': '#3a3d60', '5': '#9d4edd', '6': '#1b1b2f' }
  },
  archer: {
    name: '弓箭手', hp: 44, mp: 30, atk: 8, range: 4, crit: 0, start: 'aim',
    tip: '远程射击，最远 4 格放箭',
    pal: { '1': '#1b1b2f', '2': '#6b4423', '3': '#ffd9b3', '4': '#3a7d44', '5': '#c9a24a', '6': '#4a3018' }
  }
};

// 像素造型：12x12，字符对应调色板，'.' 为透明
var SPR_PLAYER = [
  '....1111....',
  '...122221...',
  '..12222221..',
  '..13333331..',
  '..13133131..',
  '.5.133331...',
  '.5.1444441..',
  '.5114444411.',
  '.5.1444441..',
  '...1444441..',
  '...16611661.',
  '...11....11.'
];
var PAL_PLAYER = { '1': '#1b1b2f', '2': '#4cc9f0', '3': '#ffd9b3', '4': '#2a9d8f', '5': '#e0e0e0', '6': '#6b4423' };

var SPR_BUG = [
  '............',
  '..1......1..',
  '...1....1...',
  '....1111....',
  '...122221...',
  '..12422421..',
  '..12222221..',
  '.1122222211.',
  '1.12322321.1',
  '1..122221..1',
  '....1111....',
  '..1..11..1..'
];
var PAL_BUG = { '1': '#14301f', '2': '#80ed99', '3': '#c7f9cc', '4': '#ef476f' };

var SPR_ERR = [
  '..11111111..',
  '.1222222221.',
  '.1255555521.',
  '.1222222221.',
  '.1224222421.',
  '.1222222221.',
  '.1224444221.',
  '.1242222421.',
  '.1222222221.',
  '.1233333321.',
  '..11111111..',
  '..11......11'
];
var PAL_ERR = { '1': '#4a2c00', '2': '#ff9f1c', '3': '#ffd166', '4': '#1b1b2f', '5': '#e63946' };

var SPR_BOSS = [
  '.5..5..5..5.',
  '.5555555555.',
  '..11111111..',
  '.1222222221.',
  '.1344223441.',
  '.1344223441.',
  '.1222662221.',
  '.1222222221.',
  '..13434343..',
  '..16666661..',
  '6..111111..6',
  '66........66'
];
var PAL_BOSS = { '1': '#2b0a0a', '2': '#e63946', '3': '#f1faee', '4': '#000000', '5': '#ffd166', '6': '#9d0208' };
