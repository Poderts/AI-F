// api.js —— "代码地下城" 后端接口封装
// 依赖：server.js 提供的四个接口；save.js 的 localStorage 存档
// 设计原则：所有请求都包在 try/catch 里，后端没启动时自动回退 localStorage，
//           保证双击 index.html 离线也能正常游玩，绝不抛错。

var CD_API = (function () {

  // ---------- 常量 ----------
  var API_BASE = 'http://localhost:3000';
  var LOCAL_RANKING_KEY = 'code_dungeon_local_ranking';   // 离线排行榜
  var LOCAL_PLAYER_KEY = 'code_dungeon_player';           // 云存档玩家标识
  var SAVE_KEY = 'code_dungeon_save_v5';                  // 与 save.js 保持一致

  // ---------- 状态 ----------
  var online = false; // 后端是否可用，init() 后设置
  var initPromise = null; // init() 的 Promise，用于避免健康检查未完成时就请求接口

  // ---------- 内部工具 ----------

  // 带超时的 fetch，超时或网络错误都会走到 catch
  function fetchWithTimeout(url, options, timeoutMs) {
    var timeout = timeoutMs || 3000;
    if (typeof AbortController !== 'undefined') {
      var controller = new AbortController();
      options = options || {};
      options.signal = controller.signal;
      var timer = setTimeout(function () { controller.abort(); }, timeout);
      return fetch(url, options).then(function (res) {
        clearTimeout(timer);
        return res;
      }).catch(function (err) {
        clearTimeout(timer);
        throw err;
      });
    }
    // 老浏览器无 AbortController，直接裸 fetch（由外层 catch 兜底）
    return fetch(url, options);
  }

  // 安全请求 JSON：成功返回解析后的对象，任何失败返回 null（不抛错）
  function requestJson(method, url, bodyObj) {
    try {
      var options = { method: method, headers: { 'Content-Type': 'application/json' } };
      if (bodyObj !== undefined) options.body = JSON.stringify(bodyObj);
      return fetchWithTimeout(url, options)
        .then(function (res) { return res.json(); })
        .catch(function () { return null; });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  // localStorage 安全读写：损坏/不可用时返回默认值
  function localRead(key, defaultValue) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : defaultValue;
    } catch (e) {
      return defaultValue;
    }
  }

  function localWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  // 与 server.js 相同的分数公式（含回合速度奖励）
  function calcScore(record) {
    return (record.win ? 1000 : 0)
      + (Number(record.floor) || 0) * 120
      + (Number(record.level) || 0) * 40
      + (Number(record.kills) || 0) * 10
      + Math.max(0, 200 - (Number(record.turn) || 0));
  }

  function sortAndCut(list) {
    list.sort(function (a, b) { return b.score - a.score; });
    return list.slice(0, 20);
  }

  // 离线排行榜：读出、排序、取前 20
  function getLocalRanking() {
    return sortAndCut(localRead(LOCAL_RANKING_KEY, []));
  }

  // 离线排行榜：追加一条记录
  function pushLocalRanking(record) {
    var list = localRead(LOCAL_RANKING_KEY, []);
    var entry = {
      name: String(record.name || '无名勇者').slice(0, 20),
      cls: record.cls || '',
      win: !!record.win,
      floor: Number(record.floor) || 0,
      level: Number(record.level) || 0,
      kills: Number(record.kills) || 0,
      turn: Number(record.turn) || 0,
      score: calcScore(record),
      time: new Date().toISOString()
    };
    list.push(entry);
    localWrite(LOCAL_RANKING_KEY, sortAndCut(list));
    var sorted = getLocalRanking();
    var rank = -1;
    for (var i = 0; i < sorted.length; i++) {
      if (sorted[i] === entry) { rank = i + 1; break; }
    }
    return { ok: true, entry: entry, rank: rank, top20: sorted, offline: true };
  }

  // 玩家标识（云存档用），默认 'player1'
  function getPlayerId() {
    var name = null;
    try { name = localStorage.getItem(LOCAL_PLAYER_KEY); } catch (e) {}
    return name || 'player1';
  }

  // ---------- 对外接口 ----------

  // 健康检查：探测后端，设置 online 标志。任何失败都只把 online 置 false，不抛错
  function init() {
    initPromise = requestJson('GET', API_BASE + '/api/health').then(function (data) {
      online = !!(data && data.status === 'ok');
      if (online) {
        console.log('[CD_API] 后端在线: ' + API_BASE);
      } else {
        console.log('[CD_API] 后端不可用，排行榜/云存档将回退本地模式');
      }
      return online;
    });
    return initPromise;
  }

  // 等待 init() 完成后再执行 fn；若从未调用 init()，也包装成 Promise（保证返回值恒为 Promise）
  function afterInit(fn) {
    if (initPromise) return initPromise.then(fn).catch(function () { return fn(); });
    return Promise.resolve().then(fn);
  }

  // 获取排行榜（前 20，按分数降序）
  // 在线：请求 /api/ranking；离线/失败：读 localStorage
  function getRanking() {
    return afterInit(function () {
      if (!online) {
        return getLocalRanking();
      }
      return requestJson('GET', API_BASE + '/api/ranking').then(function (data) {
        if (data && data.ranking) {
          return data.ranking;
        }
        // 请求失败（如后端中途挂掉），回退本地
        online = false;
        return getLocalRanking();
      });
    });
  }

  // 提交战绩 record = { name, win, floor, level, kills }
  // 在线：POST /api/ranking，同时本地也存一份（离线时仍有记录）
  // 离线/失败：只存 localStorage
  function submitRanking(record) {
    return afterInit(function () {
      // 本地始终记一份，作为离线榜单和兜底
      var localResult = pushLocalRanking(record);
      if (!online) {
        return localResult;
      }
      return requestJson('POST', API_BASE + '/api/ranking', record).then(function (data) {
        if (data && data.ok) {
          return { ok: true, entry: data.entry, rank: data.rank, top20: data.top20, offline: false };
        }
        online = false;
        return localResult;
      });
    });
  }

  // 云存档：上传 state 到服务器
  // 在线：POST /api/save { player, state }；离线/失败：写 localStorage（与 save.js 同一 key，loadGame 可直接读）
  function cloudSave(state) {
    return afterInit(function () {
      if (!online) {
        return Promise.resolve({ ok: localWrite(SAVE_KEY, state), offline: true });
      }
      return requestJson('POST', API_BASE + '/api/save', {
        player: getPlayerId(),
        state: state
      }).then(function (data) {
        if (data && data.ok) {
          // 服务器保存成功的同时，本地也留一份，双保险
          localWrite(SAVE_KEY, state);
          return { ok: true, offline: false };
        }
        online = false;
        return { ok: localWrite(SAVE_KEY, state), offline: true };
      });
    });
  }

  // 云读档：优先服务器存档，没有则回退本地
  // 返回 Promise<state|null>，直接可喂给游戏逻辑
  function cloudLoad() {
    return afterInit(function () {
      if (!online) {
        return Promise.resolve(localRead(SAVE_KEY, null));
      }
      return requestJson('GET', API_BASE + '/api/save?player=' + encodeURIComponent(getPlayerId()))
        .then(function (data) {
          if (data && data.state) {
            // 云端有档，同步一份到本地
            localWrite(SAVE_KEY, data.state);
            return data.state;
          }
          // 云端没档：可能是本次没传上去，回退本地
          return localRead(SAVE_KEY, null);
        });
    });
  }

  // ---------- 导出 ----------
  var api = {
    init: init,
    getRanking: getRanking,
    submitRanking: submitRanking,
    cloudSave: cloudSave,
    cloudLoad: cloudLoad,
    calcScore: calcScore,                      // 暴露给前端展示分数用
    getPlayerId: getPlayerId
  };

  // online 作为只读标志属性：外部可直接 if (CD_API.online) 判断，内部变化实时反映
  Object.defineProperty(api, 'online', {
    get: function () { return online; },
    enumerable: true
  });

  return api;
})();
