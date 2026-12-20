import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { Collectible } from '../entities/Collectible.js';
import { MovingPlatform } from '../entities/MovingPlatform.js';
import { SpecialPlatform } from '../entities/SpecialPlatform.js';
import { Boss } from '../entities/Boss.js';
import { GameHUD } from '../systems/GameHUD.js';
import { LEVEL_DEFINITIONS } from '../levels/LevelData.js';
import { audioManager } from '../systems/AudioManager.js';
import { saveManager } from '../systems/SaveManager.js';

export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  init(data) {
    const custom = data.customLevelConfig;
    this.isCustomLevel = !!custom;
    this.customLevelConfig = custom;
    this.levelNumber = data.levelNumber || (this.isCustomLevel ? 'CUSTOM' : 1);
    this.levelConfig = this.isCustomLevel ? { ...custom } : (LEVEL_DEFINITIONS[this.levelNumber] || LEVEL_DEFINITIONS[1]);
    this.sanitizeLevelConfig(this.levelConfig);
    this.lives = data.lives !== undefined ? data.lives : 3;
    this.score = data.score !== undefined ? data.score : 0;
    this.coins = data.coins !== undefined ? data.coins : 0;
    this.hp = 100;
    this.checkpointReached = false;
    this.isLevelTransitioning = false;
  }

  // Guarantees every field GameScene depends on exists (custom/editor levels can be incomplete)
  sanitizeLevelConfig(cfg) {
    const fallback = LEVEL_DEFINITIONS[1];
    const num = (v, d) => (Number.isFinite(v) ? v : d);
    cfg.levelWidth = num(cfg.levelWidth, 3200);
    cfg.levelHeight = num(cfg.levelHeight, 900);
    cfg.tilePrefix = cfg.tilePrefix || fallback.tilePrefix;
    cfg.bgKey = cfg.bgKey || fallback.bgKey;
    cfg.theme = cfg.theme || fallback.theme;
    cfg.playerColor = cfg.playerColor || fallback.playerColor;
    cfg.title = cfg.title || 'Custom Level';
    if (!cfg.spawn || !Number.isFinite(cfg.spawn.x) || !Number.isFinite(cfg.spawn.y)) {
      cfg.spawn = { x: 120, y: 700 };
    }
    if (!cfg.exit || !Number.isFinite(cfg.exit.x) || !Number.isFinite(cfg.exit.y)) {
      cfg.exit = { x: cfg.levelWidth - 200, y: 700 };
    }
    if (!cfg.checkpoint || !Number.isFinite(cfg.checkpoint.x) || !Number.isFinite(cfg.checkpoint.y)) {
      cfg.checkpoint = null;
    }
    ['platforms', 'spikes', 'enemies', 'collectibles', 'specialPlatforms', 'movingPlatforms'].forEach(k => {
      if (!Array.isArray(cfg[k])) cfg[k] = [];
    });
    if (!Array.isArray(cfg.platforms) || cfg.platforms.length === 0) {
      cfg.platforms = [{ x: 0, y: 768, w: cfg.levelWidth, h: 132 }];
    }
    cfg.platforms.forEach(p => {
      p.x = num(p.x, 0);
      p.y = num(p.y, 768);
      p.w = num(p.w, 128);
      p.h = num(p.h, 48);
    });
    if (cfg.hasBoss && (!cfg.bossSpawn || !Number.isFinite(cfg.bossSpawn.x))) {
      cfg.bossSpawn = { x: cfg.levelWidth - 200, y: 680 };
    }
  }

  create() {
    try {
      this.createGameWorld();
    } catch (err) {
      console.error('GameScene.create failed:', err);
      this.showCrashOverlay(err);
      return;
    }
  }

  createGameWorld() {
    const config = this.levelConfig;
    this.physics.world.setBounds(0, 0, config.levelWidth, config.levelHeight);
    this.isLevelTransitioning = false;

    audioManager.init(this);
    audioManager.startBgm(config.theme);

    this.createBackgrounds(config);
    this.createLevelGeometry(config);

    const spawnX = this.checkpointReached ? config.checkpoint.x : config.spawn.x;
    const spawnY = this.checkpointReached ? config.checkpoint.y : config.spawn.y;
    this.player = new Player(this, spawnX, spawnY, config.playerColor);

    this.createInteractiveObjects(config);
    this.createEnemies(config);
    this.createCollectibles(config);
    this.setupCollisions();
    this.setupCamera(config);
    this.setupInput();

    this.hud = new GameHUD(this);
    this.updateHUD();

    this.cameras.main.fadeIn(400, 0, 0, 0);
  }

  showCrashOverlay(err) {
    // Last-resort visual so a broken level never leaves a blank black screen
    const { width, height } = this.scale;
    this.physics.world.clear();
    this.add.rectangle(width / 2, height / 2, width, height, 0x0c0f17).setScrollFactor(0).setDepth(9999);
    this.add.text(width / 2, height / 2 - 40, '⚠ LEVEL FAILED TO LOAD', {
      fontFamily: 'Segoe UI, sans-serif', fontSize: '30px', fontStyle: 'bold', color: '#ff4d6d'
    }).setOrigin(0.5).setScrollFactor(0).setDepth(9999);
    this.add.text(width / 2, height / 2 + 10, String((err && err.message) || err), {
      fontFamily: 'Segoe UI, sans-serif', fontSize: '16px', color: '#a0aec0',
      wordWrap: { width: width - 200 }, align: 'center'
    }).setOrigin(0.5).setScrollFactor(0).setDepth(9999);
    this.add.text(width / 2, height - 50, 'Press ENTER to return to menu', {
      fontFamily: 'Segoe UI, sans-serif', fontSize: '18px', color: '#ffffff'
    }).setOrigin(0.5).setScrollFactor(0).setDepth(9999);

    this.input.keyboard.once('keydown-ENTER', () => this.scene.start('MenuScene'));
    this.time.delayedCall(8000, () => this.scene.start('MenuScene'));
  }

  createBackgrounds(config) {
    const count = Math.ceil(config.levelWidth / 256) + 2;
    for (let i = 0; i < count; i++) {
      const bg = this.add.image(i * 256, config.levelHeight - 128, 'backgrounds', config.bgKey);
      bg.setOrigin(0, 1);
      bg.setDisplaySize(256, config.levelHeight);
      bg.setScrollFactor(0.25);
      bg.setDepth(-10);

      if (config.cloudKey) {
        const cloud = this.add.image(i * 256, 120, 'backgrounds', config.cloudKey);
        cloud.setOrigin(0, 0);
        cloud.setScrollFactor(0.4);
        cloud.setDepth(-8);
        cloud.setAlpha(0.65);
      }
    }
  }

  createLevelGeometry(config) {
    this.platforms = this.physics.add.staticGroup();
    this.spikes = this.physics.add.staticGroup();
    this.movingPlatformsGroup = this.physics.add.group();

    const prefix = config.tilePrefix || 'terrain_grass';

    config.platforms.forEach(plat => {
      const tileWidth = 64;
      const countX = Math.ceil(plat.w / tileWidth);
      for (let i = 0; i < countX; i++) {
        const posX = plat.x + i * tileWidth;
        let frame = `${prefix}_horizontal_middle`;
        if (i === 0) frame = `${prefix}_horizontal_left`;
        else if (i === countX - 1) frame = `${prefix}_horizontal_right`;

        const tile = this.platforms.create(posX + 32, plat.y + 24, 'tiles', frame);
        tile.body.setSize(64, 48);
        tile.body.setOffset(0, 0);
        tile.refreshBody();

        if (plat.h > 48) {
          const rows = Math.ceil((plat.h - 48) / 64);
          for (let r = 1; r <= rows; r++) {
            const fillTile = this.add.image(posX + 32, plat.y + 24 + r * 64, 'tiles', `${prefix}_block_center`);
            fillTile.setDepth(-1);
          }
        }
      }
    });

    if (config.movingPlatforms) {
      config.movingPlatforms.forEach(mp => {
        const platform = new MovingPlatform(this, mp.x, mp.y, `${prefix}_horizontal_middle`, mp);
        this.movingPlatformsGroup.add(platform);
      });
    }

    this.specialPlatformsGroup = this.physics.add.group();

    if (config.specialPlatforms) {
      config.specialPlatforms.forEach(sp => {
        const platform = new SpecialPlatform(this, sp.x, sp.y, sp.type, `${prefix}_horizontal_middle`, sp);
        this.specialPlatformsGroup.add(platform);
      });
    }

    if (config.spikes) {
      config.spikes.forEach(sp => {
        const spike = this.spikes.create(sp.x, sp.y, 'tiles', 'spikes');
        spike.body.setSize(48, 30);
        spike.body.setOffset(8, 34);
        spike.refreshBody();
      });
    }

    this.verifyLevelLayout(config);
  }

  // Dev-time sanity check: flag spikes/collectibles placed at platform edges or
  // clipped out of the world so bad layouts surface in the console, not in gameplay.
  verifyLevelLayout(config) {
    // Renderer may be sandboxed (no process global); only skip in a real production bundle
    if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'production') return;
    const issues = [];

    const inWorld = (o) => o.x > 0 && o.x < config.levelWidth && o.y > 0 && o.y < config.levelHeight;

    (config.spikes || []).forEach((sp, i) => {
      if (!inWorld(sp)) {
        issues.push(`spike[${i}] at (${sp.x},${sp.y}) is outside the world bounds`);
        return;
      }
      // Spike body box (offset 8, size 48). Three cases:
      //  a) fully inside a platform (>24px)  -> supported
      //  b) crosses a platform edge (0-24px)  -> edge clip, flag it
      //  c) in the open gap between platforms -> pit spike, allowed if >=8px clear of both edges
      const spL = sp.x + 8, spR = sp.x + 56;
      let supported = false, edgeClipped = false;
      (config.platforms || []).forEach(pl => {
        if (Math.abs(pl.y - sp.y) > 120) return;
        const overlap = Math.max(0, Math.min(spR, pl.x + pl.w) - Math.max(spL, pl.x));
        if (overlap > 24) supported = true;
        else if (overlap > 0) edgeClipped = true;
      });
      if (!supported && !edgeClipped) {
        // Open-gap pit spike: must keep >=8px from the nearest edge of both neighbouring platforms
        let clear = true;
        (config.platforms || []).forEach(pl => {
          if (Math.abs(pl.y - sp.y) > 120) return;
          if (spL >= pl.x + pl.w && spL - (pl.x + pl.w) < 8) clear = false;
          if (spR <= pl.x && pl.x - spR < 8) clear = false;
        });
        if (!clear) issues.push(`spike at x=${sp.x} hugs a platform edge in the gap`);
      }
      if (edgeClipped) issues.push(`spike at x=${sp.x} overlaps a platform edge — shift it fully inside or into the gap`);
    });

    (config.collectibles || []).forEach((c, i) => {
      if (!inWorld(c)) {
        issues.push(`collectible[${i}] ${c.type} at (${c.x},${c.y}) is outside the world bounds`);
        return;
      }
      // A collectible hugging a spike reads as a penalty for grabbing it
      (config.spikes || []).forEach(sp => {
        const dx = Math.abs(sp.x + 32 - c.x);
        const dy = Math.abs(sp.y + 32 - c.y);
        if (dx < 60 && dy < 120) issues.push(`${c.type} at (${c.x},${c.y}) is within danger range of spike x=${sp.x}`);
      });
    });

    if (issues.length) console.warn(`[GameScene] Level ${this.levelNumber} layout issues:`, issues);
    else console.info(`[GameScene] Level ${this.levelNumber} layout verified: spikes & collectibles clear of edges`);
  }

  createInteractiveObjects(config) {
    if (config.checkpoint) {
      this.checkpointFlag = this.physics.add.staticSprite(config.checkpoint.x, config.checkpoint.y, 'tiles', 'flag_off');
      this.checkpointFlag.body.setSize(40, 64);
      this.checkpointFlag.refreshBody();
    }

    this.exitFlag = this.physics.add.staticSprite(config.exit.x, config.exit.y, 'tiles', 'flag_green_a');
    this.exitFlag.body.setSize(48, 64);
    this.exitFlag.refreshBody();

    this.tweens.add({
      targets: this.exitFlag,
      angle: 4,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }
  createEnemies(config) {
    this.enemiesGroup = this.physics.add.group();
    if (!config.enemies) return;
    config.enemies.forEach(e => {
      const enemy = new Enemy(this, e.x, e.y, e.type, e);
      this.enemiesGroup.add(enemy);
    });

    // Spawn Boss if Level 5 or hasBoss configured
    if (config.hasBoss && config.bossSpawn) {
      this.boss = new Boss(this, config.bossSpawn.x, config.bossSpawn.y);
    }
  }

  createCollectibles(config) {
    this.collectiblesGroup = this.physics.add.group();
    if (!config.collectibles) return;
    config.collectibles.forEach(c => {
      const item = new Collectible(this, c.x, c.y, c.type);
      this.collectiblesGroup.add(item);
    });
  }

  setupCollisions() {
    // Remove any previously registered colliders (respawn safety: avoids duplicates)
    this.clearCollisions();

    this.addCollider(this.physics.add.collider(this.player, this.platforms));
    this.addCollider(this.physics.add.collider(this.player, this.movingPlatformsGroup));
    this.addCollider(this.physics.add.collider(this.enemiesGroup, this.platforms));

    // Special Platforms (bouncing, falling, breakable)
    if (this.specialPlatformsGroup) {
      this.addCollider(this.physics.add.collider(this.player, this.specialPlatformsGroup, (player, sp) => {
        if (sp.onPlayerStep) sp.onPlayerStep(player);
      }));
    }

    // Boss Collisions & Projectiles
    if (this.boss) {
      this.addCollider(this.physics.add.overlap(this.player, this.boss, () => {
        this.handlePlayerBossCollision();
      }));

      this.addCollider(this.physics.add.overlap(this.player, this.boss.fireballs, (player, fb) => {
        fb.destroy();
        this.handlePlayerDamage(30);
      }));
    }

    this.addCollider(this.physics.add.overlap(this.player, this.spikes, () => {
      this.handlePlayerDamage(35);
    }));

    if (this.checkpointFlag) {
      this.addCollider(this.physics.add.overlap(this.player, this.checkpointFlag, () => {
        if (!this.checkpointReached) {
          this.checkpointReached = true;
          this.checkpointFlag.setFrame('flag_blue_a');
          audioManager.playSfx('sfx_magic');
          this.showPopupText(this.checkpointFlag.x, this.checkpointFlag.y - 40, 'CHECKPOINT!', '#48bb78');
        }
      }));
    }

    this.addCollider(this.physics.add.overlap(this.player, this.exitFlag, () => {
      this.handleLevelComplete();
    }));

    this.addCollider(this.physics.add.overlap(this.player, this.collectiblesGroup, (player, item) => {
      this.handleCollect(item);
    }));

    this.addCollider(this.physics.add.overlap(this.player, this.enemiesGroup, (player, enemy) => {
      this.handlePlayerEnemyCollision(enemy);
    }));
  }

  addCollider(collider) {
    if (!this.collisionObjects) this.collisionObjects = [];
    this.collisionObjects.push(collider);
    return collider;
  }

  clearCollisions() {
    if (!this.collisionObjects) return;
    this.collisionObjects.forEach(c => { if (c) c.enabled = false; });
    this.collisionObjects = [];
  }

  setupCamera(config) {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, config.levelWidth, config.levelHeight);
    cam.startFollow(this.player, true, 0.08, 0.08);
    cam.setDeadzone(100, 80);
  }

  setupInput() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys({
      A: Phaser.Input.Keyboard.KeyCodes.A,
      D: Phaser.Input.Keyboard.KeyCodes.D,
      W: Phaser.Input.Keyboard.KeyCodes.W,
      SPACE: Phaser.Input.Keyboard.KeyCodes.SPACE,
      ESC: Phaser.Input.Keyboard.KeyCodes.ESC
    });

    this.input.keyboard.on('keydown-ESC', () => {
      this.togglePause();
    });
  }

  update(time, delta) {
    if (this.isLevelTransitioning || !this.player || !this.enemiesGroup) return;
    this.player.update(this.cursors, this.keys, delta);

    this.enemiesGroup.getChildren().forEach(e => {
      if (e.update) e.update(time, delta);
    });

    if (this.boss && this.boss.update) {
      this.boss.update(this.player, delta);
    }

    // Carry player with moving platforms so they don't drift off when the platform moves down
    this.movingPlatformsGroup.getChildren().forEach(mp => {
      const dx = mp.x - (mp.prevX !== undefined ? mp.prevX : mp.x);
      const dy = mp.y - (mp.prevY !== undefined ? mp.prevY : mp.y);
      mp.prevX = mp.x;
      mp.prevY = mp.y;
      if (!dx && !dy) return;

      const p = this.player;
      if (p.isDead || !p.body) return;
      const feetY = p.body.y + p.body.height;
      const standing = Math.abs(feetY - mp.body.y) < 14 &&
        p.x > mp.body.x - 12 && p.x < mp.body.x + mp.body.width + 12;
      if (standing) {
        p.x += dx;
        p.y += dy;
      }
    });

    // Despawn falling platforms that drop out of the level
    this.specialPlatformsGroup.getChildren().forEach(sp => {
      if (sp.platformType === 'falling' && sp.isTriggered) {
        // Body position is authoritative once gravity takes over (sprite y can lag)
        const py = sp.body ? sp.body.y : sp.y;
        if (py > this.levelConfig.levelHeight + 100) {
          sp.destroy();
        }
      }
    });

    if (this.player.y > this.levelConfig.levelHeight + 80 && !this.player.isDead) {
      this.handlePlayerDamage(100, true);
    }
  }

  handlePlayerBossCollision() {
    if (this.player.isDead || !this.boss || this.boss.isDead) return;

    const playerBottom = this.player.body.y + this.player.body.height;
    const bossTop = this.boss.body.y;
    const isFalling = this.player.body.velocity.y > 0;

    if (isFalling && playerBottom <= bossTop + 35) {
      const defeated = this.boss.hit();
      this.player.setVelocityY(-480);
      this.score += 250;
      this.updateHUD();

      if (defeated) {
        this.showPopupText(this.boss.x, this.boss.y - 40, '+2500 BOSS CLEARED!', '#ffd166');
        this.score += 2500;
        this.updateHUD();
      }
    } else {
      this.handlePlayerDamage(30);
    }
  }

  handlePlayerEnemyCollision(enemy) {
    if (this.player.isDead || enemy.isDead) return;

    const playerBottom = this.player.body.y + this.player.body.height;
    const enemyTop = enemy.body.y;
    const isFalling = this.player.body.velocity.y > 0;

    if (isFalling && playerBottom <= enemyTop + 24) {
      const defeated = enemy.hit();
      this.player.setVelocityY(-400);
      this.score += 150;
      this.updateHUD();
      if (defeated) {
        this.showPopupText(enemy.x, enemy.y - 20, '+150', '#ffd166');
      }
    } else {
      this.handlePlayerDamage(25);
    }
  }

  handlePlayerDamage(amount, instantKill = false) {
    if (this.player.isDead) return;

    if (instantKill) {
      this.hp = 0;
    } else {
      const result = this.player.takeDamage(amount);
      // 'absorbed' = shield consumed the hit (blue ring flash only) and
      // false = blocked by i-frames: in both cases HP must NOT tick.
      if (result !== true) {
        if (result === 'absorbed') {
          this.showPopupText(this.player.x, this.player.y - 60, 'SHIELD ABSORBED', '#4fc3f7');
        }
        return;
      }
      this.hp -= amount;
    }

    this.updateHUD();

    if (this.hp <= 0) {
      this.player.die();
      this.lives--;
      this.updateHUD();

      this.time.delayedCall(1200, () => {
        if (this.lives > 0) {
          this.respawnPlayer();
        } else {
          this.handleGameOver();
        }
      });
    }
  }

  handleCollect(item) {
    const type = item.itemType;
    item.collect();

    if (type === 'coin') {
      this.coins++;
      this.score += 100;
      audioManager.playSfx('sfx_coin');
      this.showPopupText(item.x, item.y - 15, '+100', '#ffd166');
    } else if (type === 'gem_blue' || type === 'gem_red') {
      this.score += 300;
      audioManager.playSfx('sfx_gem');
      this.showPopupText(item.x, item.y - 15, '+300', '#63b3ed');
    } else if (type === 'life') {
      this.lives++;
      audioManager.playSfx('sfx_magic');
      this.showPopupText(item.x, item.y - 15, '+1 LIFE!', '#48bb78');
    } else if (type === 'powerup_speed') {
      this.player.applyPowerUp('speed');
      this.showPopupText(item.x, item.y - 15, 'SPEED BOOST!', '#ecc94b');
    } else if (type === 'powerup_jump') {
      this.player.applyPowerUp('jump');
      this.showPopupText(item.x, item.y - 15, 'SUPER JUMP!', '#9f7aea');
    } else if (type === 'powerup_shield') {
      this.player.applyPowerUp('shield');
      this.showPopupText(item.x, item.y - 15, 'SHIELD ON!', '#4fd1c5');
    }

    this.updateHUD();
  }

  showPopupText(x, y, text, color) {
    const popup = this.add.text(x, y, text, {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '18px',
      fontStyle: 'bold',
      color: color,
      stroke: '#000000',
      strokeThickness: 3
    }).setOrigin(0.5);

    this.tweens.add({
      targets: popup,
      y: y - 40,
      alpha: 0,
      duration: 800,
      ease: 'Power2',
      onComplete: () => popup.destroy()
    });
  }

  respawnPlayer() {
    this.hp = 100;
    const cp = this.checkpointReached ? this.levelConfig.checkpoint : null;
    const spawnX = cp ? cp.x : this.levelConfig.spawn.x;
    const spawnY = cp ? cp.y : this.levelConfig.spawn.y;

    this.player.destroy();
    this.player = new Player(this, spawnX, spawnY, this.levelConfig.playerColor);
    this.setupCollisions();
    this.setupCamera(this.levelConfig);
    this.updateHUD();
    this.cameras.main.fadeIn(300, 0, 0, 0);
  }

  handleLevelComplete() {
    if (this.isLevelTransitioning) return;
    this.isLevelTransitioning = true;

    audioManager.stopBgm();
    audioManager.playSfx('sfx_gem');

    saveManager.completeLevel(this.levelNumber, this.score, this.coins);

    this.cameras.main.fade(600, 0, 0, 0);
    this.time.delayedCall(700, () => {
      if (this.levelNumber >= 5) {
        this.scene.start('VictoryScene', {
          score: this.score,
          coins: this.coins
        });
      } else {
        this.scene.start('GameOverScene', {
          isVictory: true,
          levelNumber: this.levelNumber,
          score: this.score,
          coins: this.coins,
          lives: this.lives
        });
      }
    });
  }

  handleGameOver() {
    if (this.isLevelTransitioning) return;
    this.isLevelTransitioning = true;
    audioManager.stopBgm();

    this.cameras.main.fade(800, 0, 0, 0);
    this.time.delayedCall(850, () => {
      this.scene.start('GameOverScene', {
        isVictory: false,
        levelNumber: this.levelNumber,
        score: this.score,
        coins: this.coins,
        lives: 3
      });
    });
  }

  togglePause() {
    if (this.isLevelTransitioning) return;
    this.scene.pause();
    this.scene.launch('PauseScene', {
      parentSceneKey: 'GameScene',
      levelNumber: this.levelNumber
    });
  }

  updateHUD() {
    if (this.hud) {
      this.hud.updateHUD(
        this.hp,
        this.lives,
        this.coins,
        this.score,
        `LEVEL ${this.levelNumber}: ${this.levelConfig.title.toUpperCase()}`
      );
    }
  }
}
