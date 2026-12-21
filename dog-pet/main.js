// 了了的狗狗 —— 水彩小狗桌宠（主进程）
const { app, BrowserWindow, screen, ipcMain, Menu, Tray, powerMonitor, nativeImage } = require('electron');

// 小错误只记日志，不弹英文报错框（弹框会让狗狗卡住不动）
process.on('uncaughtException', (e) => {
  try { require('fs').appendFileSync(require('path').join(app.getPath('userData'), 'error.log'), `${new Date().toISOString()} ${e && e.stack || e}\n`); } catch {}
});
const path = require('path');
const fs = require('fs');

const BASE = 260;                 // 页面按 260×260 排版，整体再按 zoom 放大
let zoom = 1.3;                  // 默认 1.3 倍，右键菜单「大小」可改
let W = BASE * zoom, H = BASE * zoom;
function setSizeVars(z) { zoom = z; W = Math.round(BASE * z); H = Math.round(BASE * z); }
let win = null;
let tray = null;
let ignoring = true;
let drag = null;
let quiet = false;
let remind = true;                                  // 提醒喝水、起来走走（很少提醒）
let sound = { on: true, vol: 0.3 };                 // 叫声：默认开、中等音量
function setSound(p) { sound = Object.assign({}, sound, p); saveState({ sound }); }
// 陪伴天数：从第一次养它那天算起（老用户用 state.json 创建的日子）
let since = null;
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
function companionDays() {
  if (!since) return 1;
  const [y, m, d] = since.split('-').map(Number);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.max(1, Math.round((t - new Date(y, m - 1, d)) / 86400000) + 1);
}

const statePath = () => path.join(app.getPath('userData'), 'state.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch { return {}; }
}
function saveState(patch) {
  const s = Object.assign(loadState(), patch);
  if ('x' in patch) s.zoom = zoom;   // 位置总是和当时的大小一起记
  try { fs.mkdirSync(path.dirname(statePath()), { recursive: true }); fs.writeFileSync(statePath(), JSON.stringify(s)); } catch {}
}

function dogsDir() { return path.join(__dirname, 'dogs'); }
function listDogs() {
  try {
    return fs.readdirSync(dogsDir()).filter((d) => fs.existsSync(path.join(dogsDir(), d, 'dog.json'))).sort();
  } catch { return []; }
}
// 每天一只：按“从 2026-01-01 起第几天”轮换；手动换过的当天保持
function todaysDog() {
  const dogs = listDogs();
  if (!dogs.length) return null;
  const st = loadState();
  const today = new Date().toDateString();
  if (st.pickedDay === today && dogs.includes(st.pickedDog)) return st.pickedDog;
  const order = Array.isArray(st.order) ? st.order.filter((d) => dogs.includes(d)) : [];
  const list = order.length ? order : dogs;
  const day = Math.floor((Date.now() - new Date(2026, 0, 1).getTime()) / 86400000);
  return list[day % list.length];
}

function sendDog(name) {
  if (!win || !name) return;
  const dir = path.join(dogsDir(), name);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'dog.json'), 'utf8'));
  // 叫声表可以单独放在 sounds/sounds.json（由 tools/做叫声.sh 生成），这样 dog.json 不用改
  if (!meta.sounds) {
    try { meta.sounds = JSON.parse(fs.readFileSync(path.join(dir, 'sounds', 'sounds.json'), 'utf8')); } catch {}
  }
  win.webContents.send('dog', { id: name, dir: 'dogs/' + name, meta });
}

function createWindow() {
  const st = loadState();
  if (st.sound) sound = Object.assign(sound, st.sound);
  if (typeof st.remind === 'boolean') remind = st.remind;
  since = st.since;
  if (!since) {
    let born = new Date();
    try { born = fs.statSync(statePath()).birthtime; } catch {}
    since = dayKey(born); saveState({ since });
  }
  const oldZoom = Number.isFinite(st.zoom) ? st.zoom : 1;   // 老版本存的位置是 1 倍大小
  setSizeVars(Number.isFinite(st.zoom) ? st.zoom : zoom);
  const wa = screen.getPrimaryDisplay().workArea;
  const oldSide = Math.round(BASE * oldZoom);
  let x = Number.isFinite(st.x) ? st.x + Math.round((oldSide - W) / 2) : wa.x + wa.width - W - 40;
  let y = Number.isFinite(st.y) ? st.y + (oldSide - H) : wa.y + wa.height - H;
  y = Math.min(y, wa.y + wa.height - H);
  x = Math.max(wa.x - Math.round(W * 0.25), Math.min(x, wa.x + wa.width - Math.round(W * 0.75)));
  win = new BrowserWindow({
    width: W, height: H, x, y,
    transparent: true, frame: false, resizable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, focusable: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setPosition(Math.round(x) || 0, Math.round(y) || 0);   // 贴着屏幕边时，系统建窗会往里挪，这里再放回原处
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => { win.webContents.setZoomFactor(zoom); sendDog(todaysDog()); lastTick = ''; });

  // 鼠标位置 & 空闲时间，每秒 30 次
  let tickN = 0, lastTick = '';
  setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    // 省电：鼠标离狗狗很远时，每秒只报 10 次
    const far = p.x < b.x - 300 || p.x > b.x + b.width + 300 || p.y < b.y - 300 || p.y > b.y + b.height + 300;
    if (far && !drag && (tickN++ % 3) !== 0) return;
    if (drag) {
      win.setPosition(Math.round(p.x - drag.dx) || 0, Math.round(p.y - drag.dy) || 0);
    }
    const msg = {
      x: (p.x - b.x) / zoom, y: (p.y - b.y) / zoom, w: b.width / zoom, h: b.height / zoom,
      idle: powerMonitor.getSystemIdleTime(), quiet, edge, sound, remind,
      hour: new Date().getHours(), minute: new Date().getMinutes(), days: companionDays(),
    };
    const key = JSON.stringify(msg);
    if (key !== lastTick) { lastTick = key; win.webContents.send('tick', msg); }   // 没变化就不发
  }, 33);

  // 每分钟看一下是不是换天了
  let lastDay = new Date().toDateString();
  setInterval(() => {
    const d = new Date().toDateString();
    if (d !== lastDay) { lastDay = d; sendDog(todaysDog()); }
  }, 60000);
}

function buildMenu() {
  const dogs = listDogs();
  const cur = todaysDog();
  return Menu.buildFromTemplate([
    { label: `柴柴陪你的第 ${companionDays()} 天`, enabled: false },
    { type: 'separator' },
    ...(dogs.length > 1 ? [{ label: '换一只狗狗', submenu: dogs.map((d) => {
      let name = d;
      try { name = JSON.parse(fs.readFileSync(path.join(dogsDir(), d, 'dog.json'), 'utf8')).name || d; } catch {}
      return { label: name, type: 'radio', checked: d === cur, click: () => {
        saveState({ pickedDay: new Date().toDateString(), pickedDog: d }); sendDog(d);
      } };
    }) }] : []),
    { label: '喂零食 🦴', click: () => win && win.webContents.send('cmd', 'treat') },
    { label: '丢球给它 🎾', click: () => win && win.webContents.send('cmd', 'fetch') },
    { label: '专注陪伴', submenu: [
      ...[25, 45, 60].map((m) => ({ label: `${m} 分钟`, click: () => win && win.webContents.send('cmd', 'focus:' + m) })),
      { type: 'separator' },
      { label: '结束专注', click: () => win && win.webContents.send('cmd', 'focus-stop') },
    ] },
    { type: 'separator' },
    { label: '声音', submenu: [
      { label: '出声', type: 'checkbox', checked: sound.on, click: (m) => setSound({ on: m.checked }) },
      { type: 'separator' },
      ...[[0.15, '小声'], [0.3, '中等'], [0.55, '大声']].map(([v, n]) => ({
        label: n, type: 'radio', checked: Math.abs(sound.vol - v) < 0.01, click: () => setSound({ vol: v }),
      })),
    ] },
    { label: '提醒我喝水、起来走走', type: 'checkbox', checked: remind, click: (m) => { remind = m.checked; saveState({ remind }); } },
    { label: '安静模式（不主动撒娇）', type: 'checkbox', checked: quiet, click: (m) => { quiet = m.checked; } },
    { label: '开机自动出现', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { label: '大小', submenu: [[1, '小'], [1.3, '中'], [1.5, '大'], [1.8, '特大']].map(([z, name]) => ({
      label: name, type: 'radio', checked: Math.abs(z - zoom) < 0.01, click: () => resizeDog(z),
    })) },
    { label: '回到右下角', click: () => {
      const wa = screen.getPrimaryDisplay().workArea;
      win.setPosition(wa.x + wa.width - W - 40, wa.y + wa.height - H); saveState({ x: undefined, y: undefined });
    } },
    { type: 'separator' },
    { label: '让狗狗先回窝（退出）', click: () => app.quit() },
  ]);
}

ipcMain.on('mouse-over-dog', (_e, over) => {
  if (!win || drag) return;
  if (over && ignoring) { win.setIgnoreMouseEvents(false); ignoring = false; }
  else if (!over && !ignoring) { win.setIgnoreMouseEvents(true, { forward: true }); ignoring = true; }
});
ipcMain.on('drag-start', () => {
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  drag = { dx: p.x - b.x, dy: p.y - b.y };
});
ipcMain.on('drag-end', () => {
  drag = null;
  const b = win.getBounds();
  saveState({ x: b.x, y: b.y });
});
// 换大小：底边中点不动
function resizeDog(z) {
  const b = win.getBounds();
  const cx = b.x + b.width / 2, bottom = b.y + b.height;
  setSizeVars(z);
  win.setResizable(true);
  win.setBounds({ x: Math.round(cx - W / 2), y: Math.round(bottom - H), width: W, height: H });
  win.setResizable(false);
  win.webContents.setZoomFactor(z);
  saveState({ zoom: z, x: Math.round(cx - W / 2), y: Math.round(bottom - H) });
}

// 狗狗自己溜达：横向挪窗口，碰到屏幕边就告诉页面
let edge = 0, saveTimer = null, moveRem = 0;   // moveRem：取整剩下的小数，攒着下次用，来回跑不跑偏
ipcMain.on('move-by', (_e, dx) => {
  if (!win || drag || !Number.isFinite(dx)) return;
  const b = win.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const minX = wa.x - Math.round(W * 0.25), maxX = wa.x + wa.width - Math.round(W * 0.75);
  const want = b.x + dx * zoom + moveRem;
  let nx = Math.round(want) || 0; moveRem = want - nx;   // || 0：-0 会让 setPosition 报错弹框、整只狗卡死
  edge = 0;
  if (nx <= minX) { nx = minX; edge = -1; moveRem = 0; }
  if (nx >= maxX) { nx = maxX; edge = 1; moveRem = 0; }
  if (nx !== b.x) win.setPosition(nx, b.y);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { const c = win.getBounds(); saveState({ x: c.x, y: c.y }); }, 1500);
});
ipcMain.on('context-menu', () => buildMenu().popup({ window: win }));

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  const st = loadState();
  createWindow();
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'trayTemplate.png'));
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
    if (icon.isEmpty()) tray.setTitle('🐶');
    tray.setToolTip('了了的狗狗');
    tray.on('click', () => tray.popUpContextMenu(buildMenu()));
    tray.on('right-click', () => tray.popUpContextMenu(buildMenu()));
  } catch {}
});

app.on('window-all-closed', () => app.quit());
if (!app.requestSingleInstanceLock()) app.quit();
