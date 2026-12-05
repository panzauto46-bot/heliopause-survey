// Directional orbital radar scanner, spectral lock-on, and discovery-driven capability unlocks.

import { SHIP, UNLOCKS } from './config.js';
import { clamp, wrapAngle } from './rng.js';

export function createScannerState() {
  return {
    active: false,
    sweepAngle: 0,
    pulseRadius: 0,
    pulseAlpha: 0,
    lockedTarget: null,
  };
}

export function getEffectiveScanRange(unlocks) {
  return SHIP.scanRange * (unlocks.has('resonantDish') ? 1.55 : 1.0);
}

export function stepOrbitalScanner(scanner, ship, input, sector, unlocks, fieldLog, effects, audio, dt) {
  const maxRange = getEffectiveScanRange(unlocks);
  scanner.active = input.scan;

  if (scanner.active) {
    scanner.sweepAngle += dt * 4.2;
    if (scanner.pulseAlpha <= 0.04) {
      scanner.pulseRadius = 18;
      scanner.pulseAlpha = 0.85;
      if (audio) audio.playPing();
    }
  }

  if (scanner.pulseAlpha > 0) {
    scanner.pulseRadius += maxRange * 1.15 * dt;
    scanner.pulseAlpha = Math.max(0, 1 - scanner.pulseRadius / maxRange);
  }

  // Find closest unscanned or interactable body inside the radar cone (or closest overall for telemetry)
  let locked = null;
  let bestScore = Infinity;

  const candidates = [
    ...sector.worlds.map((w) => ({ kind: 'world', body: w })),
    ...sector.anomalies.filter((a) => a.revealed).map((a) => ({ kind: 'anomaly', body: a })),
  ];

  for (const item of candidates) {
    const b = item.body;
    const dx = b.x - ship.x;
    const dy = b.y - ship.y;
    const dist = Math.hypot(dx, dy);
    const effectiveRange = maxRange + (b.radius ?? 24);
    if (dist > effectiveRange) continue;

    const bearing = Math.atan2(dy, dx);
    const angleDiff = Math.abs(wrapAngle(bearing - ship.angle));
    const inCone = angleDiff <= SHIP.scanHalfAngle + 0.16 || dist < (b.radius ?? 24) + 125;

    if (inCone && !b.scanned && dist < bestScore) {
      bestScore = dist;
      locked = item;
    }
  }

  scanner.lockedTarget = locked;
  let newDiscovery = null;

  if (scanner.active && locked) {
    const b = locked.body;
    b.scanProgress = clamp(b.scanProgress + dt / SHIP.scanDurationSec, 0, 1);

    if (b.scanProgress >= 1 && !b.scanned) {
      b.scanned = true;
      if (locked.kind === 'world') {
        newDiscovery = fieldLog.recordOrbitalWorld(b);
        if (b.orbitalDiscovery.unlockId) {
          applyCapabilityUnlock(b.orbitalDiscovery.unlockId, unlocks, sector);
        }
        effects.emitDiscoveryBurst(b.x, b.y, '#3dd9c4');
        effects.addTrauma(0.28);
        effects.triggerHitStop(0.045);
        const unlockObj = b.orbitalDiscovery.unlockId ? UNLOCKS[b.orbitalDiscovery.unlockId] : null;
        effects.addCallout(
          b.x,
          b.y - b.radius - 18,
          unlockObj ? `UNLOCKED: ${unlockObj.label}` : `CHARTED: ${b.name}`,
          '#3dd9c4',
        );
      } else {
        newDiscovery = fieldLog.recordAnomaly(b);
        ship.fuel = Math.min(100, ship.fuel + b.fuelBonus);
        effects.emitDiscoveryBurst(b.x, b.y, '#c78df5');
        effects.addTrauma(0.32);
        effects.triggerHitStop(0.05);
        effects.addCallout(b.x, b.y - 26, `+${b.fuelBonus}% FUEL · ANOMALY`, '#c78df5');
      }
      if (audio) audio.playDiscovery();
    }
  } else {
    // Gently decay unfinished scan progress
    for (const item of candidates) {
      if (!item.body.scanned && item.body.scanProgress > 0) {
        item.body.scanProgress = Math.max(0, item.body.scanProgress - dt * 0.35);
      }
    }
  }

  return newDiscovery;
}

export function applyCapabilityUnlock(unlockId, unlocks, sector) {
  if (!unlockId || unlocks.has(unlockId)) return;
  unlocks.add(unlockId);

  if (unlockId === 'resonantDish') {
    for (const anomaly of sector.anomalies) {
      anomaly.revealed = true;
    }
  }
}

export function findNearestInteractableWorld(ship, sector) {
  let nearest = null;
  let nearestDist = Infinity;
  for (const world of sector.worlds) {
    const dist = Math.hypot(world.x - ship.x, world.y - ship.y);
    if (dist < world.radius + SHIP.landRadiusPadding + 90 && dist < nearestDist) {
      nearest = world;
      nearestDist = dist;
    }
  }
  return nearest ? { world: nearest, dist: nearestDist } : null;
}
