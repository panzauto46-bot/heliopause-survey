// Offscreen procedural canvas renderer for distinct, sunlit celestial bodies and megastructures.

import { createRng, fbm2D } from './rng.js';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/**
 * Render a shaded planetary disc onto an offscreen canvas with directional star lighting,
 * terminator shadow, biome surface features, and atmospheric limb glow.
 */
export function buildPlanetSprite(world) {
  const radius = Math.round(world.radius);
  const pad = Math.ceil(radius * 0.45);
  const size = (radius + pad) * 2;
  const cx = size / 2;
  const cy = size / 2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Star sits at (0, 0), so light direction onto this world points from (world.x, world.y) -> (0,0)
  const dist = Math.hypot(world.x, world.y) || 1;
  const lx = -world.x / dist;
  const ly = -world.y / dist;

  // Special non-spherical bodies (derelict array, nebula pocket, heliopause gate)
  if (world.biome === 'nebula-pocket') {
    paintNebulaPocket(ctx, cx, cy, radius, world);
    return canvas;
  }

  // Outer atmospheric halo
  const halo = ctx.createRadialGradient(
    cx + lx * radius * 0.25,
    cy + ly * radius * 0.25,
    radius * 0.72,
    cx,
    cy,
    radius + pad * 0.92,
  );
  halo.addColorStop(0, world.atmosphere);
  halo.addColorStop(1, 'rgba(7, 12, 23, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + pad * 0.92, 0, Math.PI * 2);
  ctx.fill();

  if (world.biome === 'derelict') {
    paintDerelictStation(ctx, cx, cy, radius, lx, ly);
    return canvas;
  }
  if (world.biome === 'gate') {
    paintHeliopauseGate(ctx, cx, cy, radius);
    return canvas;
  }

  // Pixel-shaded textured sphere clipped inside planetary radius
  const discSize = radius * 2;
  const discCanvas = document.createElement('canvas');
  discCanvas.width = discSize;
  discCanvas.height = discSize;
  const dctx = discCanvas.getContext('2d');
  const img = dctx.createImageData(discSize, discSize);
  const data = img.data;

  const cDark = hexToRgb(world.colors[0]);
  const cMid = hexToRgb(world.colors[1]);
  const cBright = hexToRgb(world.colors[2]);
  const seed = world.seed;

  for (let py = 0; py < discSize; py += 1) {
    const ny = (py + 0.5 - radius) / radius;
    for (let px = 0; px < discSize; px += 1) {
      const nx = (px + 0.5 - radius) / radius;
      const r2 = nx * nx + ny * ny;
      if (r2 > 1) continue;

      const nz = Math.sqrt(Math.max(0, 1 - r2));
      // Spherical UV warp for authentic planetary curvature
      const u = Math.atan2(nx, nz) * 1.45;
      const v = Math.asin(Math.max(-1, Math.min(1, ny))) * 1.45;

      let h = 0.5;
      let emissive = 0;
      if (world.biome === 'gas-giant') {
        const swirl = fbm2D(u * 1.8 + 4.1, v * 2.2, seed, 4);
        const bands = Math.sin(v * 7.8 + swirl * 3.4) * 0.5 + 0.5;
        h = bands * 0.72 + swirl * 0.28;
      } else if (world.biome === 'volcanic') {
        const base = fbm2D(u * 2.4, v * 2.4, seed, 4);
        const crack = Math.abs(fbm2D(u * 4.5 + 11, v * 4.5 - 3, seed + 17, 3) - 0.5);
        h = base;
        if (crack < 0.045) emissive = (0.045 - crack) / 0.045;
      } else if (world.biome === 'oceanic') {
        const cont = fbm2D(u * 2.1, v * 2.1, seed, 4);
        const reef = fbm2D(u * 5.2, v * 5.2, seed + 33, 3);
        h = cont;
        if (cont > 0.45 && cont < 0.57 && reef > 0.56) emissive = 0.62;
      } else if (world.biome === 'cryo') {
        const ice = fbm2D(u * 2.8, v * 2.8, seed, 4);
        const rift = Math.abs(fbm2D(u * 5.1, v * 5.1, seed + 51, 3) - 0.48);
        h = ice * 0.78 + (rift < 0.05 ? 0.22 : 0);
        if (rift < 0.036) emissive = 0.35;
      } else if (world.biome === 'monolith') {
        const mesa = fbm2D(u * 2.5, v * 2.5, seed, 4);
        h = Math.floor(mesa * 6) / 6;
      } else {
        const ridge = fbm2D(u * 3.1, v * 3.1, seed, 4);
        h = ridge;
        if (ridge > 0.68) emissive = 0.45;
      }

      const baseRgb = h < 0.5
        ? mixRgb(cDark, cMid, h * 2)
        : mixRgb(cMid, cBright, (h - 0.5) * 2);

      // Lambertian starlight + subtle night-side bounce + crisp Fresnel rim
      const ndotl = nx * lx + ny * ly + nz * 0.42;
      const lit = Math.max(0.08, Math.min(1.18, ndotl * 0.92 + 0.24));
      const rim = Math.pow(1 - nz, 2.7) * Math.max(0.12, ndotl + 0.45);

      let r = baseRgb[0] * lit + cBright[0] * rim * 0.42;
      let g = baseRgb[1] * lit + cBright[1] * rim * 0.42;
      let b = baseRgb[2] * lit + cBright[2] * rim * 0.42;

      if (emissive > 0) {
        r = Math.min(255, r + cBright[0] * emissive * 0.95);
        g = Math.min(255, g + cBright[1] * emissive * 0.85);
        b = Math.min(255, b + cBright[2] * emissive * 0.75);
      }

      // Soft anti-aliased edge
      const edgeDist = 1 - Math.sqrt(r2);
      const alpha = edgeDist < 0.025 ? Math.round((edgeDist / 0.025) * 255) : 255;

      const idx = (py * discSize + px) * 4;
      data[idx] = Math.min(255, Math.max(0, Math.round(r)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      data[idx + 3] = alpha;
    }
  }
  dctx.putImageData(img, 0, 0);

  // Add subtle crater rings on rocky worlds
  if (world.biome === 'monolith' || world.biome === 'obsidian' || world.biome === 'cryo') {
    const rng = createRng(world.seed + 77);
    dctx.save();
    dctx.beginPath();
    dctx.arc(radius, radius, radius - 1, 0, Math.PI * 2);
    dctx.clip();
    for (let i = 0; i < 8; i += 1) {
      const cr = rng.range(radius * 0.08, radius * 0.2);
      const cxp = rng.range(radius * 0.35, radius * 1.65);
      const cyp = rng.range(radius * 0.35, radius * 1.65);
      dctx.strokeStyle = 'rgba(242, 232, 213, 0.16)';
      dctx.lineWidth = 1.4;
      dctx.beginPath();
      dctx.arc(cxp, cyp, cr, 0, Math.PI * 2);
      dctx.stroke();
    }
    dctx.restore();
  }

  ctx.drawImage(discCanvas, cx - radius, cy - radius);
  return canvas;
}

function paintNebulaPocket(ctx, cx, cy, radius, world) {
  const rng = createRng(world.seed + 9);
  for (let i = 0; i < 9; i += 1) {
    const ox = rng.range(-radius * 0.48, radius * 0.48);
    const oy = rng.range(-radius * 0.48, radius * 0.48);
    const rr = rng.range(radius * 0.55, radius * 1.05);
    const grad = ctx.createRadialGradient(cx + ox, cy + oy, rr * 0.08, cx + ox, cy + oy, rr);
    grad.addColorStop(0, 'rgba(244, 200, 109, 0.28)');
    grad.addColorStop(0.55, 'rgba(180, 114, 46, 0.16)');
    grad.addColorStop(1, 'rgba(18, 22, 34, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  // Golden dust motes inside the shoal
  ctx.fillStyle = 'rgba(255, 228, 162, 0.72)';
  for (let i = 0; i < 28; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(8, radius * 0.92);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rng.range(0.9, 2.2), 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintDerelictStation(ctx, cx, cy, radius, lx, ly) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.atan2(ly, lx) + 0.5);

  // Broken twin antenna booms
  ctx.strokeStyle = '#7389a6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-radius * 1.1, 0);
  ctx.lineTo(radius * 1.15, 0);
  ctx.moveTo(0, -radius * 0.92);
  ctx.lineTo(0, radius * 0.86);
  ctx.stroke();

  // Solar wing fragments
  ctx.fillStyle = '#253954';
  ctx.strokeStyle = '#9bb8d6';
  ctx.lineWidth = 1.2;
  ctx.fillRect(-radius * 1.05, -10, 26, 20);
  ctx.strokeRect(-radius * 1.05, -10, 26, 20);
  ctx.fillRect(radius * 0.42, -10, 22, 20);
  ctx.strokeRect(radius * 0.42, -10, 22, 20);

  // Central brass octagonal hub + dish
  ctx.fillStyle = '#33445c';
  ctx.strokeStyle = '#ebb047';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ebb047';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintHeliopauseGate(ctx, cx, cy, radius) {
  ctx.save();
  ctx.translate(cx, cy);

  // Ethereal core swirl
  const core = ctx.createRadialGradient(0, 0, 4, 0, 0, radius * 0.88);
  core.addColorStop(0, 'rgba(248, 226, 166, 0.95)');
  core.addColorStop(0.38, 'rgba(61, 217, 196, 0.55)');
  core.addColorStop(0.75, 'rgba(24, 62, 92, 0.25)');
  core.addColorStop(1, 'rgba(7, 12, 23, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  ctx.fill();

  // Outer carved brass monolith ring with 6 pylons
  ctx.strokeStyle = '#ebb047';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#3dd9c4';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const x1 = Math.cos(a) * radius * 0.64;
    const y1 = Math.sin(a) * radius * 0.64;
    const x2 = Math.cos(a) * radius * 0.98;
    const y2 = Math.sin(a) * radius * 0.98;
    ctx.strokeStyle = '#f2e8d5';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

export function createPlanetSpriteCache(sector) {
  const cache = new Map();
  for (const world of sector.worlds) {
    cache.set(world.id, buildPlanetSprite(world));
  }
  return cache;
}
