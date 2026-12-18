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
// Phaser 3.88's DisplayList.shutdown() destroys every entry with `list[i].destroy()`
// and crashes ("Cannot read properties of undefined (reading 'destroy')") when a
// stale/undefined entry is present. The crash aborts the whole scene shutdown,
// breaking the SceneManager and leaving a BLANK SCREEN on level restarts.
// The patch below makes shutdown null-safe (and reports any corruption found).
// It must run BEFORE the first scene boots.
// ---------------------------------------------------------------------------
function installPhaserNullSafetyPatches() {
  try {
    const DLProto = Phaser.GameObjects.DisplayList.prototype;
    const origShutdown = DLProto.shutdown;
    DLProto.shutdown = function () {
      const list = this.list;
      // 1) Scrub any falsy entries so the stock shutdown loop cannot read `undefined`
      for (let i = 0; i < list.length; i++) {
        if (!list[i]) {
          list.splice(i, 1);
          i--;
        }
      }
      // 2) Run the stock shutdown; if it still fails, finish the cleanup ourselves
      //    so the SceneManager can proceed (this is what prevents the blank screen)
      try {
        return origShutdown.call(this);
      } catch (err) {
        console.log(`[PHASER-GUARD] shutdown recovery in scene "${this.scene ? this.scene.sys.settings.key : '?'}": ${err.message}`);
        const cur = this.list;
        for (let i = cur.length - 1; i >= 0; i--) {
          if (cur[i] && cur[i].destroy) {
            try { cur[i].destroy(true); } catch (e) { /* already half-destroyed */ }
          }
        }
        cur.length = 0;
        try { this.events.off(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this); } catch (e) {}
      }
    };

    // Group.clear() has the same unguarded pattern (gameObject.off / destroy on
    // potentially undefined children) and is used by boss fireballs etc.
    const GroupProto = Phaser.GameObjects.Group.prototype;
    const origClear = GroupProto.clear;
    GroupProto.clear = function (removeFromScene, destroyChild) {
      const children = this.children;
      for (let i = children.size - 1; i >= 0; i--) {
        if (!children.entries[i]) {
          console.warn(`[PHASER-GUARD] removed corrupt group child at index ${i}`);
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

