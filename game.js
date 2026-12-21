// 代码地下城主逻辑：场景流程 标题 → 层介绍 → 逐房间推进 → 层结算 → 通关/失败
function $(id) { return document.getElementById(id); }
var cv = $('cv');
var ctx = cv.getContext('2d');

var G = null;          // 当前游戏状态（会存档）
var playing = false;   // 是否可操作
var busy = false;      // 转场中禁止操作
var modal = '';        // 当前弹窗：pick 升级选择 / talent 天赋
var fx = [];           // 浮动文字（不存档）
var banner = null;     // 房间提示条
var shakeT = 0;        // 屏幕震动时间
var cardCb = null;     // 过场卡片按钮回调
var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function rnd(n) { return Math.floor(Math.random() * n); }

// 写战斗日志
function log(msg, cls) {
  var p = document.createElement('p');
  p.className = cls || '';
  p.textContent = msg;
  var box = $('log');
  box.appendChild(p);
  if (box.children.length > 120) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
  G.logs.push([msg, cls || '']);
  if (G.logs.length > 40) G.logs.shift();
}

// ---------- 场景切换 ----------
// 黑屏淡出 → 执行 fn → 淡入
function changeScene(fn) {
  busy = true;
  $('fade').style.opacity = 1;
  setTimeout(function () {
    fn();
    $('fade').style.opacity = 0;
    setTimeout(function () { busy = false; }, 350);
  }, 350);
}

// 显示过场卡片
function showCard(title, msg, btn, cb, color) {
  $('overTitle').textContent = title;
  $('overTitle').style.color = color || '#06d6a0';
  $('overMsg').textContent = msg;
  $('btnAgain').textContent = btn;
  cardCb = cb;
  $('over').classList.remove('hidden');
}
function hideCard() { $('over').classList.add('hidden'); }

// 层介绍卡片
function layerCard(head) {
  playing = false;
  showCard(LAYER_NAMES[G.layer - 1], (head ? head + '\n' : '') + '本层共 ' + G.rooms.length + ' 个房间，清空怪物后门才会开启\n最后一间是 BOSS 房', '踏入地牢', function () {
    changeScene(function () { hideCard(); startPlay(); enterRoom(0); });
  });
}

// ---------- 房间生成 ----------
// 一层的房间顺序
function makeRooms() {
  return ['fight', rnd(2) ? 'trap' : 'fight', 'treasure', 'boss'];
}

function center(x, y) { return { x: x, y: y }; }

// 格子是否被占用
function occupied(x, y) {
  if (G.player.x === x && G.player.y === y) return true;
  if (enemyAt(x, y) || chestAt(x, y) || itemAt(x, y)) return true;
  return G.map[y][x] !== T_FLOOR;
}

// 房间内找空位（靠近入口的下面两行保持空）
function freeCell() {
  for (var n = 0; n < 200; n++) {
    var x = 1 + rnd(13), y = 1 + rnd(7);
    if (x === 7 && y <= 1) continue;
    if (!occupied(x, y)) return { x: x, y: y };
  }
  return null;
}

function randItem() {
  var keys = ['hp', 'hp', 'mp'];
  return keys[rnd(keys.length)];
}

// 创建敌人（按层数加强）
function makeEnemy(type, x, y) {
  var t = ENEMY_TYPES[type];
  var hp = Math.floor(t.hp * (1 + 0.4 * (G.layer - 1)));
  var e = { type: type, x: x, y: y, hp: hp, maxHp: hp, atk: t.atk + 2 * (G.layer - 1), flash: 0 };
  setPos(e);
  return e;
}

function setPos(o) { o.px = o.x * TILE; o.py = o.y * TILE; }

function addEnemy(type, x, y) {
  if (x === undefined) { var c = freeCell(); if (!c) return; x = c.x; y = c.y; }
  G.enemies.push(makeEnemy(type, x, y));
}
function addChest() { var c = freeCell(); if (c) G.chests.push({ x: c.x, y: c.y }); }
function addItem(type) { var c = freeCell(); if (c) G.floorItems.push({ x: c.x, y: c.y, type: type || randItem() }); }

// 生成当前房间
function genRoom(type) {
  var map = [], x, y, i;
  for (y = 0; y < MAP_H; y++) {
    map.push([]);
    for (x = 0; x < MAP_W; x++) map[y].push(x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1 ? T_WALL : T_FLOOR);
  }
  map[0][7] = T_DOOR;
  // 随机石柱（不贴墙、不相邻，避免堵路）
  for (i = 0; i < 40; i++) {
    x = 2 + rnd(11); y = 2 + rnd(6);
    if (x === 7) continue;
    var ok = true;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) if (map[y + dy][x + dx] === T_WALL) ok = false;
    if (ok && G.pillars < 4) { map[y][x] = T_WALL; G.pillars++; }
  }
  G.map = map;
  G.roomType = type;
  G.enemies = []; G.chests = []; G.floorItems = [];
  G.player.x = 7; G.player.y = 9; setPos(G.player);
  var L = G.layer;
  if (type === 'fight') {
    for (i = 0; i < 1 + L; i++) addEnemy('bug');
    for (i = 0; i < L - 1 + rnd(2); i++) addEnemy('err');
    if (rnd(3) === 0) addChest();
  } else if (type === 'trap') {
    for (i = 0; i < 1 + rnd(2); i++) addEnemy('bug');
    addChest();
    for (i = 0; i < 6 + L * 2; i++) { var c = freeCell(); if (c) G.map[c.y][c.x] = T_TRAP; }
  } else if (type === 'treasure') {
    addChest(); addChest();
  } else {
    addEnemy('boss', 7, 3);
    for (i = 0; i < Math.min(L, 3); i++) addEnemy('bug');
  }
  G.cleared = G.enemies.length === 0;
}

// 进入第 i 个房间
function enterRoom(i) {
  G.roomIdx = i;
  G.pendingEnter = false;
  G.pillars = 0;
  fx = [];
  genRoom(G.rooms[i]);
  var type = G.rooms[i];
  banner = { txt: type === 'boss' ? '⚠ BOSS 房间 ⚠' : (i + 1) + ' / ' + G.rooms.length + '  ' + ROOM_NAMES[type], t0: performance.now(), boss: type === 'boss' };
  log(type === 'boss' ? '空气变得凝重，系统崩溃怪就在前方！' : '进入' + ROOM_NAMES[type] + '（' + (i + 1) + '/' + G.rooms.length + '）', type === 'boss' ? 'log-hurt' : 'log-sys');
  saveNow();
  refreshUI();
}

// ---------- 查询 ----------
function enemyAt(x, y) {
  for (var i = 0; i < G.enemies.length; i++) if (G.enemies[i].x === x && G.enemies[i].y === y) return G.enemies[i];
  return null;
}
function chestAt(x, y) {
  for (var i = 0; i < G.chests.length; i++) if (G.chests[i].x === x && G.chests[i].y === y) return G.chests[i];
  return null;
}
function itemAt(x, y) {
  for (var i = 0; i < G.floorItems.length; i++) if (G.floorItems[i].x === x && G.floorItems[i].y === y) return G.floorItems[i];
  return null;
}

// ---------- 游戏流程 ----------
// 新游戏：先选职业
function newGame() {
  modal = 'cls';
  var box = $('clsCards');
  box.innerHTML = '';
  Object.keys(CLASSES).forEach(function (k, i) {
    var c = CLASSES[k], d = document.createElement('div');
    d.className = 'card';
    d.innerHTML = '<em>' + (i + 1) + '</em><canvas width="48" height="48"></canvas><b>' + c.name + '</b><span>生命 ' + c.hp + ' · 蓝量 ' + c.mp + ' · 攻击 ' + c.atk + (c.crit ? ' · 暴击+' + c.crit * 100 + '%' : '') + '<br>攻击距离 ' + c.range + ' 格（上下左右）<br>初始技能：' + SKILLS[c.start].name + '<br>' + c.tip + '</span>';
    drawSprite(d.querySelector('canvas').getContext('2d'), SPR_PLAYER, c.pal, 0, 0, 4, false);
    d.onclick = function () { pickClass(k); };
    box.appendChild(d);
  });
  $('cls').classList.remove('hidden');
}

// 选定职业，初始化游戏
function pickClass(k) {
  $('cls').classList.add('hidden');
  modal = '';
  var c = CLASSES[k];
  clearSave();
  G = { layer: 1, cls: k, player: JSON.parse(JSON.stringify(PLAYER_INIT)), pot: { hp: 1, mp: 1 }, skills: {}, slots: [], cd: {}, tal: {}, buffs: {}, venom: 0, dodge: 0, combo: 0, tp: 0, picks: 0, shield: 0, logs: [], kills: 0, turn: 0, pillars: 0, pFlash: 0 };
  G.skills[c.start] = 1;
  G.slots.push(c.start);
  G.player.cls = k;
  G.player.face = [1, 0];
  G.player.maxHp = c.hp; G.player.hp = c.hp;
  G.player.maxMp = c.mp; G.player.mp = c.mp;
  G.player.atk = c.atk;
  G.player.x = 7; G.player.y = 9;
  G.rooms = makeRooms();
  $('log').innerHTML = '';
  log('你选择了职业：' + c.name + '（攻击距离 ' + c.range + ' 格）', 'log-good');
  $('menu').classList.add('hidden');
  layerCard('');
}

function continueGame() {
  // 优先读云端存档；后端不可用或云端无档时由 api.js 自动回退本地，均不会抛错
  CD_API.cloudLoad().then(function (s) {
    if (!s) return;
    applyLoadedSave(s);
  });
}

// 把读到的存档装进游戏（云端/本地来源统一在此处理）
function applyLoadedSave(s) {
  G = s;
  G.pFlash = 0;
  if (G.combo === undefined) G.combo = 0;
  if (!G.logs) G.logs = [];
  G.enemies && G.enemies.forEach(function (e) { e.flash = 0; setPos(e); });
  setPos(G.player);
  $('log').innerHTML = '';
  G.logs.forEach(function (l) {
    var p = document.createElement('p');
    p.className = l[1]; p.textContent = l[0];
    $('log').appendChild(p);
  });
  $('log').scrollTop = $('log').scrollHeight;
  $('menu').classList.add('hidden');
  if (G.pendingEnter) { $('game').classList.remove('hidden'); layerCard('读取存档，继续冒险'); return; }
  startPlay();
  log('读取存档，继续冒险。', 'log-sys');
  if (G.picks > 0) openPick();
}

function startPlay() {
  playing = true;
  $('menu').classList.add('hidden');
  $('game').classList.remove('hidden');
  refreshUI();
}

function saveNow() {
  saveGame(G);
  try { CD_API.cloudSave(G); } catch (e) {} // 云端备份，后端不可用时静默跳过
}

// 回到标题
function toMenu() {
  playing = false;
  hideCard();
  $('game').classList.add('hidden');
  initMenu();
  $('menu').classList.remove('hidden');
}

// 结束游戏（win 为 true 表示通关）
function gameOver(win) {
  playing = false;
  clearSave();
  // 提交排行榜记录（api.js 内部已兜错，后端不可用时自动回退本地榜单）
  var nick = ($('playerName') && $('playerName').value.trim()) || '玩家';
  try { localStorage.setItem('code_dungeon_player', nick); } catch (e) {}
  CD_API.submitRanking({
    name: nick,
    cls: CLASSES[G.cls].name,
    win: win,
    floor: G.layer,
    level: G.player.level,
    kills: G.kills,
    turn: G.turn
  });
  setTimeout(function () {
    var msg = '击败敌人 ' + G.kills + ' 个 · 等级 Lv.' + G.player.level;
    if (win) showCard('🎉 通关成功！', '系统崩溃怪已被修复，代码世界恢复和平！\n' + msg, '回到首页', function () { changeScene(toMenu); });
    else showCard('💀 你被BUG击败了', '倒在第 ' + G.layer + ' 层 · 第 ' + (G.roomIdx + 1) + ' 个房间\n' + msg, '回到首页', function () { changeScene(toMenu); }, '#ff6b8a');
  }, 900);
}

// ---------- 玩家行为 ----------
function tryMove(dx, dy) {
  if (!playing || busy || modal) return;
  var p = G.player;
  if (dx < 0) p.flip = true;
  if (dx > 0) p.flip = false;
  p.face = [dx, dy];
  var nx = p.x + dx, ny = p.y + dy;
  if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) return;
  var t = G.map[ny][nx];
  if (t === T_WALL) return;
  if (t === T_DOOR) {
    if (!G.cleared) { log('门被封印了，先清除房间里的怪物！', 'log-sys'); return; }
    p.x = nx; p.y = ny;
    leaveRoom();
    return;
  }
  var e = enemyAt(nx, ny);
  if (e) { attack(e); return; }
  var ch = chestAt(nx, ny);
  if (ch) { openChest(ch); return; }
  p.x = nx; p.y = ny;

  if (t === T_TRAP) {
    var d = 5 + G.layer * 2;
    hurtPlayer(d);
    log('踩到陷阱，受到 ' + d + ' 点伤害！', 'log-hurt');
  }
  var it = itemAt(nx, ny);
  if (it) pickUp(it);
  endTurn();
}

// 玩家受伤：数字、闪烁、震屏；byEnemy 为 true 时被敌人命中，连击清零
function hurtPlayer(d, byEnemy) {
  var p = G.player;
  if (byEnemy && G.combo > 0) {
    G.combo = 0;
    floatText(p.px + TILE / 2, p.py - 20, '连击中断', '#8d99ae', 12);
    log('被击中，连击中断', 'log-sys');
  }
  if (G.shield > 0) {
    var ab = Math.min(G.shield, d);
    G.shield -= ab; d -= ab;
    floatText(p.px + TILE / 2, p.py + 10, '格挡' + ab, '#9ad1ff', 16);
    if (d <= 0) return;
  }
  // 玩家受伤火花
  p.hp -= d;
  G.pFlash = performance.now();
  shakeT = G.pFlash;
  sparks(p.px + TILE / 2, p.py + TILE / 2, '#ff6b8a', 8);
  floatText(p.px + TILE / 2, p.py, '-' + d, '#ff6b8a', 20);
}

// 回蓝：飘字 + 日志
function gainMp(n, why) {
  var p = G.player;
  if (p.mp >= p.maxMp) return;
  p.mp = Math.min(p.maxMp, p.mp + n);
  floatText(p.px + TILE / 2, p.py - 16, '+' + n + 'MP', '#4cc9f0', 14);
  log(why + ' +' + n, 'log-sys');
}

// 普攻命中攒 1 点连击（上限 5）
function gainCombo() {
  G.combo = Math.min(COMBO_MAX, G.combo + 1);
  floatText(G.player.px + TILE / 2, G.player.py - 28, '连击 x' + G.combo, '#ff9f1c', 12);
  log('连击 x' + G.combo, 'log-hit');
}

function pickUp(it) {
  G.pot[it.type]++;
  G.floorItems.splice(G.floorItems.indexOf(it), 1);
  floatText(G.player.px + TILE / 2, G.player.py, '+' + ITEM_TYPES[it.type].name, '#ffd166', 16);
  log('拾取了 ' + ITEM_TYPES[it.type].name, 'log-good');
}

// 打开宝箱：随机掉落道具
function openChest(ch) {
  G.chests.splice(G.chests.indexOf(ch), 1);
  var t = randItem();
  lunge(G.player, ch.x, ch.y);
  G.pot[t]++;
  floatText(ch.x * TILE + TILE / 2, ch.y * TILE, '+' + ITEM_TYPES[t].name, '#ffd166', 16);
  log('打开宝箱，获得 ' + ITEM_TYPES[t].name + '！', 'log-good');
  endTurn();
}

// 对敌人造成伤害 mult 为倍率，含暴击；附加淬毒、吸血、会心增益
function hit(e, mult, tag) {
  var p = G.player;
  var dmg = Math.round((p.atk + rnd(3)) * mult);
  if (G.venom > 0) {
    var vd = Math.round(dmg * 0.6);
    dmg += vd;
    floatText(e.px + TILE / 2, e.py - 14, '毒 -' + vd, '#80ed99', 14);
  }
  var crit = Math.random() < 0.05 + 0.1 * (G.tal.crit || 0) + (CLASSES[p.cls].crit || 0) + 0.08 * (G.buffs.critb || 0);
  if (crit) dmg *= 2;
  e.hp -= dmg;
  e.flash = performance.now();
  sparks(e.px + TILE / 2, e.py + TILE / 2, crit ? '#ffb703' : '#ffffff', crit ? 14 : 7);
  if (crit) shakeT = performance.now();
  if (G.buffs.leech) {
    var lc = 3 * G.buffs.leech;
    p.hp = Math.min(p.maxHp, p.hp + lc);
    floatText(p.px + TILE / 2, p.py - 10, '+' + lc, '#06d6a0', 12);
  }
  floatText(e.px + TILE / 2, e.py, (crit ? '暴击 ' : '') + '-' + dmg, crit ? '#ffb703' : (tag ? '#9ad1ff' : '#ffffff'), crit ? 24 : 18);
  log((tag || '你攻击') + ' ' + ENEMY_TYPES[e.type].name + '，造成 ' + dmg + ' 伤害' + (crit ? '（暴击）' : ''), 'log-hit');
  if (e.hp <= 0) killEnemy(e);
}

// 普攻命中：攒连击并回蓝（无自然回蓝，普攻是主要回蓝手段）
function basicHit(e) {
  hit(e, 1);
  gainCombo();
  gainMp(ATK_MP, '普攻回蓝');
}

// 普通攻击：不耗蓝
function attack(e) {
  lunge(G.player, e.x, e.y);
  basicHit(e);
  endTurn();
}

// 攻击键（空格/J）：朝面朝方向上下左右直线攻击，射程随职业
function directionalAttack() {
  if (!playing || busy || modal) return;
  var p = G.player, cls = CLASSES[p.cls];
  var f = p.face || [1, 0];
  for (var i = 1; i <= cls.range; i++) {
    var x = p.x + f[0] * i, y = p.y + f[1] * i;
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) break;
    if (G.map[y][x] === T_WALL) break;
    var e = enemyAt(x, y);
    if (e) {
      if (p.cls === 'archer' && i > 1) projFx(p, e);
      lunge(G.player, e.x, e.y);
      basicHit(e);
      endTurn();
      return;
    }
  }
  floatText(p.px + TILE / 2, p.py - 6, '挥空', '#8d99ae', 14);
  log('前方射程内没有目标', 'log-sys');
}

// 弓箭手的箭矢飞行特效
function projFx(p, e) {
  fx.push({ proj: 1, life: 180, t: performance.now(), x0: p.px + TILE / 2, y0: p.py + TILE / 2, x1: e.px + TILE / 2, y1: e.py + TILE / 2 });
}

// 技能等级对应的威力倍率
function skillPow(id) { return 1 + 0.35 * (G.skills[id] - 1); }
// 技能冷却：3级-1，天赋再减
function skillCd(id) { return Math.max(1, SKILLS[id].cd - (G.skills[id] >= 3 ? 1 : 0) - (G.tal.cdr || 0)); }
// 已解锁的技能槽数：Lv1/3/5/7 各解锁 1 个
function slotCount() { return Math.min(4, 1 + Math.floor((G.player.level - 1) / 2)); }
// 面朝方向上扫描，返回直线上命中的信息；stopAtWall 为 true 时遇墙停止
function lineScan(f, maxR, stopAtWall) {
  var p = G.player, found = [];
  for (var d = 1; d <= maxR; d++) {
    var x = p.x + f[0] * d, y = p.y + f[1] * d;
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) break;
    var t = G.map[y][x];
    if (t === T_WALL || chestAt(x, y)) break;
    var e = enemyAt(x, y);
    if (e) { found.push(e); if (!stopAtWall) continue; break; }
  }
  return found;
}

// 沿方向逐格检查：遇到墙/门/敌人/宝箱就停下，返回最远的可落脚格（陷阱格不落脚，但可越过）
function dashDest(fx, fy, maxD) {
  var p = G.player, dest = null;
  for (var d = 1; d <= maxD; d++) {
    var x = p.x + fx * d, y = p.y + fy * d;
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) break;
    var t = G.map[y][x];
    if (t === T_WALL || t === T_DOOR || enemyAt(x, y) || chestAt(x, y)) break;
    if (t !== T_TRAP) dest = { x: x, y: y };
  }
  return dest;
}

// 技能位移落地后：踩陷阱受伤、拾取脚下道具
function arrive() {
  var p = G.player;
  if (G.map[p.y][p.x] === T_TRAP) {
    var d = 5 + G.layer * 2;
    hurtPlayer(d);
    log('踩到陷阱，受到 ' + d + ' 点伤害！', 'log-hurt');
  }
  var it = itemAt(p.x, p.y);
  if (it) pickUp(it);
}

// 在范围内找敌人，r 为曼哈顿距离，diag 为 true 时含斜角
function nearEnemies(r, diag) {
  var p = G.player;
  return G.enemies.filter(function (e) {
    var dx = Math.abs(e.x - p.x), dy = Math.abs(e.y - p.y);
    return diag ? Math.max(dx, dy) <= r : dx + dy <= r;
  }).sort(function (a, b) { return Math.abs(a.x - p.x) + Math.abs(a.y - p.y) - Math.abs(b.x - p.x) - Math.abs(b.y - p.y); });
}

// 释放第 i 个技能槽的技能
function castSkill(i) {
  if (!playing || busy || modal) return;
  if (i >= slotCount()) { log('该技能槽还未解锁（Lv.' + (i * 2 + 1) + ' 解锁）', 'log-sys'); return; }
  var id = G.slots[i];
  if (!id) return;
  var s = SKILLS[id], p = G.player, pw = skillPow(id), cls = CLASSES[p.cls], f, list, e, d, x, y, dest;
  if (G.cd[id] > 0) { log(s.name + ' 冷却中（' + G.cd[id] + '回合）', 'log-sys'); return; }
  if (p.mp < s.cost) { log('蓝量不足，' + s.name + ' 需要 ' + s.cost, 'log-sys'); return; }
  // 消耗连击点的技能：点数不足时不可施放
  if (s.cb && G.combo < s.cb) { log(s.name + ' 需要 ' + s.cb + ' 点连击（当前 ' + G.combo + '），先普攻攒点', 'log-sys'); return; }
  // 连击增伤：每 1 点连击 +10%，上限 +50%（只对伤害类技能生效）
  var cmb = s.cb ? 1 + Math.min(G.combo, COMBO_MAX) * 0.1 : 1;
  // ---- 战士 ----
  if (id === 'smash') {
    list = nearEnemies(1, false);
    if (!list.length) { log('重击需要相邻的敌人', 'log-sys'); return; }
    lunge(p, list[0].x, list[0].y); hit(list[0], 2.2 * pw * cmb, '重击');
  } else if (id === 'nova') {
    list = nearEnemies(1, true);
    if (!list.length) { log('旋风斩周围没有敌人', 'log-sys'); return; }
    list.forEach(function (n) { hit(n, 1.2 * pw * cmb, '旋风斩'); });
    fx.push({ x: p.px + TILE / 2, y: p.py + TILE / 2, txt: '◎', color: '#ffd166', size: 60, t: performance.now() });
  } else if (id === 'shield') {
    G.shield = Math.max(G.shield, Math.round(12 * pw));
    floatText(p.px + TILE / 2, p.py, '护盾 ' + G.shield, '#9ad1ff', 20);
    log('获得 ' + G.shield + ' 点护盾', 'log-good');
  } else if (id === 'charge') {
    f = p.face || [1, 0];
    list = lineScan(f, 3, true);
    if (!list.length) { log('冲锋射程内没有敌人', 'log-sys'); return; }
    e = list[0];
    d = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
    if (d > 1) { p.x = e.x - f[0]; p.y = e.y - f[1]; arrive(); }
    lunge(p, e.x, e.y); hit(e, 1.8 * pw * cmb, '冲锋');
  } else if (id === 'heal') {
    d = Math.round((8 + p.maxHp * 0.2) * pw);
    p.hp = Math.min(p.maxHp, p.hp + d);
    floatText(p.px + TILE / 2, p.py, '+' + d, '#06d6a0', 22);
    log('施放治疗，恢复 ' + d + ' 点生命', 'log-good');
  // ---- 刺客 ----
  } else if (id === 'backstab') {
    list = nearEnemies(1, false);
    if (!list.length) { log('背刺需要相邻的敌人', 'log-sys'); return; }
    lunge(p, list[0].x, list[0].y); hit(list[0], 2.6 * pw * cmb, '背刺');
  } else if (id === 'shadow') {
    f = p.face || [1, 0];
    dest = dashDest(f[0], f[1], 3);
    if (!dest) { log('前方没有可以落脚的位置', 'log-sys'); return; }
    floatText(p.px + TILE / 2, p.py - 6, '暗影步', '#9d4edd', 16);
    p.x = dest.x; p.y = dest.y; arrive();
  } else if (id === 'venom') {
    G.venom = 3;
    floatText(p.px + TILE / 2, p.py - 6, '淬毒', '#80ed99', 16);
    log('武器淬毒，3回合内攻击附加 60% 毒伤', 'log-good');
  } else if (id === 'dodge') {
    G.dodge = 2;
    floatText(p.px + TILE / 2, p.py - 6, '闪避本能', '#9ad1ff', 16);
    log('进入闪避姿态，2回合内闪避所有攻击', 'log-good');
  // ---- 弓箭手 ----
  } else if (id === 'aim') {
    list = nearEnemies(cls.range, false);
    if (!list.length) { log('射程内没有敌人', 'log-sys'); return; }
    e = list[0];
    projFx(p, e); hit(e, 2.4 * pw * cmb, '精准射击');
  } else if (id === 'multi') {
    f = p.face || [1, 0];
    list = lineScan(f, cls.range, true).slice(0, 3);
    if (!list.length) { log('面前射程内没有敌人', 'log-sys'); return; }
    list.forEach(function (n) { projFx(p, n); hit(n, 1.4 * pw * cmb, '多重射击'); });
  } else if (id === 'pierce') {
    f = p.face || [1, 0];
    list = lineScan(f, cls.range, false);
    if (!list.length) { log('面前射程内没有敌人', 'log-sys'); return; }
    list.forEach(function (n) { projFx(p, n); hit(n, 1.2 * pw * cmb, '穿云箭'); });
  } else if (id === 'roll') {
    f = p.face || [1, 0];
    dest = dashDest(-f[0], -f[1], 2);
    if (!dest) { log('身后没有落脚点', 'log-sys'); return; }
    floatText(p.px + TILE / 2, p.py - 6, '后跃', '#3a7d44', 16);
    p.x = dest.x; p.y = dest.y; arrive();
  }
  // 施放成功后扣除连击点
  if (s.cb) { G.combo -= s.cb; log(s.name + ' 消耗 ' + s.cb + ' 点连击点' + (cmb > 1 ? '，伤害+' + Math.round((cmb - 1) * 100) + '%' : ''), 'log-hit'); }
  p.mp -= s.cost;
  G.cd[id] = skillCd(id) + 1;
  endTurn();
}

function killEnemy(e) {
  G.enemies.splice(G.enemies.indexOf(e), 1);
  G.kills++;
  var t = ENEMY_TYPES[e.type];
  var gain = Math.round(t.exp * (1 + 0.2 * (G.buffs.expb || 0)));
  log('击败 ' + t.name + '，获得 ' + gain + ' 经验', 'log-good');
  floatText(e.px + TILE / 2, e.py - 10, '+' + gain + 'EXP', '#06d6a0', 14);
  G.player.exp += gain;
  // 击杀回蓝：小怪 +3 / 精英 +5 / BOSS +8
  gainMp(KILL_MP[e.type] || 3, '击杀回蓝');
  if (e.type !== 'boss') G.player.hp = Math.min(G.player.maxHp, G.player.hp + 2);
  while (G.player.exp >= G.player.need) levelUp();
  if (rnd(10) === 0 && !itemAt(e.x, e.y)) G.floorItems.push({ x: e.x, y: e.y, type: randItem() });
  if (e.type === 'boss' && G.layer >= MAX_LAYER) G.win = true;
  if (G.enemies.length === 0 && !G.cleared) {
    G.cleared = true;
    log(G.roomType === 'boss' ? '房间已清空，传送门开启！' : '房间已清空，出口的门打开了！', 'log-good');
  }
}

// 升级：提升生命、攻击上限
function levelUp() {
  var p = G.player;
  p.exp -= p.need;
  p.level++;
  p.need = Math.floor(p.need * 1.5);
  p.maxHp += 6; p.maxMp += 4; p.atk += 1;
  p.hp = Math.min(p.maxHp, p.hp + 15);
  p.mp = Math.min(p.maxMp, p.mp + 10); // 升级奖励回蓝（唯一的被动回蓝，另有通关一层 +10）
  G.picks++;
  if (p.level % 2 === 0) { G.tp++; log('获得 1 点天赋点（按 T 打开天赋）', 'log-good'); }
  floatText(p.px + TILE / 2, p.py - 24, 'LEVEL UP!', '#ffd166', 24);
  log('升级！Lv.' + p.level + ' 选择一个技能奖励', 'log-good');
}

// 使用药水：hp 血瓶 / mp 蓝瓶
function usePotion(t) {
  if (!playing || busy || modal || !G.pot[t]) return;
  var p = G.player;
  if (t === 'hp') { if (p.hp >= p.maxHp) return; p.hp = Math.min(p.maxHp, p.hp + 30); floatText(p.px + TILE / 2, p.py, '+30', '#06d6a0', 20); log('使用血瓶，恢复生命', 'log-good'); }
  else { if (p.mp >= p.maxMp) return; p.mp = Math.min(p.maxMp, p.mp + 20); floatText(p.px + TILE / 2, p.py, '+20MP', '#4cc9f0', 18); log('使用蓝瓶，恢复蓝量', 'log-good'); }
  G.pot[t]--;
  endTurn();
}

// ---------- 升级三选一 / 天赋 ----------
// 生成三个升级选项：学新技能、强化技能、属性、roguelike 增益
function makeOptions() {
  var pool = [], id;
  // 学习职业专属技能（需有空闲的已解锁槽位）
  if (G.slots.length < slotCount()) {
    CLASS_SKILLS[G.cls].forEach(function (sid) { if (!G.skills[sid]) pool.push({ kind: 'new', id: sid }); });
  }
  // 强化已学技能
  for (id in G.skills) if (G.skills[id] < 3) pool.push({ kind: 'up', id: id });
  // 基础属性
  pool.push({ kind: 'stat', id: 'hp' }, { kind: 'stat', id: 'atk' }, { kind: 'stat', id: 'mp' });
  // roguelike 增益
  ['leech', 'thorns', 'critb', 'expb'].forEach(function (bid) {
    if ((G.buffs[bid] || 0) < BUFFS[bid].max) pool.push({ kind: 'buff', id: bid });
  });
  var opts = [];
  while (opts.length < 3 && pool.length) opts.push(pool.splice(rnd(pool.length), 1)[0]);
  return opts;
}

function optText(o) {
  if (o.kind === 'stat') return { hp: ['体魄强化', '生命上限+15，并回复15'], atk: ['力量强化', '攻击+3'], mp: ['魔力强化', '蓝量上限+12，并回复12'] }[o.id];
  if (o.kind === 'buff') { var b = BUFFS[o.id]; return ['增益：' + b.name + ' Lv.' + (G.buffs[o.id] || 0) + '→' + ((G.buffs[o.id] || 0) + 1), b.desc]; }
  var s = SKILLS[o.id];
  if (o.kind === 'new') return ['新技能：' + s.name, '耗蓝' + s.cost + ' · 冷却' + s.cd + ' · ' + s.desc];
  return ['强化：' + s.name + ' Lv.' + G.skills[o.id] + '→' + (G.skills[o.id] + 1), '威力+35%' + (G.skills[o.id] + 1 >= 3 ? '，冷却-1' : '')];
}

var pickOpts = [];
// 打开升级选择面板
function openPick() {
  pickOpts = makeOptions();
  modal = 'pick';
  var box = $('pickCards');
  box.innerHTML = '';
  pickOpts.forEach(function (o, i) {
    var tx = optText(o), d = document.createElement('div');
    d.className = 'card';
    d.innerHTML = '<em>' + (i + 1) + '</em><canvas width="32" height="32"></canvas><b>' + tx[0] + '</b><span>' + tx[1] + '</span>';
    drawSkillIcon(d.querySelector('canvas').getContext('2d'), o.kind === 'stat' ? 'stat' : o.id, 32);
    d.onclick = function () { choose(i); };
    box.appendChild(d);
  });
  $('pickTitle').textContent = '升级！Lv.' + G.player.level + ' · 选择一项奖励';
  $('pick').classList.remove('hidden');
}

// 选择升级奖励
function choose(i) {
  var o = pickOpts[i], p = G.player;
  if (!o) return;
  if (o.kind === 'new') {
    G.skills[o.id] = 1;
    G.slots.push(o.id);
    log('学会技能：' + SKILLS[o.id].name, 'log-good');
  } else if (o.kind === 'up') {
    G.skills[o.id]++;
    log(SKILLS[o.id].name + ' 升到 Lv.' + G.skills[o.id], 'log-good');
  } else if (o.id === 'hp') { p.maxHp += 15; p.hp += 15; log('生命上限+15', 'log-good'); }
  else if (o.id === 'atk') { p.atk += 3; log('攻击+3', 'log-good'); }
  else if (o.id === 'mp') { p.maxMp += 12; p.mp += 12; log('蓝量上限+12', 'log-good'); }
  else if (o.kind === 'buff') { G.buffs[o.id] = (G.buffs[o.id] || 0) + 1; log('获得增益：' + BUFFS[o.id].name + ' Lv.' + G.buffs[o.id], 'log-good'); }
  G.picks--;
  $('pick').classList.add('hidden');
  modal = '';
  saveNow();
  refreshUI();
  if (G.picks > 0) openPick();
}

// 打开/关闭天赋面板
function openTalent() {
  if (!playing || busy || modal === 'pick') return;
  modal = 'talent';
  drawTalent();
  $('talent').classList.remove('hidden');
}
function closeTalent() { $('talent').classList.add('hidden'); modal = ''; }

function drawTalent() {
  $('tpTxt').textContent = '可用天赋点：' + G.tp + '（每2级、通关一层各得1点）';
  var box = $('talCards');
  box.innerHTML = '';
  Object.keys(TALENTS).forEach(function (k) {
    var t = TALENTS[k], lv = G.tal[k] || 0, d = document.createElement('div');
    d.className = 'card' + (lv >= t.max ? ' full' : '');
    d.innerHTML = '<b>' + t.name + ' ' + lv + '/' + t.max + '</b><span>' + t.desc + '</span>';
    d.onclick = function () { addTalent(k); };
    box.appendChild(d);
  });
  // roguelike 增益（只读展示，由升级奖励获得）
  Object.keys(BUFFS).forEach(function (k) {
    var b = BUFFS[k], lv = G.buffs[k] || 0, d = document.createElement('div');
    d.className = 'card buffcard' + (lv >= b.max ? ' full' : '');
    d.innerHTML = '<b>' + b.name + ' ' + lv + '/' + b.max + '</b><span>' + b.desc + '<br>（升级奖励获得）</span>';
    box.appendChild(d);
  });
}

function addTalent(k) {
  var t = TALENTS[k], p = G.player;
  if (G.tp <= 0 || (G.tal[k] || 0) >= t.max) return;
  G.tp--; G.tal[k] = (G.tal[k] || 0) + 1;
  if (k === 'atk') p.atk += 2;
  if (k === 'hp') { p.maxHp += 12; p.hp += 12; }
  log('天赋提升：' + t.name, 'log-good');
  saveNow(); refreshUI(); drawTalent();
}

// 离开房间：下一个房间，或本层结束
function leaveRoom() {
  if (G.roomIdx < G.rooms.length - 1) {
    changeScene(function () { enterRoom(G.roomIdx + 1); });
    return;
  }
  // 层结算场景
  var done = G.layer, p = G.player;
  playing = false;
  G.layer++;
  G.rooms = makeRooms();
  p.hp = Math.min(p.maxHp, p.hp + 20);
  p.mp = Math.min(p.maxMp, p.mp + 10); // 通关一层休整回蓝 +10
  G.tp++;
  G.shield = 0;
  G.pendingEnter = true;
  saveNow();
  changeScene(function () {
    layerCard('第 ' + done + ' 层通关！休整后生命+20\nLv.' + p.level + ' · 生命 ' + p.hp + '/' + p.maxHp + ' · 累计击败 ' + G.kills);
  });
}

// ---------- 回合结算 ----------
function endTurn() {
  var p = G.player;
  G.turn++;
  // 技能冷却减一；淬毒回合减一（蓝量无自然回复，回蓝只靠普攻/击杀/蓝瓶/升级）
  for (var k in G.cd) if (G.cd[k] > 0) G.cd[k]--;
  if (G.venom > 0) G.venom--;
  if (G.win) { refreshUI(); log('最终BOSS被击败！', 'log-good'); gameOver(true); return; }
  enemyTurn();
  // 闪避持续的回合数在敌人行动后递减
  if (G.dodge > 0) G.dodge--;
  // 荆棘等在敌人回合击杀最终BOSS，同样立即通关
  if (G.win) { refreshUI(); log('最终BOSS被击败！', 'log-good'); gameOver(true); return; }
  if (p.hp <= 0) { p.hp = 0; refreshUI(); log('你倒下了……', 'log-hurt'); gameOver(false); return; }
  saveNow();
  refreshUI();
  if (G.picks > 0 && !modal) openPick();
}

// 从玩家出发 BFS 计算距离图
function distMap() {
  var d = [];
  for (var y = 0; y < MAP_H; y++) { d.push([]); for (var x = 0; x < MAP_W; x++) d[y].push(-1); }
  var q = [[G.player.x, G.player.y]];
  d[G.player.y][G.player.x] = 0;
  while (q.length) {
    var c = q.shift();
    for (var i = 0; i < 4; i++) {
      var nx = c[0] + DIRS[i][0], ny = c[1] + DIRS[i][1];
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      if (G.map[ny][nx] === T_WALL || d[ny][nx] !== -1 || chestAt(nx, ny)) continue;
      d[ny][nx] = d[c[1]][c[0]] + 1;
      q.push([nx, ny]);
    }
  }
  return d;
}

// 敌人行动：相邻则攻击（闪避可挡、荆棘反伤），否则沿最短路靠近
function enemyTurn() {
  var d = distMap();
  var p = G.player;
  G.enemies.slice().forEach(function (e) {
    var dist = d[e.y][e.x];
    if (G.win) return;
    if (dist === -1) return;
    if (dist === 1) {
      if (G.dodge > 0) {
        floatText(p.px + TILE / 2, p.py, '闪避!', '#9ad1ff', 18);
        log('你闪避了 ' + ENEMY_TYPES[e.type].name + ' 的攻击', 'log-good');
        return;
      }
      var dmg = e.atk + rnd(2);
      lunge(e, p.x, p.y);
      hurtPlayer(dmg, true); // 被敌人命中：连击清零
      log(ENEMY_TYPES[e.type].name + ' 攻击你，造成 ' + dmg + ' 伤害', 'log-hurt');
      if (G.buffs.thorns && e.hp > 0) {
        var td = 3 * G.buffs.thorns;
        e.hp -= td; e.flash = performance.now();
        floatText(e.px + TILE / 2, e.py, '-' + td, '#9ad1ff', 14);
        log('荆棘反弹 ' + td + ' 点伤害', 'log-hit');
        if (e.hp <= 0) killEnemy(e);
      }
      return;
    }
    for (var i = 0; i < 4; i++) {
      var nx = e.x + DIRS[i][0], ny = e.y + DIRS[i][1];
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      if (d[ny][nx] === dist - 1 && !enemyAt(nx, ny) && !(nx === p.x && ny === p.y)) {
        e.x = nx; e.y = ny;
        break;
      }
    }
  });
}

// ---------- 界面 ----------
function refreshUI() {
  var p = G.player;
  $('layerTxt').textContent = LAYER_NAMES[G.layer - 1];
  var dots = '';
  for (var r = 0; r < G.rooms.length; r++) {
    var cls = r < G.roomIdx || (r === G.roomIdx && G.cleared) ? 'done' : (r === G.roomIdx ? 'cur' : '');
    dots += '<span class="dot ' + cls + '" title="' + ROOM_NAMES[G.rooms[r]] + '">' + ROOM_ICON[G.rooms[r]] + '</span>';
  }
  $('roomDots').innerHTML = dots;
  $('hpFill').style.width = Math.max(0, p.hp / p.maxHp * 100) + '%';
  $('mpFill').style.width = p.mp / p.maxMp * 100 + '%';
  $('hpGhost').style.width = $('hpFill').style.width;
  $('mpGhost').style.width = $('mpFill').style.width;
  $('xpFill').style.width = p.exp / p.need * 100 + '%';
  $('hpTxt').textContent = '生命 ' + p.hp + ' / ' + p.maxHp;
  $('mpTxt').textContent = '蓝量 ' + p.mp + ' / ' + p.maxMp;
  $('xpTxt').textContent = '经验 ' + p.exp + ' / ' + p.need;
  $('lvTxt').textContent = 'Lv.' + p.level;
  var buffTxt = '';
  if (G.dodge > 0) buffTxt += ' · 闪避' + G.dodge;
  if (G.venom > 0) buffTxt += ' · 淬毒' + G.venom;
  $('atkTxt').textContent = '攻击 ' + p.atk + ' · 射程 ' + CLASSES[p.cls].range + buffTxt + (G.shield > 0 ? ' · 盾 ' + G.shield : '');
  $('tpBadge').textContent = G.tp > 0 ? '(' + G.tp + ')' : '';
  $('btnTal').className = G.tp > 0 ? 'glow' : '';
  // 连击点：5 个小方块，点亮表示已有点数
  var pips = document.querySelectorAll('#combo i');
  for (var c2 = 0; c2 < pips.length; c2++) pips[c2].className = c2 < G.combo ? 'on' : '';
  $('comboTxt').textContent = '连击 ' + G.combo + '/' + COMBO_MAX;
  // 技能栏：4 个槽位，按等级解锁（Lv1/3/5/7）
  var sk = $('skills');
  var unlocked = slotCount();
  sk.innerHTML = '';
  for (var i = 0; i < 4; i++) {
    var s = document.createElement('div');
    s.className = 'slot skill';
    s.innerHTML = '<em>' + (i + 1) + '</em>';
    if (i >= unlocked) {
      s.className += ' dim';
      s.appendChild(document.createTextNode('Lv.' + (i * 2 + 1) + ' 解锁'));
    } else {
      var id = G.slots[i];
      if (id) {
        var sd = SKILLS[id], cd = G.cd[id] || 0;
        // 蓝量或连击点不足时置灰
        if (cd > 0 || p.mp < sd.cost || G.combo < (sd.cb || 0)) s.className += ' dim';
        else s.className += ' ready';
        var c = document.createElement('canvas');
        c.width = 32; c.height = 32;
        drawSkillIcon(c.getContext('2d'), id, 32);
        s.appendChild(c);
        s.appendChild(document.createTextNode(sd.name + ' Lv.' + G.skills[id]));
        var info = document.createElement('div');
        info.className = 'cost';
        info.textContent = '蓝' + sd.cost + (sd.cb ? ' 连' + sd.cb : '');
        s.appendChild(info);
        if (cd > 0) {
          var cdEl = document.createElement('div'); cdEl.className = 'cdnum'; cdEl.textContent = cd; s.appendChild(cdEl);
          var cdb = document.createElement('div'); cdb.className = 'cdbar';
          cdb.style.height = Math.min(100, cd / (skillCd(id) + 1) * 100) + '%'; s.appendChild(cdb);
        }
        s.title = sd.desc + (sd.cb ? '；消耗 ' + sd.cb + ' 点连击' + (sd.cb >= 2 ? '，每点连击增伤 10%' : '') : '');
        s.onclick = (function (n) { return function () { castSkill(n); }; })(i);
      } else s.appendChild(document.createTextNode('升级学习技能'));
    }
    sk.appendChild(s);
  }
  // 药水栏
  var po = $('pots');
  po.innerHTML = '';
  ['hp', 'mp'].forEach(function (t, n) {
    var s = document.createElement('div');
    s.className = 'slot pot' + (G.pot[t] ? '' : ' dim');
    s.innerHTML = '<em>' + (n ? 'E' : 'Q') + '</em>';
    var c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    drawItemIcon(c.getContext('2d'), t, 0, 0, 32);
    s.appendChild(c);
    s.appendChild(document.createTextNode(ITEM_TYPES[t].name + ' x' + G.pot[t]));
    s.title = ITEM_TYPES[t].desc;
    s.onclick = function () { usePotion(t); };
    po.appendChild(s);
  });
}

// 技能图标（小像素画）
function drawSkillIcon(c, id, s) {
  var u = s / 16;
  function r(col, x, y, w, h) { c.fillStyle = col; c.fillRect(x * u, y * u, w * u, h * u); }
  c.clearRect(0, 0, s, s);
  if (id === 'smash') { r('#8d99ae', 7, 1, 3, 9); r('#dfe9f0', 8, 1, 1, 8); r('#6b4423', 6, 10, 5, 2); r('#4a3018', 8, 12, 1, 3); }
  else if (id === 'nova') { r('#ffd166', 2, 7, 12, 2); r('#ffd166', 7, 2, 2, 12); r('#fff3b0', 4, 4, 8, 8); r('#ef476f', 6, 6, 4, 4); }
  else if (id === 'shield') { r('#4a6fa5', 3, 2, 10, 8); r('#9ad1ff', 4, 3, 8, 6); r('#4a6fa5', 5, 10, 6, 2); r('#4a6fa5', 7, 12, 2, 2); r('#fff', 6, 4, 2, 3); }
  else if (id === 'charge') { r('#e63946', 1, 6, 8, 4); r('#e63946', 9, 4, 2, 8); r('#e63946', 11, 5, 2, 6); r('#e63946', 13, 6, 2, 4); r('#fff', 2, 7, 6, 1); }
  else if (id === 'backstab') { r('#e63946', 7, 1, 2, 1); r('#dfe9f0', 7, 2, 2, 7); r('#c9a24a', 5, 9, 6, 2); r('#4a3018', 7, 11, 2, 3); }
  else if (id === 'shadow') { r('#2a2438', 4, 3, 8, 10); r('#9d4edd', 6, 6, 2, 2); r('#9d4edd', 9, 6, 2, 2); r('#9d4edd', 1, 5, 1, 6); r('#9d4edd', 14, 5, 1, 6); }
  else if (id === 'venom') { r('#80ed99', 7, 2, 2, 2); r('#40c46f', 6, 4, 4, 2); r('#40c46f', 5, 6, 6, 4); r('#40c46f', 6, 10, 4, 2); r('#14301f', 7, 7, 2, 3); }
  else if (id === 'dodge') { r('#9ad1ff', 2, 3, 9, 2); r('#9ad1ff', 5, 7, 9, 2); r('#9ad1ff', 2, 11, 7, 2); r('#fff', 11, 4, 2, 1); r('#fff', 13, 8, 2, 1); }
  else if (id === 'heal') { r('#ef476f', 6, 2, 4, 12); r('#ef476f', 2, 6, 12, 4); r('#ff9fb2', 7, 3, 2, 10); r('#ff9fb2', 3, 7, 10, 2); r('#fff', 7, 7, 2, 2); }
  else if (id === 'aim') { r('#e63946', 2, 7, 4, 2); r('#e63946', 10, 7, 4, 2); r('#e63946', 7, 2, 2, 4); r('#e63946', 7, 10, 2, 4); r('#fff', 7, 7, 2, 2); }
  else if (id === 'multi') { [2, 7, 12].forEach(function (x2) { r('#ffd166', x2, 3, 2, 2); r('#ffd166', x2 + 0.5, 5, 1, 8); r('#c9a24a', x2 + 0.5, 13, 1, 2); }); }
  else if (id === 'pierce') { r('#4cc9f0', 1, 7, 10, 2); r('#4cc9f0', 11, 5, 2, 6); r('#4cc9f0', 13, 6, 2, 4); r('#caf0f8', 2, 7, 8, 1); }
  else if (id === 'roll') { r('#3a7d44', 3, 3, 4, 2); r('#3a7d44', 2, 5, 2, 6); r('#3a7d44', 3, 11, 4, 2); r('#3a7d44', 7, 12, 4, 2); r('#3a7d44', 11, 10, 3, 4); r('#9ad1ff', 12, 4, 2, 2); r('#9ad1ff', 14, 8, 2, 2); }
  else { r('#ffd166', 7, 1, 2, 14); r('#ffd166', 1, 7, 14, 2); r('#fff3b0', 6, 6, 4, 4); }
}

// ---------- 动画辅助 ----------
function floatText(x, y, txt, color, size) {
  fx.push({ x: x, y: y, txt: txt, color: color, size: size || 18, t: performance.now() });
}
// 命中火花：向四周飞散的小方块（不存档）
function sparks(x, y, color, n) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * 6.28, v = 1 + Math.random() * 2.5;
    fx.push({ spark: 1, life: 400, t: performance.now(), x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, color: color });
  }
}
// 攻击冲刺
function lunge(o, tx, ty) {
  o.lt = performance.now();
  o.ldx = Math.sign(tx - o.x); o.ldy = Math.sign(ty - o.y);
}

// ---------- 渲染：像素绘制 ----------
// 画像素造型
function drawSprite(c, rows, pal, x, y, s, flip, flash) {
  for (var r = 0; r < rows.length; r++) {
    for (var k = 0; k < 12; k++) {
      var ch = rows[r].charAt(flip ? 11 - k : k);
      if (ch === '.') continue;
      c.fillStyle = flash || pal[ch];
      c.fillRect(x + k * s, y + r * s, s, s);
    }
  }
}

// 道具图标
function drawItemIcon(c, type, x, y, s) {
  var u = s / 16;
  if (type === 'hp' || type === 'mp') {
    var main = type === 'hp' ? '#ef476f' : '#118ab2', light = type === 'hp' ? '#ff9fb2' : '#7fdcff', dark = type === 'hp' ? '#8a1c3a' : '#0a4a66';
    c.fillStyle = '#a0522d'; c.fillRect(x + 6 * u, y + 0.5 * u, 4 * u, 2 * u);
    c.fillStyle = '#dfe9f0'; c.fillRect(x + 6 * u, y + 2.5 * u, 4 * u, 3 * u);
    c.fillStyle = main; c.fillRect(x + 3 * u, y + 5 * u, 10 * u, 9 * u);
    c.fillStyle = light; c.fillRect(x + 4 * u, y + 6 * u, 2 * u, 5 * u);
    c.fillStyle = dark; c.fillRect(x + 3 * u, y + 13 * u, 10 * u, 1.5 * u);
  } else {
    c.fillStyle = '#f1e4b3'; c.fillRect(x + 3 * u, y + 3 * u, 10 * u, 10 * u);
    c.fillStyle = '#c9a24a'; c.fillRect(x + 2 * u, y + 2 * u, 12 * u, 2 * u); c.fillRect(x + 2 * u, y + 12 * u, 12 * u, 2 * u);
    c.fillStyle = '#e63946'; c.fillRect(x + 7 * u, y + 3 * u, 2 * u, 10 * u);
    c.fillStyle = '#8a6d2a'; c.fillRect(x + 4 * u, y + 6 * u, 2 * u, 1 * u); c.fillRect(x + 10 * u, y + 8 * u, 2 * u, 1 * u);
  }
}

function drawWall(px, py, x, y) {
  ctx.fillStyle = '#2f3250'; ctx.fillRect(px, py, TILE, TILE);
  ctx.fillStyle = '#1b1d33';
  for (var r = 0; r < 3; r++) {
    ctx.fillRect(px, py + r * 16 + 15, TILE, 1);
    ctx.fillRect(px + (r % 2 ? 16 : 32), py + r * 16, 1, 16);
  }
  ctx.fillStyle = '#4a4e78'; ctx.fillRect(px, py, TILE, 2);
  if (y + 1 < MAP_H && G.map[y + 1][x] !== T_WALL) { ctx.fillStyle = '#1f2138'; ctx.fillRect(px, py + TILE - 6, TILE, 6); }
  if ((x * 5 + y * 3) % 7 === 0) { ctx.fillStyle = '#3b5a4a'; ctx.fillRect(px + 8, py + 20, 10, 4); ctx.fillRect(px + 12, py + 24, 4, 3); }
}

function drawFloor(px, py, x, y) {
  ctx.fillStyle = (x + y) % 2 ? '#6e7b98' : '#667391';
  ctx.fillRect(px, py, TILE, TILE);
  ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(px, py, TILE, 1); ctx.fillRect(px, py, 1, TILE);
  ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(px + TILE - 1, py, 1, TILE); ctx.fillRect(px, py + TILE - 1, TILE, 1);
  var h = (x * 31 + y * 17) % 9;
  if (h === 0) { ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(px + 10, py + 14, 12, 2); ctx.fillRect(px + 20, py + 16, 2, 8); }
  else if (h === 1) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(px + 30, py + 32, 4, 4); ctx.fillRect(px + 12, py + 38, 3, 3); }
  else if (h === 2) { ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(px + 8, py + 8, 14, 8); }
  if (G.map[y - 1][x] === T_WALL || G.map[y - 1][x] === T_DOOR) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(px, py, TILE, 10); ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(px, py + 10, TILE, 6); }
  if (G.map[y][x - 1] === T_WALL) { ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(px, py, 6, TILE); }
}

// 陷阱：尖刺
function drawTrap(px, py) {
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
  var pos = [[9, 9], [27, 9], [9, 27], [27, 27]];
  pos.forEach(function (q) {
    ctx.fillStyle = '#c9ccd6';
    ctx.beginPath(); ctx.moveTo(px + q[0], py + q[1] + 12); ctx.lineTo(px + q[0] + 6, py + q[1]); ctx.lineTo(px + q[0] + 12, py + q[1] + 12); ctx.fill();
    ctx.fillStyle = '#d62828'; ctx.fillRect(px + q[0] + 5, py + q[1], 2, 3);
  });
}

// 出口：木门 / 开启后的通道 / BOSS 房传送门
function drawExit(px, py, now) {
  ctx.fillStyle = '#1b1d33'; ctx.fillRect(px, py, TILE, TILE);
  if (G.roomType === 'boss') {
    for (var i = 0; i < 5; i++) {
      var s = 40 - i * 7, o = Math.sin(now / 300 + i) * 2;
      ctx.fillStyle = G.cleared ? ['#06d6a0', '#0b9e7a', '#06d6a0', '#7fffd4', '#fff'][i] : '#555';
      ctx.fillRect(px + (TILE - s) / 2 + o, py + (TILE - s) / 2, s, s);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(px + (TILE - s) / 2 + 3, py + (TILE - s) / 2 + 3, s - 6, s - 6);
    }
  } else if (G.cleared) {
    ctx.fillStyle = '#0a0a14'; ctx.fillRect(px + 6, py + 4, TILE - 12, TILE - 4);
    ctx.fillStyle = '#ffd166'; var b = Math.sin(now / 200) * 3;
    ctx.beginPath(); ctx.moveTo(px + 24, py + 12 + b); ctx.lineTo(px + 34, py + 26 + b); ctx.lineTo(px + 14, py + 26 + b); ctx.fill();
  } else {
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(px + 6, py + 4, TILE - 12, TILE - 4);
    ctx.fillStyle = '#6b4220'; ctx.fillRect(px + 16, py + 4, 2, TILE - 4); ctx.fillRect(px + 30, py + 4, 2, TILE - 4);
    ctx.fillStyle = '#444'; ctx.fillRect(px + 6, py + 12, TILE - 12, 4); ctx.fillRect(px + 6, py + 32, TILE - 12, 4);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(px + 21, py + 20, 6, 8);
  }
}

// 入口门（装饰）
function drawEntry(px, py) {
  ctx.fillStyle = '#4a3018'; ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 6);
  ctx.fillStyle = '#34200f'; ctx.fillRect(px + 22, py + 6, 4, TILE - 6);
  ctx.fillStyle = '#444'; ctx.fillRect(px + 6, py + 16, TILE - 12, 3);
}

// 火把
function drawTorch(px, py, now) {
  var f = Math.round(Math.sin(now / 90 + px) * 2);
  ctx.fillStyle = '#3a2a1a'; ctx.fillRect(px + 22, py + 26, 4, 14);
  ctx.fillStyle = '#ff9f1c'; ctx.fillRect(px + 18, py + 14 - f, 12, 14 + f);
  ctx.fillStyle = '#ffd166'; ctx.fillRect(px + 21, py + 18, 6, 9);
  ctx.fillStyle = '#fff3b0'; ctx.fillRect(px + 23, py + 22, 2, 4);
}

function drawChest(c, now) {
  var px = c.x * TILE, py = c.y * TILE;
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(px + 6, py + 38, 36, 5);
  ctx.fillStyle = '#8a5a00'; ctx.fillRect(px + 8, py + 20, 32, 20);
  ctx.fillStyle = '#a8700a'; ctx.fillRect(px + 8, py + 12, 32, 10);
  ctx.fillStyle = '#4a3000'; ctx.fillRect(px + 8, py + 12, 4, 28); ctx.fillRect(px + 36, py + 12, 4, 28);
  ctx.fillStyle = '#f4c542'; ctx.fillRect(px + 8, py + 22, 32, 3); ctx.fillRect(px + 21, py + 22, 6, 9);
  ctx.strokeStyle = '#1b1b2f'; ctx.lineWidth = 2; ctx.strokeRect(px + 8, py + 12, 32, 28);
  if (Math.floor(now / 400) % 2) { ctx.fillStyle = '#fff'; ctx.fillRect(px + 34, py + 8, 4, 4); }
}

function drawFloorItem(it, now) {
  var px = it.x * TILE, py = it.y * TILE + Math.round(Math.sin(now / 250 + it.x) * 2);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(px + 14, py + 40, 20, 4);
  drawItemIcon(ctx, it.type, px + 8, py + 6, 32);
}

// 画角色/怪物（带阴影、行走起伏、冲刺、受击变白）
function drawEntity(e, rows, pal, now, scale, flip, flashColor) {
  // 按帧间隔做缓动，帧率不同速度一致
  var k0 = 1 - Math.pow(0.65, frameDt / 16.7);
  e.px += (e.x * TILE - e.px) * k0;
  e.py += (e.y * TILE - e.py) * k0;
  var moving = Math.abs(e.px - e.x * TILE) + Math.abs(e.py - e.y * TILE) > 3;
  var bob = moving ? -Math.abs(Math.sin(now / 60)) * 6 : Math.sin(now / 260 + e.x) * 1.5;
  var ox = 0, oy = 0;
  if (e.lt && now - e.lt < 200) {
    var k = Math.sin((now - e.lt) / 200 * Math.PI) * 14;
    ox = e.ldx * k; oy = e.ldy * k;
  }
  var off = (TILE - 12 * scale) / 2;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(e.px + 8, e.py + TILE - 8, TILE - 16, 5);
  var flash = e.flash && now - e.flash < 150 ? '#ffffff' : null;
  if (flashColor && now - e.pFlash < 150) flash = flashColor;
  drawSprite(ctx, rows, pal, e.px + off + ox, e.py + off + bob + oy, scale, flip, flash);
}

function drawHpBar(e) {
  var w = e.type === 'boss' ? 56 : 38, x = e.px + (TILE - w) / 2, y = e.py - (e.type === 'boss' ? 8 : 2);
  // 残影条缓慢追上当前血量
  if (e.ghost === undefined || e.ghost < e.hp) e.ghost = e.hp;
  e.ghost += (e.hp - e.ghost) * 0.06;
  ctx.fillStyle = '#0d0d1a'; ctx.fillRect(x - 2, y - 2, w + 4, 8);
  ctx.fillStyle = '#5a1020'; ctx.fillRect(x, y, w, 4);
  ctx.fillStyle = '#f5c6a5'; ctx.fillRect(x, y, w * Math.max(0, e.ghost) / e.maxHp, 4);
  ctx.fillStyle = '#ef476f'; ctx.fillRect(x, y, w * Math.max(0, e.hp) / e.maxHp, 4);
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(x, y, w * Math.max(0, e.hp) / e.maxHp, 1);
}

var vig = null, lastT = 0, frameDt = 16.7;
function render() {
  requestAnimationFrame(render);
  var now = performance.now();
  frameDt = Math.min(50, now - (lastT || now)); lastT = now;
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!G || !G.map || !playing && $('game').classList.contains('hidden')) return;
  ctx.fillStyle = '#0d0d1a'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.save();
  // 震屏幅度随时间衰减
  if (now - shakeT < 220) { var amp = 1 + 4 * (1 - (now - shakeT) / 220); ctx.translate(Math.round((Math.random() - 0.5) * 2 * amp), Math.round((Math.random() - 0.5) * 2 * amp)); }

  var x, y;
  for (y = 0; y < MAP_H; y++) {
    for (x = 0; x < MAP_W; x++) {
      var t = G.map[y][x], px = x * TILE, py = y * TILE;
      if (t === T_WALL) {
        drawWall(px, py, x, y);
        if (y === 0 && (x === 3 || x === 11)) drawTorch(px, py, now);
        if (y === MAP_H - 1 && x === 7) drawEntry(px, py);
      } else if (t === T_DOOR) drawExit(px, py, now);
      else { drawFloor(px, py, x, y); if (t === T_TRAP) drawTrap(px, py); }
    }
  }
  G.chests.forEach(function (c) { drawChest(c, now); });
  G.floorItems.forEach(function (it) { drawFloorItem(it, now); });

  // 按 y 排序画角色，避免遮挡错乱
  var list = G.enemies.concat([G.player]);
  list.sort(function (a, b) { return a.py - b.py; });
  list.forEach(function (e) {
    if (e === G.player) {
      if (G.shield > 0) { ctx.strokeStyle = '#9ad1ff'; ctx.lineWidth = 3; ctx.strokeRect(e.px + 5, e.py + 5, TILE - 10, TILE - 10); }
      e.pFlash = G.pFlash;
      drawEntity(e, SPR_PLAYER, CLASSES[e.cls].pal, now, 4, !!e.flip, '#ff6b6b');
    } else if (e.type === 'boss') {
      ctx.fillStyle = 'rgba(230,57,70,' + (0.18 + 0.1 * Math.sin(now / 200)) + ')'; ctx.fillRect(e.px - 8, e.py - 8, TILE + 16, TILE + 16);
      drawEntity(e, SPR_BOSS, PAL_BOSS, now, 5, false);
      drawHpBar(e);
    } else {
      drawEntity(e, e.type === 'bug' ? SPR_BUG : SPR_ERR, e.type === 'bug' ? PAL_BUG : PAL_ERR, now, 4, e.x > G.player.x);
      drawHpBar(e);
    }
  });

  // 面朝方向指示箭头（攻击键的作用方向）
  var pf = G.player.face || [1, 0];
  var fx2 = G.player.x + pf[0], fy2 = G.player.y + pf[1];
  if (fx2 >= 0 && fy2 >= 0 && fx2 < MAP_W && fy2 < MAP_H) {
    var cx = fx2 * TILE + TILE / 2, cy = fy2 * TILE + TILE / 2, r = 7;
    ctx.globalAlpha = 0.3 + 0.15 * Math.sin(now / 300);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    if (pf[0] === 1) { ctx.moveTo(cx + r, cy); ctx.lineTo(cx - r, cy - r); ctx.lineTo(cx - r, cy + r); }
    else if (pf[0] === -1) { ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy - r); ctx.lineTo(cx + r, cy + r); }
    else if (pf[1] === 1) { ctx.moveTo(cx, cy + r); ctx.lineTo(cx - r, cy - r); ctx.lineTo(cx + r, cy - r); }
    else { ctx.moveTo(cx, cy - r); ctx.lineTo(cx - r, cy + r); ctx.lineTo(cx + r, cy + r); }
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // 火把光晕（带闪烁）与暗角
  [3, 11].forEach(function (tx) {
    var fl = 0.24 + 0.06 * Math.sin(now / 110 + tx) + 0.03 * Math.sin(now / 37 + tx * 2);
    var g = ctx.createRadialGradient(tx * TILE + 24, 36, 4, tx * TILE + 24, 36, 150);
    g.addColorStop(0, 'rgba(255,170,60,' + fl + ')'); g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g; ctx.fillRect(tx * TILE - 130, 0, 310, 200);
  });
  if (!vig) {
    vig = ctx.createRadialGradient(360, 264, 200, 360, 264, 460);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.6)');
  }
  ctx.fillStyle = vig; ctx.fillRect(0, 0, cv.width, cv.height);
  // 血量低于 30% 时屏幕边缘红色脉动
  if (G.player.hp / G.player.maxHp < 0.3) {
    var lg = ctx.createRadialGradient(360, 264, 220, 360, 264, 450);
    lg.addColorStop(0, 'rgba(200,20,40,0)'); lg.addColorStop(1, 'rgba(200,20,40,' + (0.2 + 0.12 * Math.sin(now / 250)) + ')');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, cv.width, cv.height);
  }

  // 浮动数字、火花与箭矢特效
  ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
  fx = fx.filter(function (f) { return now - f.t < (f.life || 900); });
  fx.forEach(function (f) {
    if (f.spark) {
      var us = (now - f.t) / f.life;
      ctx.globalAlpha = 1 - us;
      ctx.fillStyle = f.color;
      ctx.fillRect(Math.round(f.x + f.vx * us * 22), Math.round(f.y + f.vy * us * 22 + us * us * 14), 4, 4);
      ctx.globalAlpha = 1;
      return;
    }
    if (f.proj) {
      var u = (now - f.t) / f.life;
      var x = f.x0 + (f.x1 - f.x0) * u, y = f.y0 + (f.y1 - f.y0) * u;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#c9a24a'; ctx.fillRect(x - 4, y - 2, 8, 4);
      ctx.fillStyle = '#fff3b0'; ctx.fillRect(x - 1, y - 1, 3, 3);
      return;
    }
    var u2 = (now - f.t) / 900;
    ctx.globalAlpha = 1 - u2 * u2;
    ctx.font = 'bold ' + f.size + 'px "Courier New", monospace';
    ctx.strokeStyle = '#000'; ctx.strokeText(f.txt, f.x, f.y - 30 * u2);
    ctx.fillStyle = f.color; ctx.fillText(f.txt, f.x, f.y - 30 * u2);
  });
  ctx.globalAlpha = 1;

  // 房间提示条
  if (banner) {
    var u2 = now - banner.t0;
    if (u2 > 2200) banner = null;
    else {
      ctx.globalAlpha = Math.min(1, u2 / 300, (2200 - u2) / 400);
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(0, 200, cv.width, 56);
      ctx.fillStyle = banner.boss ? '#ff6b6b' : '#ffd166';
      ctx.font = 'bold 26px "Courier New", "Microsoft YaHei", monospace';
      ctx.fillText(banner.txt, cv.width / 2, 237);
      ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'left';
}

// ---------- 事件 ----------
document.addEventListener('keydown', function (ev) {
  var m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  var mv = m[ev.key];
  if (modal === 'cls') {
    if (ev.key >= '1' && ev.key <= '3') { var ks = Object.keys(CLASSES); pickClass(ks[+ev.key - 1]); }
    return;
  }
  if (modal === 'pick') { if (ev.key >= '1' && ev.key <= '3') choose(+ev.key - 1); return; }
  if (ev.key === 't' || ev.key === 'T') { if (modal === 'talent') closeTalent(); else openTalent(); return; }
  if (ev.key === 'Escape' && modal === 'talent') { closeTalent(); return; }
  if (ev.key === ' ' || ev.key === 'Spacebar' || ev.key === 'j' || ev.key === 'J') { ev.preventDefault(); directionalAttack(); return; }
  if (mv) { ev.preventDefault(); tryMove(mv[0], mv[1]); return; }
  if (ev.key >= '1' && ev.key <= '4') castSkill(+ev.key - 1);
  if (ev.key === 'q' || ev.key === 'Q') usePotion('hp');
  if (ev.key === 'e' || ev.key === 'E') usePotion('mp');
});

// 点击攻击：上下左右直线上、职业射程内的敌人（中间不能有墙）
cv.addEventListener('click', function (ev) {
  if (!playing || busy || modal) return;
  var r = cv.getBoundingClientRect();
  var x = Math.floor((ev.clientX - r.left) * cv.width / r.width / TILE);
  var y = Math.floor((ev.clientY - r.top) * cv.height / r.height / TILE);
  var e = enemyAt(x, y);
  if (!e) return;
  var p = G.player, cls = CLASSES[p.cls];
  var dx = x - p.x, dy = y - p.y;
  var dist = Math.abs(dx) + Math.abs(dy);
  var inLine = dx === 0 || dy === 0;
  var blocked = false;
  if (inLine) {
    var sx = Math.sign(dx), sy = Math.sign(dy);
    for (var i = 1; i < dist; i++) if (G.map[p.y + sy * i][p.x + sx * i] === T_WALL) { blocked = true; break; }
  }
  if (inLine && !blocked && dist <= cls.range) {
    p.face = [Math.sign(dx), Math.sign(dy)];
    if (dx !== 0) p.flip = dx < 0;
    if (p.cls === 'archer' && dist > 1) projFx(p, e);
    attack(e);
  }
  else if (!inLine || blocked) log('只能攻击上下左右直线上的敌人', 'log-sys');
  else log('目标超出攻击距离（' + cls.name + ' 射程 ' + cls.range + ' 格）', 'log-sys');
});

$('btnNew').onclick = function () { if (!busy) newGame(); };
$('btnContinue').onclick = function () { if (!busy) continueGame(); };
$('btnAgain').onclick = function () { if (cardCb && !busy) cardCb(); };
$('btnMenu').onclick = function () { if (!busy && !modal) changeScene(toMenu); };
$('btnTal').onclick = openTalent;
$('talClose').onclick = closeTalent;

// 首页：没有存档时禁用继续按钮；标题画面画一排像素角色
function initMenu() {
  $('btnContinue').disabled = !hasSave();
  var c = $('titleCv').getContext('2d');
  c.clearRect(0, 0, 360, 150);
  // 砖墙背景
  c.fillStyle = '#2b2d4a'; c.fillRect(0, 0, 360, 150);
  for (var by = 0; by < 100; by += 12) {
    for (var bx = -((by / 12) % 2) * 15; bx < 360; bx += 30) {
      c.fillStyle = (bx + by) % 60 === 0 ? '#3a3d62' : '#343659';
      c.fillRect(bx + 1, by + 1, 28, 10);
      c.fillStyle = '#4a4e78'; c.fillRect(bx + 1, by + 1, 28, 1);
    }
  }
  // 地板
  for (var fx = 0; fx < 360; fx += 20) {
    for (var fy = 100; fy < 150; fy += 10) {
      c.fillStyle = ((fx / 20 + fy / 10) % 2) ? '#4b4f7a' : '#41456b';
      c.fillRect(fx, fy, 20, 10);
    }
  }
  c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 100, 360, 3);
  // 火把与光晕
  [40, 320].forEach(function (tx) {
    var g = c.createRadialGradient(tx, 40, 2, tx, 40, 70);
    g.addColorStop(0, 'rgba(255,170,60,.45)'); g.addColorStop(1, 'rgba(255,170,60,0)');
    c.fillStyle = g; c.fillRect(tx - 70, 0, 140, 140);
    c.fillStyle = '#6b4423'; c.fillRect(tx - 2, 44, 4, 14);
    c.fillStyle = '#ff9f1c'; c.fillRect(tx - 4, 32, 8, 12);
    c.fillStyle = '#ffd166'; c.fillRect(tx - 2, 35, 4, 7);
  });
  // 中间的门
  c.fillStyle = '#0d0d1a'; c.fillRect(160, 20, 40, 80);
  c.fillStyle = '#6b4423'; c.fillRect(163, 24, 34, 76);
  c.fillStyle = '#8a5a2b'; c.fillRect(166, 28, 28, 72);
  c.fillStyle = '#ffd166'; c.fillRect(186, 62, 4, 4);
  // 角色：主角、小怪、精英怪，门后BOSS
  drawSprite(c, SPR_BOSS, PAL_BOSS, 144, 16, 6, false);
  drawSprite(c, SPR_PLAYER, PAL_PLAYER, 70, 62, 5, false);
  drawSprite(c, SPR_BUG, PAL_BUG, 240, 78, 3, true);
  drawSprite(c, SPR_ERR, PAL_ERR, 280, 66, 4, true);
  // 暗角
  var v = c.createRadialGradient(180, 75, 60, 180, 75, 230);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.6)');
  c.fillStyle = v; c.fillRect(0, 0, 360, 150);
  renderRanking();
}

// 拉取排行榜并渲染到首页（api.js 已兜错：在线拉服务器、离线读本地榜单）
function renderRanking() {
  var box = $('rankList');
  if (!box) return;
  CD_API.getRanking().then(function (list) {
    if (!list || !list.length) {
      box.innerHTML = '<p class="tip">暂无记录，通关或战败都会自动上榜！</p>';
      return;
    }
    function esc(s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    var html = '<table class="rankTable"><tr><th>#</th><th>昵称</th><th>职业</th><th>层</th><th>Lv</th><th>击杀</th><th>分数</th></tr>';
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      html += '<tr><td>' + (i + 1) + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.cls || '-') + '</td>'
        + '<td>' + (r.floor || 0) + '</td><td>' + (r.level || 0) + '</td><td>' + (r.kills || 0) + '</td>'
        + '<td><b>' + (r.score || 0) + '</b></td></tr>';
    }
    box.innerHTML = html + '</table>';
  });
}

CD_API.init(); // 健康检查先行：排行榜渲染需要等待 online 标志就绪
initMenu();
render();
