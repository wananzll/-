const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dogHost', {
  onTick: (fn) => ipcRenderer.on('tick', (_e, d) => fn(d)),
  onDog: (fn) => ipcRenderer.on('dog', (_e, d) => fn(d)),
  overDog: (b) => ipcRenderer.send('mouse-over-dog', b),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  menu: () => ipcRenderer.send('context-menu'),
  moveBy: (dx) => ipcRenderer.send('move-by', dx),
  onCmd: (fn) => ipcRenderer.on('cmd', (_e, c) => fn(c)),
});
