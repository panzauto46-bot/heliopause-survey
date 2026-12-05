// Planetary surface expedition simulation: procedural biome terrain, 6-wheel Moth Rover, and core drilling.

import { ROVER } from './config.js';
import { clamp, createRng, fbm2D, wrapAngle } from './rng.js';

const BIOME_STYLES = {
  volcanic: {
    ground: '#261414',
    contour: 'rgba(235, 134, 62, 0.22)',
    craterFill: 'rgba(18, 9, 10, 0.55)',
    fissure: '#f28b3c',
    dust: '#c96f40',
    gravityLabel: '1.14g · Basalt Caldera',
  },
  oceanic: {
    ground: '#0d2534',
    contour: 'rgba(61, 217, 196, 0.22)',
    craterFill: 'rgba(6, 20, 32, 0.52)',
    fissure: '#4be8d3',
    dust: '#52c4be',
    gravityLabel: '0.84g · Bioluminescent Shelf',
  },
  cryo: {
    ground: '#16283c',
    contour: 'rgba(184, 230, 255, 0.25)',
    craterFill: 'rgba(10, 20, 34, 0.48)',
    fissure: '#8be2ff',
    dust: '#b8e4f7',
    gravityLabel: '0.52g · Cryo-Geyser Shelf',
  },
  monolith: {
    ground: '#1e1c30',
    contour: 'rgba(209, 174, 118, 0.22)',
    craterFill: 'rgba(12, 11, 22, 0.52)',
    fissure: '#e4be7d',
    dust: '#a492ba',
    gravityLabel: '0.76g · Shattered Cairns',
  },
  obsidian: {
    ground: '#141925',
    contour: 'rgba(103, 217, 203, 0.22)',
    craterFill: 'rgba(8, 10, 18, 0.56)',
    fissure: '#68e3d4',
    dust: '#6c7a9c',
    gravityLabel: '0.68g · Singing Glass Flats',
  },
};

export function createSurfaceExpedition(world) {
  const rng = createRng(world.seed + 503);
  const style = BIOME_STYLES[world.biome] ?? BIOME_STYLES.obsidian;

  // Generate impact craters & mineral veins
  const craters = [];
  for (let i = 0; i < 24; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(115, ROVER.arenaRadius * 0.92);
    craters.push({
      x: Math.cos(a) * d,
      y: Math.sin(a) * d,
      radius: rng.range(24, 78),
      depth: rng.range(0.35, 0.7),
    });
  }

  const fissures = [];
  for (let i = 0; i < 10; i += 1) {
    const startA = rng.range(0, Math.PI * 2);
    const startD = rng.range(130, ROVER.arenaRadius * 0.72);
    const pts = [{ x: Math.cos(startA) * startD, y: Math.sin(startA) * startD }];
    let curA = startA + rng.range(-0.9, 0.9);
    for (let s = 0; s < 5; s += 1) {
      const prev = pts[pts.length - 1];
      curA += rng.range(-0.5, 0.5);
      pts.push({
        x: prev.x + Math.cos(curA) * rng.range(36, 68),
        y: prev.y + Math.sin(curA) * rng.range(36, 68),
      });
    }
    fissures.push(pts);
  }

  // Contour elevation grid cached for crisp topographic rendering
  const contours = [];
  for (let ring = 0; ring < 14; ring += 1) {
    const a0 = rng.range(0, Math.PI * 2);
    const d0 = rng.range(90, ROVER.arenaRadius * 0.85);
    const cx = Math.cos(a0) * d0;
    const cy = Math.sin(a0) * d0;
    const baseR = rng.range(58, 150);
    const pts = [];
    for (let k = 0; k < 24; k += 1) {
      const ang = (k / 24) * Math.PI * 2;
      const wobble = 0.78 + fbm2D(Math.cos(ang) * 1.4 + ring, Math.sin(ang) * 1.4, world.seed + ring * 13, 3) * 0.48;
      pts.push({ x: cx + Math.cos(ang) * baseR * wobble, y: cy + Math.sin(ang) * baseR * wobble });
    }
    contours.push(pts);
  }

  return {
    world,
    style,
    lander: { x: 0, y: 0, radius: 38, launchRadius: 74 },
    rover: {
      x: 52,
      y: 12,
      vx: 0,
      vy: 0,
      angle: 0.2,
      wheelPhase: 0,
      battery: ROVER.maxBattery,
      oxygen: ROVER.maxOxygen,
      drillingSite: null,
      tracks: [],
    },
    craters,
    fissures,
    contours,
  };
}

export function stepSurfaceRover(surface, input, ship, fieldLog, effects, audio, dt) {
  const { rover, lander, world, style } = surface;

  let throttle = 0;
  if (input.thrust) throttle += 1;
  if (input.brake) throttle -= 0.72;

  let steer = 0;
  if (input.left) steer -= 1;
  if (input.right) steer += 1;
  if (steer === 0 && input.aimWorld && throttle !== 0) {
    const desired = Math.atan2(input.aimWorld.y - rover.y, input.aimWorld.x - rover.x);
    const diff = wrapAngle(desired - rover.angle);
    if (Math.abs(diff) > 0.05) steer = clamp(diff * 3.2, -1, 1);
  }

  const hasPower = rover.battery > 0.2;
  if (steer !== 0) {
    rover.angle = wrapAngle(rover.angle + steer * ROVER.turnRate * dt);
  }

  if (throttle !== 0 && hasPower) {
    const accel = throttle * ROVER.driveAccel;
    rover.vx += Math.cos(rover.angle) * accel * dt;
    rover.vy += Math.sin(rover.angle) * accel * dt;
    rover.battery = Math.max(0, rover.battery - ROVER.batteryDrainMove * Math.abs(throttle) * dt);
  }

  // High surface rolling friction
  const damping = Math.exp(-ROVER.drag * dt);
  rover.vx *= damping;
  rover.vy *= damping;

  const spd = Math.hypot(rover.vx, rover.vy);
  if (spd > ROVER.maxSpeed) {
    rover.vx = (rover.vx / spd) * ROVER.maxSpeed;
    rover.vy = (rover.vy / spd) * ROVER.maxSpeed;
  }

  rover.x += rover.vx * dt;
  rover.y += rover.vy * dt;
  rover.wheelPhase += spd * dt * 0.14;

  // Keep inside survey perimeter
  const distFromPad = Math.hypot(rover.x, rover.y);
  if (distFromPad > ROVER.arenaRadius - 24) {
    const nx = rover.x / distFromPad;
    const ny = rover.y / distFromPad;
    rover.x = nx * (ROVER.arenaRadius - 24);
    rover.y = ny * (ROVER.arenaRadius - 24);
    rover.vx *= 0.4;
    rover.vy *= 0.4;
  }

  // Recharge rover battery & O2 when parked beside the Lander Pad
  const nearLander = distFromPad < lander.launchRadius;
  if (nearLander) {
    rover.battery = Math.min(ROVER.maxBattery, rover.battery + 28 * dt);
    rover.oxygen = Math.min(ROVER.maxOxygen, rover.oxygen + 36 * dt);
  } else {
    rover.oxygen = Math.max(0, rover.oxygen - ROVER.oxygenDrainPerSec * dt);
  }

  // Wheel tracks and regolith dust particles
  if (spd > 18) {
    const last = rover.tracks[rover.tracks.length - 1];
    if (!last || Math.hypot(rover.x - last.x, rover.y - last.y) > 10) {
      rover.tracks.push({ x: rover.x, y: rover.y, angle: rover.angle });
      if (rover.tracks.length > 90) rover.tracks.shift();
    }
    effects.emitRoverDust(rover, style.dust);
  }

  // Seismic Core-Drill at nearby surface sites
  let activeSite = null;
  for (const site of world.surfaceSites) {
    if (site.drilled) continue;
    const d = Math.hypot(rover.x - site.x, rover.y - site.y);
    if (d <= ROVER.drillRange) {
      activeSite = site;
      break;
    }
  }

  rover.drillingSite = null;
  if (activeSite && input.scan) {
    rover.drillingSite = activeSite;
    activeSite.drillProgress = clamp(activeSite.drillProgress + dt / ROVER.drillDurationSec, 0, 1);
    effects.emitDrillSparks(activeSite.x, activeSite.y, style.fissure);
    if (activeSite.drillProgress >= 1) {
      activeSite.drilled = true;
      ship.fuel = Math.min(100, ship.fuel + ROVER.fuelSynthesizedPerCore);
      const entry = fieldLog.recordSurfaceSite(world, activeSite);
      effects.emitDiscoveryBurst(activeSite.x, activeSite.y, '#ebb047');
      effects.addTrauma(0.32);
      effects.triggerHitStop(0.05);
      effects.addCallout(activeSite.x, activeSite.y - 24, `+${ROVER.fuelSynthesizedPerCore}% SHIP FUEL`, '#ebb047');
      if (audio) audio.playDiscovery();
      return { completedDiscovery: entry, nearLander, nearbySite: null };
    }
  } else {
    for (const site of world.surfaceSites) {
      if (!site.drilled && site.drillProgress > 0) {
        site.drillProgress = Math.max(0, site.drillProgress - dt * 0.45);
      }
    }
  }

  return { completedDiscovery: null, nearLander, nearbySite: activeSite };
}
