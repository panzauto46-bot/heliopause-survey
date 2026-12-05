// Procedural generation of the Saffron Binary star system, worlds, anomalies, nebulae, and hazards.

import { CLOAKED_ANOMALIES, SECTOR, WORLD_TEMPLATES } from './config.js';
import { createRng } from './rng.js';

export function generateSector(seed = 42) {
  const rng = createRng(seed);
  const angleJitter = rng.range(-0.18, 0.18);

  const star = {
    x: 0,
    y: 0,
    primaryRadius: 112,
    companionOrbit: 174,
    companionRadius: 42,
    companionAngle: rng.range(0, Math.PI * 2),
    gravity: 78000,
    gravityRadius: 520,
    dangerRadius: 168,
  };

  const carrier = {
    id: 'carrier-meridian',
    name: 'Carrier Meridian',
    subtitle: 'Home Relay & Refuel Dock',
    x: Math.cos(1.62 + angleJitter) * 440,
    y: Math.sin(1.62 + angleJitter) * 440,
    radius: 34,
    dockRadius: 96,
  };

  const worlds = WORLD_TEMPLATES.map((tpl, index) => {
    const theta = tpl.angleOffset + angleJitter + rng.range(-0.08, 0.08);
    const dist = tpl.orbitRadius + rng.range(-36, 36);
    const surfaceSites = tpl.surfaceSites.map((site, sIdx) => {
      const siteAngle = (sIdx * 2.25) + rng.range(0.4, 1.3);
      const siteDist = rng.range(260, 540);
      return {
        ...site,
        x: Math.cos(siteAngle) * siteDist,
        y: Math.sin(siteAngle) * siteDist,
        drilled: false,
        drillProgress: 0,
      };
    });

    return {
      ...tpl,
      index,
      seed: seed * 101 + index * 37,
      orbitAngle: theta,
      orbitDist: dist,
      x: Math.cos(theta) * dist,
      y: Math.sin(theta) * dist,
      scanned: false,
      scanProgress: 0,
      surfaceSites,
    };
  });

  const anomalies = CLOAKED_ANOMALIES.map((tpl, index) => {
    const theta = tpl.angleOffset + angleJitter + rng.range(-0.1, 0.1);
    const dist = tpl.orbitRadius + rng.range(-45, 45);
    return {
      ...tpl,
      index,
      x: Math.cos(theta) * dist,
      y: Math.sin(theta) * dist,
      radius: 26,
      revealed: false,
      scanned: false,
      scanProgress: 0,
      pulsePhase: rng.range(0, Math.PI * 2),
    };
  });

  // Volumetric background dust clouds for visual landmarking & depth
  const nebulae = [];
  const nebulaPalettes = [
    ['rgba(235, 165, 76, 0.11)', 'rgba(180, 92, 54, 0.05)'],
    ['rgba(54, 178, 176, 0.10)', 'rgba(32, 92, 138, 0.05)'],
    ['rgba(148, 108, 212, 0.09)', 'rgba(54, 48, 118, 0.04)'],
    ['rgba(222, 142, 74, 0.08)', 'rgba(46, 122, 134, 0.04)'],
  ];
  for (let i = 0; i < 24; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(480, SECTOR.outerRadius * 0.96);
    const palette = rng.pick(nebulaPalettes);
    nebulae.push({
      x: Math.cos(a) * d,
      y: Math.sin(a) * d,
      radius: rng.range(260, 620),
      innerColor: palette[0],
      outerColor: palette[1],
    });
  }

  // Mid-ring asteroid belt clusters (navigation hazards & visual texture)
  const asteroids = [];
  for (let i = 0; i < 92; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const band = i < 60 ? rng.range(1220, 1650) : rng.range(2300, 2720);
    const x = Math.cos(a) * band;
    const y = Math.sin(a) * band;
    const tooClose = worlds.some((w) => Math.hypot(w.x - x, w.y - y) < w.radius + 115);
    if (tooClose) continue;
    const size = rng.range(7, 21);
    const sides = rng.int(6, 9);
    const shape = [];
    for (let s = 0; s < sides; s += 1) {
      const sa = (s / sides) * Math.PI * 2;
      const sr = size * rng.range(0.72, 1.15);
      shape.push({ x: Math.cos(sa) * sr, y: Math.sin(sa) * sr });
    }
    asteroids.push({
      x,
      y,
      radius: size,
      rot: rng.range(0, Math.PI * 2),
      spin: rng.range(-0.28, 0.28),
      shape,
      shade: rng.range(0.72, 1.15),
    });
  }

  // Multi-layer parallax starfield
  const stars = [];
  const starTints = ['#f5ebd8', '#d6e7ff', '#ffd8a8', '#b8f0ea', '#e8d8ff'];
  for (let i = 0; i < 420; i += 1) {
    stars.push({
      x: rng.range(-4600, 4600),
      y: rng.range(-4600, 4600),
      size: rng.next() < 0.14 ? rng.range(1.7, 2.7) : rng.range(0.65, 1.5),
      parallax: rng.range(0.18, 0.72),
      alpha: rng.range(0.32, 0.94),
      twinkleSpeed: rng.range(0.7, 2.4),
      phase: rng.range(0, Math.PI * 2),
      color: rng.pick(starTints),
    });
  }

  return {
    seed,
    star,
    carrier,
    worlds,
    anomalies,
    nebulae,
    asteroids,
    stars,
    totalDiscoveries: worlds.length + anomalies.length,
  };
}

export function getZoneName(distanceFromStar) {
  if (distanceFromStar <= SECTOR.innerZoneRadius) return 'Inner Corona';
  if (distanceFromStar <= SECTOR.midZoneRadius) return 'Shattered Belt';
  return 'Outer Trench';
}
