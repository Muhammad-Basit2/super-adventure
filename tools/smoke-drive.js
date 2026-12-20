// Dev smoke-test driver (NOT referenced by the app).
// To use: temporarily add  <script type="module" src="tools/smoke-drive.js"></script>  to src/index.html
// (adjust the path for your launch location), then launch the game normally.
// It waits for preload to finish, auto-plays Level 1 (right + jump), then Level 5,
// and writes the results to localStorage['SA_SMOKE_LOG'] / console.
// NOTE: when the Electron window is hidden (rAF frozen), it pumps the Phaser loop manually.
(function () {
  let diagCount = 0;
  const poll = () => {
    const g = window.__PHASER_GAME__;
    if (g && g.textures && g.textures.exists('tiles') && g.anims.get('enemy_bee_fly')) {
      window.localStorage.setItem('SA_SMOKE_LOG', 'started');
      drive(g);
      return;
    }
    if (diagCount < 8 && g) {
      diagCount++;
      const all = g.scene.getScenes(false);
      const dump = all.map(s => s.constructor.name + ':' + (s.status !== undefined ? s.status : '?')).join(' ');
      const pre = g.scene.getScene('PreloadScene');
      console.log('[SMOKE-DIAG] #' + diagCount + ' tiles=' + g.textures.exists('tiles') +
        ' beeAnim=' + !!g.anims.get('enemy_bee_fly') + ' preSys=' + (pre ? pre.sys.getStatus() : 'null') +
        ' vis=' + document.visibilityState + ' focus=' + document.hasFocus() +
        ' loopRunning=' + g.loop.running + ' scenes=' + dump);
    }
    // If the window is hidden, rAF is frozen — pump the Phaser loop manually
    if (g && document.visibilityState === 'hidden' && g.loop && g.loop.running) {
      try { g.loop.tick(); } catch (e) { /* pump may race the real ticker */ }
    }
    setTimeout(poll, 400);
  };

  function drive(g) {
    const log = [];
    const sceneOf = () => g.scene.getScene('GameScene');
    g.scene.start('GameScene', { levelNumber: 1 });
    setTimeout(() => { const s = sceneOf(); if (s && s.keys) s.keys.D.isDown = true; }, 1500);
    setTimeout(() => { const s = sceneOf(); if (s && s.keys) s.keys.SPACE.isDown = true; }, 3500);
    setTimeout(() => {
      const s = sceneOf();
      if (s && s.keys) { s.keys.D.isDown = false; s.keys.SPACE.isDown = false; }
      log.push('L1: ' + (s ? JSON.stringify({ hp: s.hp, lives: s.lives, player: !!s.player, enemies: s.enemiesGroup ? s.enemiesGroup.countActive() : -1 }) : 'scene gone'));
      g.scene.start('GameScene', { levelNumber: 5 });
    }, 14000);
    setTimeout(() => {
      const s = sceneOf();
      log.push('L5: ' + (s ? JSON.stringify({ hp: s.hp, lives: s.lives, player: !!s.player, enemies: s.enemiesGroup ? s.enemiesGroup.countActive() : -1, boss: !!s.boss }) : 'scene gone'));
      localStorage.setItem('SA_SMOKE_LOG', JSON.stringify(log));
      console.log('[SMOKE] drive complete:', log.join(' | '));
    }, 26000);
  }
  setTimeout(poll, 500);
})();
