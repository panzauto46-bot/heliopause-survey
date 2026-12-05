// Top-down planetary surface renderer: topographic contours, shaded craters, fissures, lander, sites, and 6-wheel Moth Rover.

import { PALETTE, ROVER } from './config.js';

export function renderSurfaceScene(ctx, width, height, state) {
  const { surface, camera, time, effects } = state;
  const { style, rover, lander, world, craters, fissures, contours } = surface;

  // Biome regolith backdrop
  ctx.fillStyle = style.ground;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2 + camera.shakeX, height / 2 + camera.shakeY);
  if (camera.shakeAngle !== 0) ctx.rotate(camera.shakeAngle);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // Subtle coordinate survey grid
  drawSurveyGrid(ctx);

  // Topographic elevation contour loops
  ctx.strokeStyle = style.contour;
  ctx.lineWidth = 1.6;
  for (const poly of contours) {
    ctx.beginPath();
    poly.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.stroke();
  }

  // Shaded craters with sunlit rim highlights & subtle regolith rocks
  for (const c of craters) {
    ctx.fillStyle = style.craterFill;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(242, 232, 213, 0.22)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.radius, -2.5, -0.35);
    ctx.stroke();

    // Inner terraced rim
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.radius * 0.68, 0.3, 2.7);
    ctx.stroke();
  }

  // Scattered surface outcrop boulders for scale cues
  ctx.fillStyle = 'rgba(242, 232, 213, 0.11)';
  for (let i = 0; i < craters.length; i += 1) {
    const c = craters[i];
    const bx = c.x + Math.cos(i * 2.1) * (c.radius + 18);
    const by = c.y + Math.sin(i * 2.1) * (c.radius + 18);
    ctx.beginPath();
    ctx.ellipse(bx, by, 7, 4.5, i * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glowing geological fissures
  ctx.strokeStyle = style.fissure;
  ctx.lineWidth = 2.6;
  ctx.shadowColor = style.fissure;
  ctx.shadowBlur = 10;
  for (const line of fissures) {
    ctx.beginPath();
    line.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Survey perimeter ring
  ctx.strokeStyle = 'rgba(235, 176, 71, 0.34)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, ROVER.arenaRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Rover tire tracks pressed into regolith
  drawRoverTracks(ctx, rover.tracks);

  // Orbital Lander Pad (ISV Orrery-4 touchdown site)
  drawLanderPad(ctx, lander, time);

  // Surveyable surface sites (mineral veins, ruins, Rift Key obelisks)
  for (const site of world.surfaceSites) {
    drawSurfaceSite(ctx, site, style, time);
  }

  // Rover dust & drill sparks
  for (const p of effects.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Dual headlamp volumetric beam from the rover
  drawRoverHeadlamps(ctx, rover);

  // Active seismic core-drill laser beam
  if (rover.drillingSite) {
    drawSeismicDrillBeam(ctx, rover, rover.drillingSite, style.fissure, time);
  }

  // Detailed 6-wheel Moth Rover
  drawMothRover(ctx, rover);

  // Floating surface callouts
  ctx.font = '700 12.5px "Cascadia Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  for (const c of effects.callouts) {
    ctx.globalAlpha = Math.min(1, c.life / 0.6);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, c.x, c.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // Atmospheric twilight vignette framing the expedition
  const vig = ctx.createRadialGradient(width / 2, height / 2, height * 0.25, width / 2, height / 2, width * 0.72);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(4, 7, 15, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // Bottom-left compact Surface Radar Minimap
  drawSurfaceMinimap(ctx, width, height, surface, time);
}

function drawSurveyGrid(ctx) {
  ctx.strokeStyle = 'rgba(242, 232, 213, 0.045)';
  ctx.lineWidth = 1;
  const step = 120;
  for (let x = -ROVER.arenaRadius; x <= ROVER.arenaRadius; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, -ROVER.arenaRadius);
    ctx.lineTo(x, ROVER.arenaRadius);
    ctx.stroke();
  }
  for (let y = -ROVER.arenaRadius; y <= ROVER.arenaRadius; y += step) {
    ctx.beginPath();
    ctx.moveTo(-ROVER.arenaRadius, y);
    ctx.lineTo(ROVER.arenaRadius, y);
    ctx.stroke();
  }
}

function drawRoverTracks(ctx, tracks) {
  ctx.strokeStyle = 'rgba(5, 8, 14, 0.42)';
  ctx.lineWidth = 3.2;
  for (let i = 1; i < tracks.length; i += 1) {
    const a = tracks[i - 1];
    const b = tracks[i];
    if (Math.hypot(b.x - a.x, b.y - a.y) > 36) continue;
    const pa = a.angle + Math.PI / 2;
    const pb = b.angle + Math.PI / 2;
    for (const side of [-8, 8]) {
      ctx.beginPath();
      ctx.moveTo(a.x + Math.cos(pa) * side, a.y + Math.sin(pa) * side);
      ctx.lineTo(b.x + Math.cos(pb) * side, b.y + Math.sin(pb) * side);
      ctx.stroke();
    }
  }
}

function drawLanderPad(ctx, lander, time) {
  ctx.save();
  ctx.translate(lander.x, lander.y);

  // Recharge & launch pad ring
  ctx.strokeStyle = 'rgba(61, 217, 196, 0.58)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, lander.launchRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 4 lander struts
  ctx.strokeStyle = '#9aaec4';
  ctx.lineWidth = 3.2;
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 32, Math.sin(a) * 32);
    ctx.stroke();
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 32, Math.sin(a) * 32, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lander hull
  ctx.fillStyle = PALETTE.ivory;
  ctx.strokeStyle = '#263447';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Pulsing beacon light
  const alpha = 0.5 + 0.5 * Math.sin(time * 4.5);
  ctx.fillStyle = `rgba(61, 217, 196, ${alpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 11.5px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.verdigris;
  ctx.fillText('ISV Orrery-4 Lander [E Launch]', 0, 52);
  ctx.restore();
}

function drawSurfaceSite(ctx, site, style, time) {
  ctx.save();
  ctx.translate(site.x, site.y);

  const color = site.drilled
    ? PALETTE.verdigris
    : site.grantsRiftKey
      ? PALETTE.amber
      : style.fissure;

  // Pulsing target ring when undrilled
  if (!site.drilled) {
    const r = 24 + 8 * Math.sin(time * 3.4);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Distinct icon by site kind (obelisk / mineral crystal / bio spire)
  ctx.fillStyle = color;
  ctx.strokeStyle = PALETTE.ivory;
  ctx.lineWidth = 1.5;
  if (site.grantsRiftKey || site.kind === 'relic') {
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(11, -3);
    ctx.lineTo(7, 13);
    ctx.lineTo(-7, 13);
    ctx.lineTo(-11, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(12, 4);
    ctx.lineTo(0, 14);
    ctx.lineTo(-12, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Core-drill progress ring
  if (site.drillProgress > 0 && !site.drilled) {
    ctx.strokeStyle = PALETTE.ivory;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 30, -Math.PI / 2, -Math.PI / 2 + site.drillProgress * Math.PI * 2);
    ctx.stroke();
  }

  ctx.font = '700 12px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = site.drilled ? PALETTE.verdigris : PALETTE.ivory;
  ctx.fillText(site.drilled ? `✓ ${site.name}` : site.name, 0, 32);

  if (!site.drilled) {
    ctx.font = '600 10px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = site.grantsRiftKey ? PALETTE.amber : PALETTE.ivoryMuted;
    ctx.fillText(site.grantsRiftKey ? 'RIFT KEY · HOLD [SPACE] DRILL' : 'CORE SAMPLE · HOLD [SPACE]', 0, 46);
  }
  ctx.restore();
}

function drawRoverHeadlamps(ctx, rover) {
  ctx.save();
  ctx.translate(rover.x, rover.y);
  ctx.rotate(rover.angle);
  const grad = ctx.createRadialGradient(14, 0, 6, 14, 0, 220);
  grad.addColorStop(0, 'rgba(255, 240, 198, 0.34)');
  grad.addColorStop(0.55, 'rgba(235, 196, 118, 0.12)');
  grad.addColorStop(1, 'rgba(235, 196, 118, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(12, -5);
  ctx.arc(12, 0, 220, -0.42, 0.42);
  ctx.lineTo(12, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSeismicDrillBeam(ctx, rover, site, color, time) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3 + Math.sin(time * 36) * 1.2;
  ctx.beginPath();
  ctx.moveTo(rover.x + Math.cos(rover.angle) * 16, rover.y + Math.sin(rover.angle) * 16);
  ctx.lineTo(site.x, site.y);
  ctx.stroke();

  ctx.strokeStyle = PALETTE.ivory;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(site.x, site.y, 12 + (time * 40) % 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawMothRover(ctx, rover) {
  ctx.save();
  ctx.translate(rover.x, rover.y);
  ctx.rotate(rover.angle);

  // 6 articulated rover wheels
  ctx.fillStyle = '#1b2230';
  ctx.strokeStyle = '#7e8fa8';
  ctx.lineWidth = 1.2;
  for (const wx of [-11, 0, 11]) {
    for (const wy of [-12, 12]) {
      ctx.fillRect(wx - 4, wy - 2.6, 8, 5.2);
      ctx.strokeRect(wx - 4, wy - 2.6, 8, 5.2);
    }
  }

  // Chassis body (warm ceramic + brass trim)
  ctx.fillStyle = PALETTE.ivory;
  ctx.strokeStyle = '#253244';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-14, -8.5, 28, 17, 4);
  ctx.fill();
  ctx.stroke();

  // Rear solar deck
  ctx.fillStyle = '#224163';
  ctx.fillRect(-11, -5.5, 11, 11);

  // Front amber visor & drill mast
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(6, -5.5, 5, 11);

  ctx.fillStyle = PALETTE.verdigris;
  ctx.beginPath();
  ctx.arc(14, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSurfaceMinimap(ctx, width, height, surface, time) {
  const radius = 84;
  const cx = 16 + radius;
  const cy = height - 16 - radius;
  const mapScale = (radius - 10) / ROVER.arenaRadius;

  ctx.save();
  ctx.fillStyle = 'rgba(9, 15, 28, 0.9)';
  ctx.strokeStyle = 'rgba(61, 217, 196, 0.48)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Lander center dot
  ctx.fillStyle = PALETTE.verdigris;
  ctx.fillRect(cx - 3, cy - 3, 6, 6);

  // Surface sites
  for (const site of surface.world.surfaceSites) {
    ctx.fillStyle = site.drilled ? PALETTE.verdigris : site.grantsRiftKey ? PALETTE.amber : '#ff9966';
    ctx.beginPath();
    ctx.arc(cx + site.x * mapScale, cy + site.y * mapScale, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rover dot
  const rx = cx + surface.rover.x * mapScale;
  const ry = cy + surface.rover.y * mapScale;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 9.5px "Cascadia Mono", Consolas, monospace';
  ctx.fillStyle = PALETTE.ivoryMuted;
  ctx.textAlign = 'center';
  ctx.fillText(Math.sin(time * 2) > 0 ? 'SURFACE RADAR' : 'DRILL SITES [SPACE]', cx, cy - radius + 13);
  ctx.restore();
}
