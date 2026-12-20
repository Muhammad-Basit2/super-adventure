import { audioManager } from '../systems/AudioManager.js';

// Mapping from level data type strings to actual animation keys
const ANIM_MAP = {
  walking_snail: 'enemy_snail',
  walking: 'enemy_slime',
  flying: 'enemy_bee',
  flying_buzz: 'enemy_fly',
  strong: 'enemy_fire_slime',
  walking_mouse: 'enemy_mouse',
  boss_turret: 'enemy_barnacle'
};

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, type = 'walking', config = {}) {
    let textureFrame = 'slime_normal_walk_a';

    if (type === 'walking_snail') textureFrame = 'snail_walk_a';
    else if (type === 'flying') textureFrame = 'bee_a';
    else if (type === 'flying_buzz') textureFrame = 'fly_a';
    else if (type === 'strong') textureFrame = 'slime_fire_walk_a';
    else if (type === 'walking_mouse') textureFrame = 'mouse_walk_a';
    else if (type === 'boss_turret') textureFrame = 'barnacle_attack_rest';

    super(scene, x, y, 'enemies', textureFrame);
    this.scene = scene;
    this.enemyType = type;
    
    // Get the base anim key from mapping
    const mapKey = ANIM_MAP[type] || 'enemy_slime';
    this.animBase = mapKey;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.speed = config.speed || (type === 'flying' || type === 'flying_buzz' ? 90 : (type === 'walking_mouse' ? 140 : 65));
    this.moveRange = config.range || 140;
    this.startX = x;
    this.startY = y;
    this.direction = config.startDirection || -1;
    this.hp = config.hp || (type === 'strong' ? 2 : (type === 'boss_turret' ? 4 : 1));
    this.isDead = false;
    this.hurtTimer = 0;

    // Idle / procedural animation state
    this.phase = Phaser.Math.FloatBetween(0, Math.PI * 2); // per-instance so crowds don't pulse in unison
    this.idleTimer = Phaser.Math.Between(1800, 4200);
    this.idleTime = 0;
    this.idleHold = 0;
    if (type === 'walking_snail') { this.idleTimer = Phaser.Math.Between(2400, 5000); this.idleTime = 0; }

    // Fire slimes get a subtle warm tint so they read distinctly from normal slimes
    if (type === 'strong') this.tint = 0xff9a6b;

    // Hitbox setup based on frame size
    const fW = this.frame?.width || 64;
    const fH = this.frame?.height || 64;
    this.body.setSize(fW * 0.65, fH * 0.75);
    this.body.setOffset(fW * 0.18, fH * 0.12);

    if (type === 'flying' || type === 'flying_buzz' || type === 'boss_turret') {
      this.body.setAllowGravity(false);
      this.body.setImmovable(true);
      this.flyTime = 0;
    } else {
      this.body.setCollideWorldBounds(true);
      this.body.setBounce(0, 0);
      this.body.setMaxVelocity(180, 600);
    }

    // Reusable probe circle for edge detection (created once, not per frame)
    if (type === 'flying' || type === 'flying_buzz' || type === 'boss_turret') {
      // Flying/turret enemies play their own looping animation
      if (type === 'flying') this.play('enemy_bee_fly', true);
      else if (type === 'flying_buzz') this.play('enemy_fly_buzz', true);
      else this.play(`${this.animBase}_attack`, true);
    } else {
      this.play(`${this.animBase}_walk`, true);
      this.probe = this.scene.add.circle(0, 0, 12, 0xffffff, 0.01).setDepth(-100);
      this.scene.physics.add.existing(this.probe);
      this.probe.body.setAllowGravity(false);
      this.probe.body.setCollideWorldBounds(false);
    }
    this.updateFacing();
  }

  update(time = 0, delta = 16.6) {
    if (this.isDead) return;

    // Hurt state timer - skip movement during hurt frames, clear the red flash when it ends
    if (this.hurtTimer > 0) {
      this.hurtTimer -= delta;
      if (this.hurtTimer <= 0) this.clearTint();
      return;
    }

    if (this.enemyType === 'flying' || this.enemyType === 'flying_buzz') {
      this.phase += 0.12 * (delta / 16.6);
      this.flyTime += 0.05 * (delta / 16.6);
      const movedX = this.direction * (this.speed * 0.016 * (delta / 16.6));
      // Idle hover: occasionally pause the drift so it hovers instead of gliding flat
      this.idleTime += delta;
      if (this.idleTime >= this.idleTimer) {
        this.idleTime = 0;
        this.idleTimer = Phaser.Math.Between(1500, 3500);
        this.idleHold = Phaser.Math.Between(700, 1600);
      }
      const hovering = (this.idleHold || 0) > 0;
      if (!hovering) {
        this.x += movedX;
        this.idleHold = Math.max(0, (this.idleHold || 0) - delta);
      }
      this.y = this.startY + Math.sin(this.flyTime) * 35;
      if (Math.abs(this.x - this.startX) > this.moveRange) {
        this.direction *= -1;
        this.updateFacing();
      }

      const flyAnim = this.enemyType === 'flying' ? 'enemy_bee_fly' : 'enemy_fly_buzz';
      const idleAnim = this.enemyType === 'flying' ? 'enemy_bee_idle' : 'enemy_fly_idle';
      if (hovering) this.idleAnim(idleAnim, flyAnim);
      else if (this.anims.currentAnim?.key !== flyAnim) this.play(flyAnim, true);
      this.applyProceduralScale();
      return;
    } else if (this.enemyType === 'boss_turret') {
      this.setVelocity(0, 0);
      // Periodic attack anim; idle in between
      if (this.anims.currentAnim?.key !== `${this.animBase}_attack`) this.idleAnim(`${this.animBase}_idle`, `${this.animBase}_attack`);
      if (time % 1500 < 32) {
        this.play(`${this.animBase}_attack`, true);
        this.scene.cameras.main.shake(80, 0.006);
      }
      this.applyProceduralScale();
      return;
    }

    // Ground enemies: walk with idle pauses (snails rest longer), squash-and-stretch
    const isBlocked = this.body.blocked.left || this.body.blocked.right;
    let wantIdle = this.idleTime >= this.idleTimer;
    if (isBlocked) wantIdle = false;

    if (wantIdle) {
      this.setVelocityX(0);
      this.idleTime = 0;
      this.idleTimer = this.enemyType === 'walking_snail'
        ? Phaser.Math.Between(2200, 4800)
        : Phaser.Math.Between(1200, 3200);
      this.idleAnim(`${this.animBase}_idle`, `${this.animBase}_walk`);
    } else {
      this.idleTime += delta;
      this.setVelocityX(this.direction * this.speed);
      this.play(`${this.animBase}_walk`, true);
    }

    // Edge detection using the reusable probe circle
    const aheadX = this.x + this.direction * 24;
    this.probe.setPosition(aheadX, this.y + 40);
    const hasGround = this.scene.physics.overlap(this.probe, this.scene.platforms, null, null, this);

    if (Math.abs(this.x - this.startX) > this.moveRange || isBlocked || !hasGround) {
      this.direction *= -1;
      this.updateFacing();
      // Fresh start after turning: give it a short walk burst before the next rest
      if (!isBlocked) { this.idleTime = -Phaser.Math.Between(400, 1200); this.idleTimer = this.enemyType === 'walking_snail' ? Phaser.Math.Between(2200, 4800) : Phaser.Math.Between(1200, 3200); }
    }

    this.applyProceduralScale();
  }

  idleAnim(idleKey, moveKey) {
    if (this.anims.currentAnim?.key === idleKey) return;
    if (this.anims.get(idleKey)) this.play(idleKey, true);
    else if (this.anims.get(moveKey)) this.play(moveKey, true);
  }

  // Procedural squash & stretch. Purely visual: the physics body is never scaled,
  // so hitboxes/flipX stay aligned with the sprite.
  applyProceduralScale() {
    if (this.hurtTimer > 0) return; // hurt squash is driven by the hurt tween
    if (this.enemyType === 'flying' || this.enemyType === 'flying_buzz') {
      // Wing-flap wobble + gentle hover bob (per-instance phase)
      const w = Math.sin(this.phase * 7);
      this.setScale(1 + w * 0.04, 1 - w * 0.05 + Math.sin(this.phase * 2.2) * 0.02);
      return;
    }
    this.phase += 0.09 * (this.speed / 65);
    if (this.enemyType === 'walking_snail') {
      // Snails: almost no squash — subtle head bob only
      const s = 1 + Math.sin(this.phase) * 0.015;
      this.setScale(s, 1);
    } else if (this.enemyType === 'walking_mouse') {
      // Mouse: quick small bob, no squash
      const s = 1 + Math.sin(this.phase) * 0.05;
      this.setScale(1, s);
    } else if (this.enemyType === 'strong') {
      // Fire slime: pronounced per-step squash & stretch
      const s = Math.sin(this.phase);
      this.setScale(1 - s * 0.13, 1 + s * 0.2);
    } else if (this.enemyType === 'walking') {
      // Normal slime: moderate bounce
      const s = Math.sin(this.phase);
      this.setScale(1 - s * 0.08, 1 + s * 0.12);
    } else {
      this.setScale(1, 1);
    }
  }

  updateFacing() {
    this.setFlipX(this.direction > 0);
  }

  hit() {
    if (this.isDead) return true;
    this.hp--;
    this.hurtTimer = 500;

    if (this.hp <= 0) {
      this.defeat();
      return true;
    }

    audioManager.playSfx('sfx_bump');

    // Hit-flash (white) is separate from the hurt state (red): flash first 120ms,
    // then decay into the red hurt tint for the remaining hurt frames.
    this.clearTint();
    this.tint = 0xffffff;
    const targetTint = this.enemyType === 'strong' ? 0xff5533 : 0xff4444;
    this.scene.tweens.add({
      targets: this,
      tint: { r: Phaser.Display.Color.RGBToColor(targetTint).r, g: Phaser.Display.Color.RGBToColor(targetTint).g, b: Phaser.Display.Color.RGBToColor(targetTint).b },
      duration: 380,
      delay: 120,
      ease: 'Linear'
    });

    // Squash reaction while hurt (visual only — body size is untouched)
    this.scene.tweens.add({
      targets: this,
      scaleX: 1.3,
      scaleY: 0.6,
      duration: 130,
      ease: 'Quad.easeOut',
      yoyo: true
    });

    // Show hurt frame briefly, then settle into idle/rest
    const hurtAnim = `${this.animBase}_hurt`;
    const idleKey = `${this.animBase}_idle`;
    if (this.anims.get(hurtAnim)) this.play(hurtAnim, true);
    else if (this.anims.get(idleKey)) this.play(idleKey, true);
    this.scene.time.delayedCall(320, () => {
      if (this.isDead || !this.active) return;
      this.idleAnim(idleKey, hurtAnim);
    });
    return false;
  }

  defeat() {
    if (this.isDead) return;
    this.isDead = true;
    this.body.enable = false;
    this.stop();
    audioManager.playSfx('sfx_disappear');

    // Death particles explosion
    for (let i = 0; i < 10; i++) {
      const p = this.scene.add.circle(this.x, this.y, Phaser.Math.Between(4, 9), 0xffaa00, 0.9).setDepth(20);
      const angle = (Phaser.Math.Between(0, 359)) * Math.PI / 180;
      const dist = Phaser.Math.Between(30, 65);
      this.scene.tweens.add({
        targets: p,
        x: p.x + Math.cos(angle) * dist,
        y: p.y + Math.sin(angle) * dist,
        alpha: 0,
        scale: 0.1,
        duration: 450,
        onComplete: () => p.destroy()
      });
    }

    // Squash and fade out
    this.scene.tweens.add({
      targets: this,
      scaleY: 0.05,
      scaleX: 1.8,
      alpha: 0,
      y: this.y + 20,
      duration: 320,
      ease: 'Back.easeIn',
      onComplete: () => this.destroy()
    });
  }

  destroy(fromScene) {
    if (this.probe && this.probe.active) this.probe.destroy();
    super.destroy(fromScene);
  }
}

