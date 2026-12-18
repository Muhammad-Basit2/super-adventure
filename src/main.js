import { BootScene } from './scenes/BootScene.js';
import { PreloadScene } from './scenes/PreloadScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { LevelSelectScene } from './scenes/LevelSelectScene.js';
import { GameScene } from './scenes/GameScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { GameOverScene } from './scenes/GameOverScene.js';
import { VictoryScene } from './scenes/VictoryScene.js';
import { SettingsScene } from './scenes/SettingsScene.js';
import { HowToPlayScene } from './scenes/HowToPlayScene.js';
import { LevelEditorScene } from './scenes/LevelEditorScene.js';

const config = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: 1280,
  height: 720,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { y: 1200 },
      debug: false
    }
  },
  scene: [
    BootScene,
    PreloadScene,
    MenuScene,
    LevelSelectScene,
    GameScene,
    PauseScene,
    GameOverScene,
    VictoryScene,
    SettingsScene,
    HowToPlayScene,
    LevelEditorScene
  ]
};

// ---------------------------------------------------------------------------
// Phaser compatibility guard
// Phaser 3.88's DisplayList.shutdown() destroys the list with a fixed-index
// loop:  `for (var t = this.list, e = t.length; e--;) t[e].destroy(true)`.
// When one object's destroy() re-entrantly removes OTHER objects from the same
// display list (e.g. a custom entity destroying its own overlay/child that is
// also in the list, or a Container destroying its children), the array splices
// and the fixed counter desynchronizes, reading `t[e]` past the new end ->
// "Cannot read properties of undefined (reading 'destroy')". That aborts the
// whole scene shutdown, breaks the SceneManager, and produces a BLANK SCREEN on
// level restarts (TRY AGAIN / NEXT LEVEL / editor test-play).
//
// The replacement below is re-entrant safe: it always destroys the CURRENT last
// element and re-reads the length each pass, so any mid-loop splice simply
// shortens the list and the next iteration targets the new tail. It must be
// installed BEFORE the first scene boots (main.js, before `new Phaser.Game`).
// ---------------------------------------------------------------------------
function installPhaserNullSafetyPatches() {
  try {
    const DLProto = Phaser.GameObjects.DisplayList.prototype;
    DLProto.shutdown = function () {
      const list = this.list;
      while (list.length > 0) {
        const i = list.length - 1;
        const obj = list[i];
        if (!obj || typeof obj.destroy !== 'function') {
          // Stale/undefined slot: just drop it and keep going.
          list.length = i;
          continue;
        }
        try {
          obj.destroy(true); // normally self-removes from the display list
        } catch (err) {
          // Object was already partially destroyed or its destroy side-effect
          // touched something stale - ignore so the rest of the list still
          // shuts down cleanly instead of freezing the scene manager.
        }
        // If the object did not remove itself (already detached), drop it now.
        if (list[i] === obj) {
          list.splice(i, 1);
        }
      }
      try {
        this.events.off(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
      } catch (e) { /* scene may already be torn down */ }
    };

    // Group.clear() has the same unguarded pattern (gameObject.off / destroy on
    // potentially undefined children) and is used by boss fireballs etc.
    const GroupProto = Phaser.GameObjects.Group.prototype;
    const origClear = GroupProto.clear;
    GroupProto.clear = function (removeFromScene, destroyChild) {
      const children = this.children;
      for (let i = children.size - 1; i >= 0; i--) {
        if (!children.entries[i]) {
          children.entries.splice(i, 1);
          children.size = children.entries.length;
        }
      }
      return origClear.call(this, removeFromScene, destroyChild);
    };
  } catch (err) {
    console.warn('[PHASER-GUARD] failed to install null-safety patches:', err);
  }
}

window.addEventListener('load', () => {
  installPhaserNullSafetyPatches();
  const game = new Phaser.Game(config);
  window.__PHASER_GAME__ = game; // debug handle
});

