// Repro harness: boots the game, waits for the menu, then starts
// LevelEditorScene (same as clicking "LEVEL EDITOR / ADMIN"), and reports
// console messages, editor scene state, and a screenshot.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

// Stable software WebGL for the test window (avoids GPU-process flakiness in CI-like envs)
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

const root = path.join(__dirname, '..');

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(`${label}: TIMEOUT (renderer likely frozen)`), ms))
  ]);
}

const { ipcMain } = require('electron');
ipcMain.handle('app:load-data', async () => null);
ipcMain.handle('app:save-data', async () => ({ success: true }));
ipcMain.handle('app:toggle-fullscreen', async () => false);
ipcMain.handle('app:quit', async () => app.quit());

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    show: true,
    webPreferences: {
      preload: path.join(root, 'electron/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.webContents.on('console-message', (e, level, message, line, source) => {
    console.log(`[CONSOLE L${level}] ${message} (line ${line} of ${source})`);
  });
  win.webContents.on('render-process-gone', (e, details) => {
    console.log('[RENDERER GONE]', JSON.stringify(details));
  });

  await win.loadFile(path.join(root, 'src/index.html'));

  // Wait until MenuScene is active
  let state = 'waiting';
  for (let i = 0; i < 120; i++) {
    state = await withTimeout(win.webContents.executeJavaScript(`
      (() => {
        const g = window.__PHASER_GAME__;
        if (!g) return 'no-game';
        const st = g.scene.isActive('MenuScene');
        return (st) ? 'menu-active' : 'not-active';
      })()
    `), 30000, 'wait-menu');
    if (state === 'menu-active') break;
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log('[TEST] menu state:', state);
  if (state !== 'menu-active') {
    const diag = await withTimeout(win.webContents.executeJavaScript(`
      (() => {
        const g = window.__PHASER_GAME__;
        if (!g) return 'no game handle';
        return JSON.stringify({
          running: g.isRunning,
          menuActive: g.scene.isActive('MenuScene'),
          activeScenes: g.scene.getScenes().map(s => (s.scene.key || '?') + ':' + s.scene.status),
          containerHTML: document.getElementById('game-container').innerHTML.length
        });
      })()
    `), 10000, 'diag');
    console.log('[TEST] menu never became active; diag:', state, diag);
    try {
      const shot = await win.webContents.capturePage();
      fs.writeFileSync(path.join(__dirname, 'screenshot-menu.png'), shot.toPNG());
      console.log('[TEST] menu screenshot saved');
    } catch (e) {
      console.log('[TEST] menu screenshot failed:', e.message);
    }
    app.quit();
    setTimeout(() => process.exit(0), 3000);
    return;
  }
  await new Promise((r) => setTimeout(r, 500));

  console.log('[TEST] clicking LEVEL EDITOR / ADMIN');
  const res = await withTimeout(win.webContents.executeJavaScript(`
    (() => {
      const g = window.__PHASER_GAME__;
      try {
        g.scene.getScene('MenuScene').openLevelEditor();
        return 'started';
      } catch (e) {
        return 'error: ' + e.stack;
      }
    })()
  `), 30000, 'click-editor');
  console.log('[TEST] click result:', res);

  await new Promise((r) => setTimeout(r, 3000));

  // Simulate real mouse movement over the properties panel (where the
  // previously-broken interactive text/switch objects live), then click
  // the boss toggle, to prove the input system no longer throws / freezes.
  // Map game coords -> CSS coords (DPI-scaled display makes this non-trivial)
  const geom = await win.webContents.executeJavaScript(`
    (() => {
      const ed = window.__PHASER_GAME__.scene.getScene('LevelEditorScene');
      const c = document.querySelector('canvas');
      const r = c.getBoundingClientRect();
      return { left: r.left, top: r.top, zoom: c.clientWidth / ed.scale.width };
    })()
  `);
  const toCss = (gx, gy) => ({ x: geom.left + gx * geom.zoom, y: geom.top + gy * geom.zoom });
  console.log('[TEST] canvas geom:', JSON.stringify(geom));

  const moves = [
    { x: 1080, y: 112, name: 'title input row' },
    { x: 1080, y: 146, name: 'theme row' },
    { x: 1080, y: 180, name: 'player color row' },
    { x: 1152, y: 215, name: 'boss toggle' }
  ];
  for (const m of moves) {
    const c = toCss(m.x, m.y);
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y, buttons: [] });
    await new Promise((r) => setTimeout(r, 400));
    const over = await withTimeout(win.webContents.executeJavaScript(`
      JSON.stringify((window.__PHASER_GAME__.scene.getScene('LevelEditorScene').input._over[0] || []).map(o => o.type))
    `), 10000, 'over-check');
    console.log(`[TEST] moved pointer over ${m.name} OK, hovered objects: ${over}`);
  }
  const bossBefore = await win.webContents.executeJavaScript(
    `String(window.__PHASER_GAME__.scene.getScene('LevelEditorScene').currentLevelConfig.hasBoss)`
  );
  const tc = toCss(1152, 215);
  await win.webContents.sendInputEvent({ type: 'mouseDown', x: tc.x, y: tc.y, button: 'left', clickCount: 1 });
  await win.webContents.sendInputEvent({ type: 'mouseUp', x: tc.x, y: tc.y, button: 'left', clickCount: 1 });
  await new Promise((r) => setTimeout(r, 600));
  const bossAfter = await win.webContents.executeJavaScript(
    `String(window.__PHASER_GAME__.scene.getScene('LevelEditorScene').currentLevelConfig.hasBoss)`
  );
  console.log(`[TEST] boss toggle click: hasBoss ${bossBefore} -> ${bossAfter} (${bossBefore !== bossAfter ? 'TOGGLED OK' : 'NOT TOGGLED'})`);

  try {
    const probe = await withTimeout(win.webContents.executeJavaScript(`
      (() => {
        const ed = window.__PHASER_GAME__.scene.getScene('LevelEditorScene');
        const sw = ed.propPanel.bossToggle;
        const io = sw.input;
        let under = null;
        try {
          const fp = new Phaser.Input.Pointer(1152, 215, 99);
          under = ed.input.hitTestPointer(fp).map(o => o.type + (o === sw ? '(BOSS_SWITCH)' : ''));
        } catch (e) { under = 'hitTest err: ' + e.message; }
        return JSON.stringify({
          inList: (ed.input._list || []).includes(sw),
          hasInput: !!io,
          hitArea: io && io.hitArea ? { x: io.hitArea.x, y: io.hitArea.y, w: io.hitArea.width, h: io.hitArea.height } : null,
          hasCallback: io ? typeof io.hitAreaCallback : null,
          containerPos: { x: sw.x, y: sw.y },
          camScroll: { x: ed.cameras.main.scrollX, y: ed.cameras.main.scrollY },
          objectsUnderPoint: under,
          livePointer: (() => { const p = ed.input.manager.pointers[0]; return { x: p && p.x, y: p && p.y, worldX: p && p.worldX, worldY: p && p.worldY, pageX: p && p.pageX, pageY: p && p.pageY, clientX: p && p.clientX, clientY: p && p.clientY, canvasW: ed.scale.width, canvasH: ed.scale.height }; })(),
          canvasGeom: (() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, dpr: window.devicePixelRatio, clientW: c.clientWidth, clientH: c.clientHeight }; })(),
          cfgHasBoss: String(ed.currentLevelConfig.hasBoss),
          platforms: ed.currentLevelConfig.platforms.length
        });
      })()
    `), 10000, 'probe');
    console.log('[TEST] bossSwitch probe:', probe);
  } catch (e) {
    console.log('[TEST] probe failed:', e.message);
  }

  await new Promise((r) => setTimeout(r, 5000));

  const state2 = await withTimeout(win.webContents.executeJavaScript(`
    (() => {
      const g = window.__PHASER_GAME__;
      const st = g.scene.isActive('LevelEditorScene');
      const ed = g.scene.getScene('LevelEditorScene');
      const dl = (st && ed.sys.displayList) ? ed.sys.displayList.list.length : -1;
      return JSON.stringify({ editorActive: st, displayListCount: dl });
    })()
  `), 8000, 'post-click-state');
  console.log('[TEST] editor state:', state2);

  try {
    const shot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(__dirname, 'screenshot-editor.png'), shot.toPNG());
    console.log('[TEST] screenshot saved to tools/screenshot-editor.png');
  } catch (e) {
    console.log('[TEST] could not capture screenshot:', e.message);
  }

  app.quit();
  setTimeout(() => process.exit(0), 3000);
});
