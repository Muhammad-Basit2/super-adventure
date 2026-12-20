// Temporary dev-time audit — verify spike/collectible placement for all levels
import { LEVEL_DEFINITIONS } from '../src/levels/LevelData.js';

for (const num of Object.keys(LEVEL_DEFINITIONS)) {
  const c = LEVEL_DEFINITIONS[num];
  const issues = [];
  const inW = o => o.x > 0 && o.x < c.levelWidth && o.y > 0 && o.y < c.levelHeight;

  (c.spikes || []).forEach((sp, i) => {
    if (!inW(sp)) { issues.push(`spike[${i}] out of world`); return; }
    const spL = sp.x + 8, spR = sp.x + 56;
    let supported = false, edgeClipped = false;
    (c.platforms || []).forEach(pl => {
      if (Math.abs(pl.y - sp.y) > 120) return;
      const o = Math.max(0, Math.min(spR, pl.x + pl.w) - Math.max(spL, pl.x));
      if (o > 24) supported = true;
      else if (o > 0) edgeClipped = true;
    });
    if (!supported && !edgeClipped) {
      let clear = true;
      (c.platforms || []).forEach(pl => {
        if (Math.abs(pl.y - sp.y) > 120) return;
        if (spL >= pl.x + pl.w && spL - (pl.x + pl.w) < 8) clear = false;
        if (spR <= pl.x && pl.x - spR < 8) clear = false;
      });
      if (!clear) issues.push(`spike @${sp.x}/${sp.y} hugs a gap edge`);
    }
    if (edgeClipped) issues.push(`spike @${sp.x}/${sp.y} edge-clipped`);
  });

  (c.collectibles || []).forEach((ct, i) => {
    if (!inW(ct)) issues.push(`collectible[${i}] ${ct.type} out of world`);
    (c.spikes || []).forEach(sp => {
      const dx = Math.abs(sp.x + 32 - ct.x);
      const dy = Math.abs(sp.y + 32 - ct.y);
      if (dx < 60 && dy < 120) issues.push(`${ct.type} @${ct.x}/${ct.y} too close to spike x=${sp.x}`);
    });
  });

  console.log(`Level ${num} (${c.title}): ` + (issues.length ? 'ISSUES -> ' + issues.join(' | ') : 'CLEAN'));
}
