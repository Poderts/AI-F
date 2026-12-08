// 存档模块：使�?localStorage
var SAVE_KEY = 'code_dungeon_save_v3';

// 保存游戏状�?
function saveGame(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (e) {
    console.log('存档失败', e);
  }
}

// 读取存档，没有则返回 null
function loadGame() {
  try {
    var s = localStorage.getItem(SAVE_KEY);
    return s ? JSON.parse(s) : null;
  } catch (e) {
    return null;
  }
}

// 是否有存�?
function hasSave() {
  return loadGame() !== null;
}

// 清除存档
function clearSave() {
  localStorage.removeItem(SAVE_KEY);
}
