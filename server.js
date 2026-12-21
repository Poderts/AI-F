// server.js —— "代码地下城" 后端服务
// 仅使用 Node.js 内置模块，无需 npm install
// 启动：node server.js （默认端口 3000，可用环境变量 PORT 覆盖）

var http = require('http');
var fs = require('fs');
var path = require('path');

var PORT = process.env.PORT || 3000;
var ROOT = __dirname;                    // 项目根目录，同时作为静态文件目录
var DATA_DIR = path.join(ROOT, 'data');  // 数据目录
var RANKING_FILE = path.join(DATA_DIR, 'ranking.json');
var SAVES_FILE = path.join(DATA_DIR, 'saves.json');
var MAX_BODY = 1024 * 1024; // 请求体最大 1MB

// ---------- 数据文件初始化：目录与 JSON 文件不存在时自动创建 ----------
function initDataFiles() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(RANKING_FILE)) {
    fs.writeFileSync(RANKING_FILE, '[]');
  }
  if (!fs.existsSync(SAVES_FILE)) {
    fs.writeFileSync(SAVES_FILE, '{}');
  }
}

// 读取 JSON 文件，损坏时重置为默认值
function readJson(file, defaultValue) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    fs.writeFileSync(file, JSON.stringify(defaultValue));
    return defaultValue;
  }
}

// 原子式写入（先写临时文件再重命名，避免写一半损坏）
function writeJson(file, data) {
  var tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

// 分数计算：胜利1000 + 层数×120 + 等级×40 + 击杀×10 + 回合速度奖励
// 回合越少奖励越高：max(0, 200 - turn)
function calcScore(entry) {
  var win = entry.win ? 1000 : 0;
  var floor = Number(entry.floor) || 0;
  var level = Number(entry.level) || 0;
  var kills = Number(entry.kills) || 0;
  var speed = Math.max(0, 200 - (Number(entry.turn) || 0));
  return win + floor * 120 + level * 40 + kills * 10 + speed;
}

// ---------- 通用响应 ----------
function sendJson(res, statusCode, data) {
  var body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}

// 读取并解析 POST 请求体（JSON）
function readBody(req, callback) {
  var chunks = [];
  var size = 0;
  req.on('data', function (chunk) {
    size += chunk.length;
    if (size > MAX_BODY) {
      req.destroy();
      callback(new Error('body too large'));
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', function () {
    try {
      callback(null, JSON.parse(Buffer.concat(chunks).toString('utf8')));
    } catch (e) {
      callback(e);
    }
  });
  req.on('error', function (err) {
    callback(err);
  });
}

// ---------- API 处理 ----------

// GET /api/health
function handleHealth(req, res) {
  sendJson(res, 200, { status: 'ok', time: new Date().toISOString() });
}

// GET /api/ranking —— 按分数降序取前 20
function handleGetRanking(req, res) {
  var list = readJson(RANKING_FILE, []);
  list.sort(function (a, b) { return b.score - a.score; });
  sendJson(res, 200, { ranking: list.slice(0, 20) });
}

// POST /api/ranking —— 提交一条战绩并计算分数
function handlePostRanking(req, res) {
  readBody(req, function (err, body) {
    if (err || !body || typeof body !== 'object') {
      sendJson(res, 400, { error: 'invalid JSON body' });
      return;
    }
    var entry = {
      name: String(body.name || '无名勇者').slice(0, 20),
      cls: body.cls ? String(body.cls).slice(0, 10) : '',
      win: !!body.win,
      floor: Number(body.floor) || 0,
      level: Number(body.level) || 0,
      kills: Number(body.kills) || 0,
      turn: Number(body.turn) || 0,
      score: calcScore(body),
      time: new Date().toISOString()
    };
    var list = readJson(RANKING_FILE, []);
    list.push(entry);
    writeJson(RANKING_FILE, list);
    list.sort(function (a, b) { return b.score - a.score; });
    sendJson(res, 200, {
      ok: true,
      entry: entry,
      rank: list.findIndex(function (e) { return e === entry; }) + 1,
      top20: list.slice(0, 20)
    });
  });
}

// GET /api/save?player=xxx —— 读取存档
// POST /api/save —— body: { player: 'xxx', state: {...} } 保存存档
function handleSave(req, res) {
  if (req.method === 'GET') {
    var player = new URL(req.url, 'http://localhost').searchParams.get('player');
    var saves = readJson(SAVES_FILE, {});
    if (!player) {
      // 不带 player 参数时返回所有存档的键名列表
      sendJson(res, 200, { players: Object.keys(saves) });
      return;
    }
    var state = saves[player];
    sendJson(res, 200, { player: player, state: state || null });
  } else if (req.method === 'POST') {
    readBody(req, function (err, body) {
      if (err || !body || !body.player || !body.state) {
        sendJson(res, 400, { error: 'invalid body, need { player, state }' });
        return;
      }
      var saves = readJson(SAVES_FILE, {});
      saves[String(body.player).slice(0, 20)] = body.state;
      writeJson(SAVES_FILE, saves);
      sendJson(res, 200, { ok: true, player: body.player });
    });
  } else {
    sendJson(res, 405, { error: 'method not allowed' });
  }
}

// ---------- 静态文件服务 ----------
var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

function serveStatic(req, res, pathname) {
  if (pathname === '/') pathname = '/index.html';
  var filePath = path.normalize(path.join(ROOT, pathname));
  // 防目录穿越：必须仍在项目根目录内
  if (filePath.indexOf(ROOT) !== 0) {
    sendJson(res, 403, { error: 'forbidden' });
    return;
  }
  fs.readFile(filePath, function (err, content) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    var ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(content);
  });
}

// ---------- 路由分发 ----------
var server = http.createServer(function (req, res) {
  var pathname = new URL(req.url, 'http://localhost').pathname;

  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400'
    });
    res.end();
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    handleHealth(req, res);
  } else if (pathname === '/api/ranking' && req.method === 'GET') {
    handleGetRanking(req, res);
  } else if (pathname === '/api/ranking' && req.method === 'POST') {
    handlePostRanking(req, res);
  } else if (pathname === '/api/save' && (req.method === 'GET' || req.method === 'POST')) {
    handleSave(req, res);
  } else if (pathname.indexOf('/api/') === 0) {
    sendJson(res, 404, { error: 'api not found' });
  } else {
    serveStatic(req, res, decodeURIComponent(pathname));
  }
});

initDataFiles();
server.listen(PORT, function () {
  console.log('代码地下城服务器已启动: http://localhost:' + PORT);
});
