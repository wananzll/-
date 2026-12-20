// 了了的狗狗 —— 水彩小狗桌宠（主进程）
const { app, BrowserWindow, screen, ipcMain, Menu, Tray, powerMonitor, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const W = 260, H = 260;
let win = null;
let tray = null;
let ignoring = true;
let drag = null;
let quiet = false;

const statePath = () => path.join(app.getPath('userData'), 'state.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch { return {}; }
}
function saveState(patch) {
  const s = Object.assign(loadState(), patch);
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
  win.webContents.send('dog', { id: name, dir: 'dogs/' + name, meta });
}

function createWindow() {
  const st = loadState();
  const wa = screen.getPrimaryDisplay().workArea;
  const x = Number.isFinite(st.x) ? st.x : wa.x + wa.width - W - 40;
  const y = Number.isFinite(st.y) ? st.y : wa.y + wa.height - H;
  win = new BrowserWindow({
    width: W, height: H, x, y,
    transparent: true, frame: false, resizable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, focusable: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => sendDog(todaysDog()));

  // 鼠标位置 & 空闲时间，每秒 30 次
  setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    if (drag) {
      win.setPosition(Math.round(p.x - drag.dx), Math.round(p.y - drag.dy));
    }
    win.webContents.send('tick', {
      x: p.x - b.x, y: p.y - b.y, w: b.width, h: b.height,
      idle: powerMonitor.getSystemIdleTime(), quiet, edge,
      hour: new Date().getHours(), minute: new Date().getMinutes(),
    });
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
    { label: '换一只狗狗', submenu: dogs.map((d) => {
      let name = d;
      try { name = JSON.parse(fs.readFileSync(path.join(dogsDir(), d, 'dog.json'), 'utf8')).name || d; } catch {}
      return { label: name, type: 'radio', checked: d === cur, click: () => {
        saveState({ pickedDay: new Date().toDateString(), pickedDog: d }); sendDog(d);
      } };
    }) },
    { label: '安静模式（不主动撒娇）', type: 'checkbox', checked: quiet, click: (m) => { quiet = m.checked; } },
    { label: '开机自动出现', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) },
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
// 狗狗自己溜达：横向挪窗口，碰到屏幕边就告诉页面
let edge = 0, saveTimer = null;
ipcMain.on('move-by', (_e, dx) => {
  if (!win || drag || !Number.isFinite(dx)) return;
  const b = win.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const minX = wa.x - Math.round(W * 0.25), maxX = wa.x + wa.width - Math.round(W * 0.75);
  let nx = Math.round(b.x + dx);
  edge = 0;
  if (nx <= minX) { nx = minX; edge = -1; }
  if (nx >= maxX) { nx = maxX; edge = 1; }
  if (nx !== b.x) win.setPosition(nx, b.y);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { const c = win.getBounds(); saveState({ x: c.x, y: c.y }); }, 1500);
});
ipcMain.on('context-menu', () => buildMenu().popup({ window: win }));

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  const st = loadState();
  if (!st.loginSet) { app.setLoginItemSettings({ openAtLogin: true }); saveState({ loginSet: true }); }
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
