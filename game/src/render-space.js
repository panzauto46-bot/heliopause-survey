// Layered deep-space viewport renderer: parallax cosmos, celestial bodies, trajectories, scanner, ship, and astrolabe minimap.

import { PALETTE, SECTOR, SHIP } from './config.js';
import { estimateFuelRange, predictOrbitalTrajectory } from './flight-physics.js';
import { getEffectiveScanRange } from './scanner.js';

export function renderSpaceScene(ctx, width, height, state) {
  const { sector, ship, camera, scanner, unlocks, tideRadius, time, sprites, effects, mode } = state;
  const isChartMode = mode === 'starchart';

  // Deep astronomical indigo backdrop with subtle warm radial gradient toward star
  ctx.fillStyle = PALETTE.voidBg;
  ctx.fillRect(0, 0, width, height);

  // Parallax starfield
  drawParallaxStars(ctx, width, height, sector.stars, camera, time);

  // World-space transform
  ctx.save();
  ctx.translate(width / 2 + camera.shakeX, height / 2 + camera.shakeY);
  if (camera.shakeAngle !== 0) ctx.rotate(camera.shakeAngle);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // Volumetric nebula clouds
  drawNebulae(ctx, sector.nebulae);

  // Engraved astrolabe zone rings & radial meridian hairlines
  drawAstrolabeGrid(ctx, isChartMode);

  // Expanding Solar Tide thermal hazard wavefront
  drawSolarTideWave(ctx, tideRadius, time);

  // Orbital paths for each world
  drawWorldOrbits(ctx, sector.worlds, isChartMode);

  // Binary Saffron Star (Solis-A + Solis-B)
  drawBinaryStar(ctx, sector.star, time);

  // Asteroid clusters
  drawAsteroids(ctx, sector.asteroids, time);

  // Planets, rings, gravity wells, and scan progress arcs
  for (const world of sector.worlds) {
    drawWorldEntity(ctx, world, sprites.get(world.id), ship, time, isChartMode);
  }

  // Revealed cloaked anomalies
  for (const anomaly of sector.anomalies) {
    if (!anomaly.revealed) continue;
    drawAnomalyBeacon(ctx, anomaly, time, isChartMode);
  }

  // Carrier Relay Meridian (home dock)
  drawCarrierMeridian(ctx, sector.carrier, time, isChartMode);

  // Fuel-range dashed circle & ballistic gravity-assisted trajectory forecast
  drawFuelRangeAndTrajectory(ctx, ship, sector, unlocks, isChartMode);

  // Directional active scanner cone & sonar pulse
  drawScannerCone(ctx, ship, scanner, unlocks, time);

  // Particles & drift trail
  drawShipTrail(ctx, ship);
  drawWorldParticles(ctx, effects.particles);

  // Iconic twin-boom ISV Orrery-4 surveyor vessel
  drawSurveyShip(ctx, ship, time, isChartMode);

  // World-space floating telemetry callouts
  drawWorldCallouts(ctx, effects.callouts, camera.zoom);

  ctx.restore();

  // Bottom-left circular Astrolabe Sector Minimap (always crisp on HUD)
  if (!isChartMode) {
    drawSectorMinimap(ctx, width, height, sector, ship, tideRadius, unlocks, time);
  } else {
    drawChartLegendOverlay(ctx, width, height);
  }
}

function drawParallaxStars(ctx, width, height, stars, camera, time) {
  const span = 2200;
  for (const s of stars) {
    let sx = ((s.x - camera.x * s.parallax) % span + span) % span;
    let sy = ((s.y - camera.y * s.parallax) % span + span) % span;
    sx = (sx / span) * (width + 120) - 60;
    sy = (sy / span) * (height + 120) - 60;
    const twinkle = 0.72 + 0.28 * Math.sin(time * s.twinkleSpeed + s.phase);
    ctx.globalAlpha = s.alpha * twinkle;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawNebulae(ctx, nebulae) {
  for (const n of nebulae) {
    const grad = ctx.createRadialGradient(n.x, n.y, n.radius * 0.1, n.x, n.y, n.radius);
    grad.addColorStop(0, n.innerColor);
    grad.addColorStop(0.55, n.outerColor);
    grad.addColorStop(1, 'rgba(7, 12, 23, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawAstrolabeGrid(ctx, isChartMode) {
  const rings = [
    { r: SECTOR.innerZoneRadius, label: 'INNER SAFFRON CORONA' },
    { r: SECTOR.midZoneRadius, label: 'SHATTERED BELT' },
    { r: SECTOR.outerRadius, label: 'HELIOPAUSE BOUNDARY' },
  ];

  // Radial meridian ticks
  ctx.strokeStyle = isChartMode ? 'rgba(242, 232, 213, 0.08)' : 'rgba(242, 232, 213, 0.045)';
  ctx.lineWidth = isChartMode ? 3 : 1;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 260, Math.sin(a) * 260);
    ctx.lineTo(Math.cos(a) * SECTOR.outerRadius, Math.sin(a) * SECTOR.outerRadius);
    ctx.stroke();
  }

  for (const ring of rings) {
    ctx.strokeStyle = isChartMode ? 'rgba(235, 176, 71, 0.28)' : 'rgba(235, 176, 71, 0.12)';
    ctx.lineWidth = isChartMode ? 4 : 1.4;
    ctx.setLineDash([14, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isChartMode) {
      ctx.fillStyle = 'rgba(235, 176, 71, 0.72)';
      ctx.font = '700 44px "Cascadia Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ring.label, 0, -ring.r + 56);
    }
  }
}

function drawSolarTideWave(ctx, tideRadius, time) {
  // Subtle warm danger fill inside the expanding Solar Tide
  const grad = ctx.createRadialGradient(0, 0, Math.max(40, tideRadius * 0.52), 0, 0, tideRadius + 24);
  grad.addColorStop(0, 'rgba(234, 89, 78, 0.02)');
  grad.addColorStop(0.84, 'rgba(234, 89, 78, 0.09)');
  grad.addColorStop(0.97, 'rgba(235, 134, 62, 0.26)');
  grad.addColorStop(1, 'rgba(234, 89, 78, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, tideRadius + 24, 0, Math.PI * 2);
  ctx.fill();

  const pulse = 0.55 + 0.3 * Math.sin(time * 3.1);
  ctx.strokeStyle = `rgba(234, 89, 78, ${pulse.toFixed(2)})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, tideRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWorldOrbits(ctx, worlds, isChartMode) {
  ctx.strokeStyle = isChartMode ? 'rgba(242, 232, 213, 0.13)' : 'rgba(242, 232, 213, 0.05)';
  ctx.lineWidth = isChartMode ? 2.5 : 1;
  for (const w of worlds) {
    ctx.beginPath();
    ctx.arc(0, 0, w.orbitDist, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawBinaryStar(ctx, star, time) {
  // Primary amber giant (Solis-A)
  const corona = ctx.createRadialGradient(0, 0, star.primaryRadius * 0.5, 0, 0, star.primaryRadius * 2.9);
  corona.addColorStop(0, 'rgba(255, 240, 200, 0.98)');
  corona.addColorStop(0.28, 'rgba(242, 166, 62, 0.72)');
  corona.addColorStop(0.6, 'rgba(218, 92, 42, 0.22)');
  corona.addColorStop(1, 'rgba(7, 12, 23, 0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(0, 0, star.primaryRadius * 2.9, 0, Math.PI * 2);
  ctx.fill();

  const core = ctx.createRadialGradient(-18, -18, 12, 0, 0, star.primaryRadius);
  core.addColorStop(0, '#fff9e6');
  core.addColorStop(0.55, '#f6be58');
  core.addColorStop(1, '#d96926');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, star.primaryRadius, 0, Math.PI * 2);
  ctx.fill();

  // Companion cerulean dwarf (Solis-B) orbiting smoothly
  const compA = star.companionAngle + time * 0.18;
  const cx = Math.cos(compA) * star.companionOrbit;
  const cy = Math.sin(compA) * star.companionOrbit;
  const cGlow = ctx.createRadialGradient(cx, cy, 6, cx, cy, star.companionRadius * 2.5);
  cGlow.addColorStop(0, 'rgba(220, 250, 255, 0.96)');
  cGlow.addColorStop(0.36, 'rgba(74, 214, 224, 0.52)');
  cGlow.addColorStop(1, 'rgba(7, 12, 23, 0)');
  ctx.fillStyle = cGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, star.companionRadius * 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d4fbff';
  ctx.beginPath();
  ctx.arc(cx, cy, star.companionRadius * 0.65, 0, Math.PI * 2);
  ctx.fill();
}

function drawAsteroids(ctx, asteroids, time) {
  for (const rock of asteroids) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.rot + time * rock.spin);
    const v = Math.round(78 * rock.shade);
    ctx.fillStyle = `rgb(${v}, ${Math.round(v * 0.95)}, ${Math.round(v * 1.06)})`;
    ctx.strokeStyle = 'rgba(242, 232, 213, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    rock.shape.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawWorldEntity(ctx, world, sprite, ship, time, isChartMode) {
  const distToShip = Math.hypot(world.x - ship.x, world.y - ship.y);

  // Gravity well contour rings (stronger when close or in Star Chart)
  const wellAlpha = isChartMode ? 0.24 : distToShip < world.gravityRadius * 1.45 ? 0.22 : 0.08;
  ctx.strokeStyle = world.skimFuel
    ? `rgba(235, 176, 71, ${wellAlpha})`
    : `rgba(61, 217, 196, ${wellAlpha})`;
  ctx.lineWidth = isChartMode ? 3.5 : 1.1;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.arc(world.x, world.y, world.gravityRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Back half of planetary rings (if ringed)
  if (world.hasRings && !world.isGate) {
    drawPlanetaryRingHalf(ctx, world, true);
  }

  // Cached offscreen shaded planet sprite
  if (sprite) {
    ctx.drawImage(sprite, world.x - sprite.width / 2, world.y - sprite.height / 2);
  }

  // Animated resonance shimmer & interstellar rift rays on the Heliopause Gate
  if (world.isGate) {
    ctx.save();
    ctx.translate(world.x, world.y);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + time * 0.12;
      const len = world.radius * (i % 2 === 0 ? 1.85 : 1.42);
      const grad = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      grad.addColorStop(0, 'rgba(244, 206, 118, 0.34)');
      grad.addColorStop(1, 'rgba(61, 217, 196, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = i % 2 === 0 ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * world.radius * 0.45, Math.sin(a) * world.radius * 0.45);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.stroke();
    }
    const pulseR = world.radius * (1.06 + 0.1 * Math.sin(time * 2.4));
    ctx.strokeStyle = 'rgba(235, 176, 71, 0.68)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    // Orbiting harmonic key nodes
    for (let k = 0; k < 3; k += 1) {
      const ka = time * 0.85 + (k * Math.PI * 2) / 3;
      const kx = Math.cos(ka) * (world.radius + 22);
      const ky = Math.sin(ka) * (world.radius + 22);
      ctx.fillStyle = PALETTE.amber;
      ctx.beginPath();
      ctx.arc(kx, ky, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Front half of planetary rings with realistic overlap
  if (world.hasRings && !world.isGate) {
    drawPlanetaryRingHalf(ctx, world, false);
  }

  // Scan progress arc around world
  if (world.scanProgress > 0 && !world.scanned) {
    ctx.strokeStyle = PALETTE.verdigris;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(world.x, world.y, world.radius + 14, -Math.PI / 2, -Math.PI / 2 + world.scanProgress * Math.PI * 2);
    ctx.stroke();
  }

  // Charted marker & world nameplate with clean backing pill so text never overlaps rings
  const labelScale = isChartMode ? 4.4 : 1;
  const labelOffset = world.radius + (isChartMode ? 36 * labelScale : 34);
  ctx.save();
  ctx.translate(world.x, world.y + labelOffset);
  ctx.font = `700 ${Math.round(13 * labelScale)}px "Bahnschrift", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  const statusGlyph = world.scanned ? '✓ ' : world.isGate ? '◈ ' : '○ ';
  const titleText = `${statusGlyph}${world.name}`;
  const titleW = ctx.measureText(titleText).width;
  const padX = 8 * labelScale;
  const pillH = (isChartMode ? 22 : 34) * labelScale;
  ctx.fillStyle = 'rgba(7, 12, 23, 0.76)';
  ctx.beginPath();
  ctx.roundRect(-titleW / 2 - padX, -14 * labelScale, titleW + padX * 2, pillH, 4 * labelScale);
  ctx.fill();

  ctx.fillStyle = world.scanned ? PALETTE.verdigris : world.isGate ? PALETTE.amber : PALETTE.ivory;
  ctx.fillText(titleText, 0, 0);

  if (!isChartMode) {
    const remainingSites = world.surfaceSites.filter((s) => !s.drilled).length;
    const subText = world.skimFuel
      ? 'Fuel Skim Band'
      : world.landable
        ? remainingSites > 0
          ? `Rover Landable · ${remainingSites} site${remainingSites > 1 ? 's' : ''}`
          : 'Surface Surveyed'
        : world.subtitle;
    ctx.font = '500 10.5px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = PALETTE.ivoryMuted;
    ctx.fillText(subText, 0, 14);
  }
  ctx.restore();
}

function drawPlanetaryRingHalf(ctx, world, backHalf) {
  ctx.save();
  ctx.translate(world.x, world.y);
  ctx.rotate(world.ringTilt ?? -0.32);
  ctx.scale(1, 0.34);

  const start = backHalf ? Math.PI : 0;
  const end = backHalf ? Math.PI * 2 : Math.PI;
  const bands = [
    { r: world.radius * 1.48, w: world.radius * 0.24, col: 'rgba(244, 199, 123, 0.44)' },
    { r: world.radius * 1.78, w: world.radius * 0.16, col: 'rgba(205, 134, 82, 0.34)' },
    { r: world.radius * 2.04, w: world.radius * 0.08, col: 'rgba(242, 232, 213, 0.25)' },
  ];
  for (const b of bands) {
    ctx.strokeStyle = b.col;
    ctx.lineWidth = b.w;
    ctx.beginPath();
    ctx.arc(0, 0, b.r, start, end);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAnomalyBeacon(ctx, anomaly, time, isChartMode) {
  const pulse = 1 + 0.25 * Math.sin(time * 3.8 + anomaly.pulsePhase);
  ctx.save();
  ctx.translate(anomaly.x, anomaly.y);

  ctx.strokeStyle = anomaly.scanned ? 'rgba(61, 217, 196, 0.7)' : 'rgba(199, 141, 245, 0.85)';
  ctx.lineWidth = isChartMode ? 5 : 2;
  ctx.beginPath();
  ctx.arc(0, 0, 18 * pulse * (isChartMode ? 2.4 : 1), 0, Math.PI * 2);
  ctx.stroke();

  // Diamond beacon core
  const s = isChartMode ? 24 : 9;
  ctx.fillStyle = anomaly.scanned ? PALETTE.verdigris : PALETTE.violet;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s, 0);
  ctx.lineTo(0, s);
  ctx.lineTo(-s, 0);
  ctx.closePath();
  ctx.fill();

  const scale = isChartMode ? 3.2 : 1;
  ctx.font = `700 ${Math.round(11.5 * scale)}px "Cascadia Mono", Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.fillStyle = anomaly.scanned ? PALETTE.verdigris : PALETTE.violet;
  ctx.fillText(anomaly.scanned ? `✓ ${anomaly.name}` : `✦ ${anomaly.name}`, 0, 26 * scale);
  ctx.restore();
}

function drawCarrierMeridian(ctx, carrier, time, isChartMode) {
  ctx.save();
  ctx.translate(carrier.x, carrier.y);

  // Safe dock perimeter ring
  ctx.strokeStyle = 'rgba(61, 217, 196, 0.42)';
  ctx.lineWidth = isChartMode ? 4 : 1.6;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, carrier.dockRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Rotating habitat ring & central docking spine
  ctx.save();
  ctx.rotate(time * 0.24);
  ctx.strokeStyle = '#9db4cc';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.lineTo(34, 0);
  ctx.moveTo(0, -34);
  ctx.lineTo(0, 34);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#25384f';
  ctx.strokeStyle = PALETTE.ivory;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const scale = isChartMode ? 3.3 : 1;
  ctx.font = `700 ${Math.round(12 * scale)}px "Bahnschrift", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.verdigris;
  ctx.fillText('⌂ Carrier Meridian (Refuel & Bank)', 0, 52 * scale);
  ctx.restore();
}

function drawFuelRangeAndTrajectory(ctx, ship, sector, unlocks, isChartMode) {
  // Dashed fuel-range circle around ship
  const fuelRange = estimateFuelRange(ship, unlocks);
  ctx.strokeStyle = ship.fuel < 26 ? 'rgba(234, 89, 78, 0.36)' : 'rgba(235, 176, 71, 0.22)';
  ctx.lineWidth = isChartMode ? 4.5 : 1.3;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, fuelRange, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Predicted ballistic trajectory under real gravity
  const arc = predictOrbitalTrajectory(ship, sector, isChartMode ? 64 : 38, 0.085);
  if (arc.length > 2) {
    ctx.strokeStyle = ship.slingshotCharge > 0.45 ? 'rgba(235, 176, 71, 0.85)' : 'rgba(242, 232, 213, 0.42)';
    ctx.lineWidth = isChartMode ? 5 : 1.8;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    for (const pt of arc) ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small horizon tick markers every 10 steps
    ctx.fillStyle = PALETTE.amber;
    for (let i = 9; i < arc.length; i += 10) {
      ctx.beginPath();
      ctx.arc(arc[i].x, arc[i].y, isChartMode ? 9 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Optional player-clicked route waypoint line
  if (ship.waypoint) {
    ctx.strokeStyle = 'rgba(61, 217, 196, 0.52)';
    ctx.lineWidth = isChartMode ? 4 : 1.4;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(ship.waypoint.x, ship.waypoint.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = PALETTE.verdigris;
    ctx.lineWidth = isChartMode ? 5 : 2;
    ctx.beginPath();
    ctx.arc(ship.waypoint.x, ship.waypoint.y, isChartMode ? 36 : 11, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawScannerCone(ctx, ship, scanner, unlocks, time) {
  const range = getEffectiveScanRange(unlocks);

  // Expanding sonar pulse ring
  if (scanner.pulseAlpha > 0.01) {
    ctx.strokeStyle = `rgba(61, 217, 196, ${(scanner.pulseAlpha * 0.65).toFixed(2)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, scanner.pulseRadius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Directional active scan cone
  if (scanner.active) {
    const startA = ship.angle - SHIP.scanHalfAngle;
    const endA = ship.angle + SHIP.scanHalfAngle;
    const grad = ctx.createRadialGradient(ship.x, ship.y, 16, ship.x, ship.y, range);
    grad.addColorStop(0, 'rgba(61, 217, 196, 0.24)');
    grad.addColorStop(0.75, 'rgba(61, 217, 196, 0.08)');
    grad.addColorStop(1, 'rgba(61, 217, 196, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.arc(ship.x, ship.y, range, startA, endA);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(61, 217, 196, 0.56)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.arc(ship.x, ship.y, range, startA, endA);
    ctx.closePath();
    ctx.stroke();

    // Sweeping radar needle inside the cone
    const sweepOffset = Math.sin(time * 5.2) * SHIP.scanHalfAngle * 0.9;
    ctx.strokeStyle = 'rgba(176, 255, 244, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(
      ship.x + Math.cos(ship.angle + sweepOffset) * range,
      ship.y + Math.sin(ship.angle + sweepOffset) * range,
    );
    ctx.stroke();
  }

  // Spectral lock reticle on target
  if (scanner.lockedTarget) {
    const t = scanner.lockedTarget.body;
    const r = (t.radius ?? 22) + 20;
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, time * 1.4, time * 1.4 + Math.PI * 0.65);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, time * 1.4 + Math.PI, time * 1.4 + Math.PI * 1.65);
    ctx.stroke();
  }
}

function drawShipTrail(ctx, ship) {
  if (ship.trail.length < 2) return;
  for (let i = 1; i < ship.trail.length; i += 1) {
    const a = ship.trail[i - 1];
    const b = ship.trail[i];
    const frac = i / ship.trail.length;
    ctx.strokeStyle = b.boost
      ? `rgba(235, 176, 71, ${(frac * 0.65).toFixed(2)})`
      : `rgba(61, 217, 196, ${(frac * 0.42).toFixed(2)})`;
    ctx.lineWidth = 1.2 + frac * 2.2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function drawWorldParticles(ctx, particles) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * Unmistakable multi-part twin-boom silhouette of the ISV Orrery-4 survey vessel:
 * ceramic-ivory nose, asymmetric twin outrigger sensor booms, brass solar vanes,
 * rotating dish antenna, and live ion exhaust plume.
 */
function drawSurveyShip(ctx, ship, time, isChartMode) {
  const scale = isChartMode ? 3.2 : 1.15;
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  ctx.scale(scale, scale);

  // Active ion plume
  if (ship.thrusting) {
    const flicker = 0.85 + 0.3 * Math.sin(time * 42);
    const plumeLen = (ship.boosting ? 30 : 21) * flicker;
    const grad = ctx.createLinearGradient(-12, 0, -12 - plumeLen, 0);
    grad.addColorStop(0, '#fff7dc');
    grad.addColorStop(0.4, PALETTE.amber);
    grad.addColorStop(1, 'rgba(235, 176, 71, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-12, -5.2);
    ctx.lineTo(-12 - plumeLen, 0);
    ctx.lineTo(-12, 5.2);
    ctx.closePath();
    ctx.fill();
  }

  // Twin outrigger solar wings & sensor booms
  ctx.fillStyle = '#253954';
  ctx.strokeStyle = '#8cb7d9';
  ctx.lineWidth = 1;
  ctx.fillRect(-10, -17, 13, 6);
  ctx.strokeRect(-10, -17, 13, 6);
  ctx.fillRect(-10, 11, 13, 6);
  ctx.strokeRect(-10, 11, 13, 6);

  // Twin forward needle booms (distinctive silhouette)
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, -11);
  ctx.lineTo(14, -7.5);
  ctx.moveTo(-6, 11);
  ctx.lineTo(14, 7.5);
  ctx.stroke();

  // Central ceramic-ivory surveyor fuselage
  ctx.fillStyle = PALETTE.ivory;
  ctx.strokeStyle = '#2a374b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(5, -7);
  ctx.lineTo(-12, -6);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-12, 6);
  ctx.lineTo(5, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Amber cockpit canopy & brass dorsal survey dish
  ctx.fillStyle = '#1e354d';
  ctx.beginPath();
  ctx.ellipse(7, 0, 5.2, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = PALETTE.verdigris;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(-4, 0, 3.6, -0.9 + Math.sin(time * 2) * 0.4, 0.9 + Math.sin(time * 2) * 0.4);
  ctx.stroke();

  // Skimming shield glow when scooping fuel
  if (ship.skimming) {
    ctx.strokeStyle = 'rgba(235, 176, 71, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawWorldCallouts(ctx, callouts, zoom) {
  const fontPx = Math.round(13 / Math.max(0.25, zoom));
  ctx.font = `700 ${fontPx}px "Cascadia Mono", Consolas, monospace`;
  ctx.textAlign = 'center';
  for (const c of callouts) {
    ctx.globalAlpha = Math.min(1, c.life / 0.6);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, c.x, c.y);
  }
  ctx.globalAlpha = 1;
}

function drawSectorMinimap(ctx, width, height, sector, ship, tideRadius, unlocks, time) {
  const radius = 84;
  const cx = 16 + radius;
  const cy = height - 16 - radius;
  const mapScale = (radius - 10) / SECTOR.outerRadius;

  ctx.save();
  // Machined brass astrolabe bezel
  ctx.fillStyle = 'rgba(9, 15, 28, 0.9)';
  ctx.strokeStyle = 'rgba(235, 176, 71, 0.45)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Concentric zone rings
  ctx.strokeStyle = 'rgba(242, 232, 213, 0.14)';
  ctx.lineWidth = 1;
  for (const r of [SECTOR.innerZoneRadius, SECTOR.midZoneRadius]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * mapScale, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Expanding Solar Tide boundary
  ctx.strokeStyle = 'rgba(234, 89, 78, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, tideRadius * mapScale, 0, Math.PI * 2);
  ctx.stroke();

  // Binary star dot
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Carrier Meridian dock dot
  ctx.fillStyle = PALETTE.verdigris;
  ctx.fillRect(cx + sector.carrier.x * mapScale - 2.5, cy + sector.carrier.y * mapScale - 2.5, 5, 5);

  // Worlds
  for (const w of sector.worlds) {
    const wx = cx + w.x * mapScale;
    const wy = cy + w.y * mapScale;
    ctx.fillStyle = w.isGate ? PALETTE.amber : w.scanned ? PALETTE.verdigris : PALETTE.ivory;
    ctx.beginPath();
    ctx.arc(wx, wy, w.isGate ? 4 : w.radius > 75 ? 3.4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Revealed anomalies
  for (const a of sector.anomalies) {
    if (!a.revealed) continue;
    ctx.fillStyle = a.scanned ? PALETTE.verdigris : PALETTE.violet;
    ctx.beginPath();
    ctx.arc(cx + a.x * mapScale, cy + a.y * mapScale, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuel range indicator around ship on minimap
  const fuelR = estimateFuelRange(ship, unlocks) * mapScale;
  const sx = cx + ship.x * mapScale;
  const sy = cy + ship.y * mapScale;
  ctx.strokeStyle = 'rgba(235, 176, 71, 0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(sx, sy, Math.min(radius - 6, fuelR), 0, Math.PI * 2);
  ctx.stroke();

  // Player ship chevron
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(5.5, 0);
  ctx.lineTo(-4, -3.4);
  ctx.lineTo(-4, 3.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Subtle top label inside rim
  ctx.font = '700 9.5px "Cascadia Mono", Consolas, monospace';
  ctx.fillStyle = PALETTE.ivoryMuted;
  ctx.textAlign = 'center';
  const blink = Math.sin(time * 2) > 0 ? 'SECTOR ASTROLABE' : 'PRESS [M] CHART';
  ctx.fillText(blink, cx, cy - radius + 13);
  ctx.restore();
}

function drawChartLegendOverlay(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(11, 18, 32, 0.9)';
  ctx.strokeStyle = 'rgba(235, 176, 71, 0.45)';
  ctx.lineWidth = 1.2;
  const bx = 16;
  const by = height - 114;
  ctx.beginPath();
  ctx.roundRect(bx, by, 256, 96, 6);
  ctx.fill();
  ctx.stroke();

  ctx.font = '700 12px "Bahnschrift", "Segoe UI", sans-serif';
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('ASTROLABE LEGEND', bx + 12, by + 22);

  ctx.font = '500 11px "Cascadia Mono", Consolas, monospace';
  ctx.fillStyle = PALETTE.ivory;
  ctx.fillText('Amber Ring : Fuel Range', bx + 12, by + 44);
  ctx.fillText('Red Ring   : Solar Tide', bx + 12, by + 63);
  ctx.fillText('✓ / ◈      : Scanned / Gate', bx + 12, by + 82);
  ctx.restore();
}
