// Particle emitters, hit-stop timer, camera trauma bridge, and world-space telemetry callouts.

import { addCameraTrauma } from './camera.js';

export function createEffects(camera) {
  const particles = [];
  const callouts = [];
  let hitStopLeft = 0;
  let rngState = 987654321;

  function rand() {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  }

  function spawnParticle(p) {
    if (particles.length > 360) particles.shift();
    particles.push(p);
  }

  return {
    particles,
    callouts,

    addTrauma(amount) {
      addCameraTrauma(camera, amount);
    },

    triggerHitStop(durationSec) {
      hitStopLeft = Math.max(hitStopLeft, durationSec);
    },

    consumeTimeScale(realDt) {
      if (hitStopLeft > 0) {
        hitStopLeft = Math.max(0, hitStopLeft - realDt);
        return 0.08;
      }
      return 1.0;
    },

    addCallout(x, y, text, color = '#f2e8d5') {
      callouts.push({ x, y, text, color, life: 2.1, maxLife: 2.1 });
    },

    emitThruster(ship, boosting) {
      const count = boosting ? 3 : 2;
      const backX = ship.x - Math.cos(ship.angle) * 18;
      const backY = ship.y - Math.sin(ship.angle) * 18;
      for (let i = 0; i < count; i += 1) {
        const spread = (rand() - 0.5) * 0.42;
        const spd = (boosting ? 185 : 120) + rand() * 55;
        const a = ship.angle + Math.PI + spread;
        spawnParticle({
          x: backX + (rand() - 0.5) * 4,
          y: backY + (rand() - 0.5) * 4,
          vx: ship.vx * 0.25 + Math.cos(a) * spd,
          vy: ship.vy * 0.25 + Math.sin(a) * spd,
          size: boosting ? 4.4 : 3.2,
          life: 0.34 + rand() * 0.18,
          maxLife: 0.52,
          color: boosting ? '#ffe49e' : '#ebb047',
        });
      }
    },

    emitRcsPuff(ship, turnDir) {
      if (rand() > 0.45) return;
      const side = ship.angle + (turnDir > 0 ? -Math.PI / 2 : Math.PI / 2);
      const px = ship.x + Math.cos(ship.angle) * 11;
      const py = ship.y + Math.sin(ship.angle) * 11;
      spawnParticle({
        x: px,
        y: py,
        vx: ship.vx * 0.4 + Math.cos(side) * 58,
        vy: ship.vy * 0.4 + Math.sin(side) * 58,
        size: 2.1,
        life: 0.24,
        maxLife: 0.24,
        color: '#d9ecff',
      });
    },

    emitSlingshotSparks(ship) {
      for (let i = 0; i < 18; i += 1) {
        const a = rand() * Math.PI * 2;
        const spd = 45 + rand() * 115;
        spawnParticle({
          x: ship.x,
          y: ship.y,
          vx: ship.vx * 0.3 + Math.cos(a) * spd,
          vy: ship.vy * 0.3 + Math.sin(a) * spd,
          size: 3.1,
          life: 0.55 + rand() * 0.25,
          maxLife: 0.8,
          color: i % 2 === 0 ? '#f6d178' : '#3dd9c4',
        });
      }
    },

    emitRoverDust(rover, dustColor) {
      if (rand() > 0.55) return;
      const backX = rover.x - Math.cos(rover.angle) * 14;
      const backY = rover.y - Math.sin(rover.angle) * 14;
      const perp = rover.angle + Math.PI / 2;
      const offset = (rand() > 0.5 ? 1 : -1) * 8;
      spawnParticle({
        x: backX + Math.cos(perp) * offset,
        y: backY + Math.sin(perp) * offset,
        vx: -rover.vx * 0.22 + (rand() - 0.5) * 18,
        vy: -rover.vy * 0.22 + (rand() - 0.5) * 18,
        size: 3.6 + rand() * 2.4,
        life: 0.55 + rand() * 0.3,
        maxLife: 0.85,
        color: dustColor,
      });
    },

    emitDrillSparks(x, y, color) {
      if (rand() > 0.65) return;
      const a = rand() * Math.PI * 2;
      const spd = 35 + rand() * 65;
      spawnParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.5,
        life: 0.36,
        maxLife: 0.36,
        color,
      });
    },

    emitDiscoveryBurst(x, y, color) {
      for (let i = 0; i < 32; i += 1) {
        const a = (i / 32) * Math.PI * 2 + (rand() - 0.5) * 0.14;
        const spd = 60 + rand() * 140;
        spawnParticle({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 3.4,
          life: 0.72 + rand() * 0.35,
          maxLife: 1.07,
          color: i % 3 === 0 ? '#f2e8d5' : color,
        });
      }
    },

    step(dt) {
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i -= 1) {
        const c = callouts[i];
        c.y -= 20 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }
    },

    clear() {
      particles.length = 0;
      callouts.length = 0;
      hitStopLeft = 0;
    },
  };
}
