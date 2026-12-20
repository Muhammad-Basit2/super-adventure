import { audioManager } from '../systems/AudioManager.js';

export class SpecialPlatform extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, type = 'falling', frame = 'terrain_grass_horizontal_middle', config = {}) {
    super(scene, x, y, 'tiles', frame);
    this.scene = scene;
    this.platformType = type; // 'falling', 'breakable', 'bouncing', 'oneway'

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setAllowGravity(false);
    this.body.setImmovable(true);

    if (type === 'oneway') {
      this.body.checkCollision.down = false;
      this.body.checkCollision.left = false;
      this.body.checkCollision.right = false;
    } else if (type === 'bouncing') {
      this.setTint(0x6ee7b7);
    } else if (type === 'falling') {
      this.setTint(0xfef08a);
    } else if (type === 'breakable') {
      this.setTint(0xfca5a5);
    }

    this.isTriggered = false;
  }

  onPlayerStep(player) {
    if (this.isTriggered) return;

    if (this.platformType === 'bouncing') {
      // Only bounce when the player is actually falling onto it (prevents re-trigger every frame while standing)
      if (player.body.velocity.y > 150) {
        player.setVelocityY(-760);
        this.scene.sound.play('sfx_jump_high', { volume: 0.6 });

        this.scene.tweens.add({
          targets: this,
          scaleY: 0.6,
          duration: 80,
          yoyo: true
        });
      }
    } else if (this.platformType === 'falling') {
      this.isTriggered = true;
      // Telegraph: audible warning + rapid shake + blink (scale wobble only,
      // so the physics body never shifts and the player isn't bumped around).
      audioManager.playSfx('sfx_bump', { volume: 0.8 });
      this.scene.tweens.add({
        targets: this,
        scaleX: 1.06,
        scaleY: 0.94,
        duration: 45,
        yoyo: true,
        repeat: 9
      });
      this.scene.tweens.add({
        targets: this,
        alpha: 0.45,
        duration: 140,
        yoyo: true,
        repeat: 4
      });
      this.scene.time.delayedCall(720, () => {
        if (!this.active || !this.body) return;
        this.body.setImmovable(false);
        this.body.setAllowGravity(true);
        this.body.setVelocityY(220);
      });
    } else if (this.platformType === 'breakable') {
      this.isTriggered = true;
      // Telegraph: crack flash + shake before it actually breaks
      audioManager.playSfx('sfx_throw', { volume: 0.5 });
      this.scene.tweens.add({
        targets: this,
        angle: 2,
        duration: 50,
        yoyo: true,
        repeat: 7
      });
      this.scene.tweens.add({
        targets: this,
        alpha: 0.35,
        scale: 0.92,
        duration: 400,
        ease: 'Linear',
        yoyo: true
      });
      this.scene.time.delayedCall(420, () => {
        if (!this.active) return;
        audioManager.playSfx('sfx_bump', { volume: 0.5 });
        this.scene.tweens.add({
          targets: this,
          alpha: 0,
          scaleY: 0.2,
          duration: 220,
          ease: 'Quad.easeIn',
          onComplete: () => this.destroy()
        });
      });
    }
  }
}
