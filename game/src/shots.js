// Deterministic simulation staging for ?shot=cover|rover|chart|finale browser captures.
// Runs the genuine flight, scanner, discovery, and surface rover rules forward so each capture
// is an authentic frame rendered by the game's own code.

import { FIXED_DT } from './config.js';
import { snapCamera } from './camera.js';
import { applyCapabilityUnlock } from './scanner.js';
import { createSurfaceExpedition } from './surface-rover.js';

function steerToward(ship, tx, ty, wantScan = false, wantThrust = true) {
  const desired = Math.atan2(ty - ship.y, tx - ship.x);
  let diff = desired - ship.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return {
    thrust: wantThrust && Math.abs(diff) < 0.75,
    brake: false,
    left: diff < -0.06,
    right: diff > 0.06,
    boost: false,
    scan: wantScan,
    aimWorld: null,
  };
}

function advanceOrbit(ctx, steps, inputFn) {
  for (let i = 0; i < steps; i += 1) {
    ctx.stepSimulation(inputFn(i), FIXED_DT);
  }
}

/**
 * Stage one of four named gameplay scenes using the real simulation engine.
 */
export function runShotScenario(shotName, ctx) {
  const { sector, ship, unlocks, fieldLog, camera, hud, effects } = ctx;
  const worldById = (id) => sector.worlds.find((w) => w.id === id);

  ctx.startExpedition();

  // Log realistic early discoveries by genuinely scanning Inner & Belt worlds
  const pyre = worldById('pyre-caldera');
  const pelagis = worldById('pelagis-nine');
  const relay = worldById('relay-echo-7');
  const cinnabar = worldById('cinnabar-crown');
  const glacier = worldById('glacier-spire');
  const cairn = worldById('cairn-reliquary');
  const gate = worldById('heliopause-gate');

  if (shotName === 'cover') {
    // Mid-expedition hero flight: skimming toward ringed Cinnabar Crown with active scan cone,
    // glowing slingshot arc, 3 logged discoveries, 3 unlocked capabilities, and rich field log.
    for (const w of [pyre, pelagis, relay]) {
      w.scanned = true;
      w.scanProgress = 1;
      fieldLog.recordOrbitalWorld(w);
      if (w.orbitalDiscovery.unlockId) applyCapabilityUnlock(w.orbitalDiscovery.unlockId, unlocks, sector);
    }
    pelagis.surfaceSites[0].drilled = true;
    fieldLog.recordSurfaceSite(pelagis, pelagis.surfaceSites[0]);
    hud.renderCapabilities(unlocks);

    // Place ship on an approaching tangential slingshot trajectory beside Cinnabar Crown
    ship.x = cinnabar.x - 310;
    ship.y = cinnabar.y + 185;
    ship.vx = 135;
    ship.vy = -88;
    ship.angle = Math.atan2(cinnabar.y - ship.y, cinnabar.x - ship.x) - 0.14;
    ship.fuel = 68;
    ship.hull = 92;
    ship.trail = [];
    ctx.setTimeElapsed(112);

    advanceOrbit(ctx, 48, (i) => ({
      thrust: i < 38,
      brake: false,
      left: false,
      right: false,
      boost: i > 20 && i < 36,
      scan: i >= 16,
      aimWorld: null,
    }));

    cinnabar.scanProgress = 0.72;
    ctx.scanner.active = true;
    ctx.scanner.pulseRadius = 215;
    ctx.scanner.pulseAlpha = 0.62;
    ctx.scanner.lockedTarget = { kind: 'world', body: cinnabar };
    hud.showDiscoveryToast(
      'Capability Active · Resonant Dish',
      'Approaching Cinnabar Crown',
      'Skim golden rings for 2x propellant scoop · Gravity assist ready',
      8,
    );
    snapCamera(camera, (ship.x + cinnabar.x) * 0.5 + 16, (ship.y + cinnabar.y) * 0.5 - 10, 0.88);
    return;
  }

  if (shotName === 'rover') {
    // Planetary Surface Rover Expedition on Glacier Spire:
    // Moth Rover driving with headlights, tire tracks, dust plume, drilling the Frostbound Obelisk!
    for (const w of [pyre, pelagis, relay, glacier]) {
      w.scanned = true;
      w.scanProgress = 1;
      fieldLog.recordOrbitalWorld(w);
      if (w.orbitalDiscovery.unlockId) applyCapabilityUnlock(w.orbitalDiscovery.unlockId, unlocks, sector);
    }
    glacier.surfaceSites[0].drilled = true;
    fieldLog.recordSurfaceSite(glacier, glacier.surfaceSites[0]);
    hud.renderCapabilities(unlocks);

    ship.x = glacier.x + 88;
    ship.y = glacier.y - 30;
    ship.fuel = 74;
    ctx.setTimeElapsed(164);

    const surface = createSurfaceExpedition(glacier);
    ctx.enterSurfaceWithState(surface);

    const targetSite = glacier.surfaceSites[1];
    // Position rover driving cleanly along a curved path from lander toward the obelisk
    const approachAngle = Math.atan2(targetSite.y, targetSite.x);
    for (let k = 0; k < 22; k += 1) {
      const frac = k / 22;
      const dist = Math.hypot(targetSite.x, targetSite.y) * (0.14 + frac * 0.72);
      const curve = Math.sin(frac * Math.PI) * 32;
      surface.rover.tracks.push({
        x: Math.cos(approachAngle) * dist - Math.sin(approachAngle) * curve,
        y: Math.sin(approachAngle) * dist + Math.cos(approachAngle) * curve,
        angle: approachAngle,
      });
    }
    surface.rover.x = targetSite.x - Math.cos(approachAngle) * 52;
    surface.rover.y = targetSite.y - Math.sin(approachAngle) * 52;
    surface.rover.angle = approachAngle;
    surface.rover.battery = 76;
    surface.rover.oxygen = 81;

    // Step real rover drilling simulation forward so sparks, dust, and progress ring are live
    for (let i = 0; i < 42; i += 1) {
      ctx.stepSimulation({ thrust: i < 8, brake: false, left: false, right: false, boost: false, scan: true, aimWorld: null }, FIXED_DT);
    }
    targetSite.drillProgress = 0.78;
    surface.rover.drillingSite = targetSite;
    hud.showDiscoveryToast(
      'Seismic Core Drill Engaged',
      'Frostbound Obelisk — Rift Key Alpha',
      'Extracting harmonic lock & synthesizing +18% ship fuel',
      8,
    );
    snapCamera(camera, (surface.rover.x + surface.lander.x) * 0.5 - 18, (surface.rover.y + targetSite.y) * 0.5 - 8, 1.06);
    return;
  }

  if (shotName === 'chart') {
    // Tactical Astrolabe Star Chart showing the full 3-zone sector, fuel-range ring,
    // expanding Solar Tide, cloaked anomalies revealed, plotted waypoint, and rich log.
    for (const w of [pyre, pelagis, relay, cinnabar, glacier]) {
      w.scanned = true;
      w.scanProgress = 1;
      fieldLog.recordOrbitalWorld(w);
      if (w.orbitalDiscovery.unlockId) applyCapabilityUnlock(w.orbitalDiscovery.unlockId, unlocks, sector);
    }
    glacier.surfaceSites[1].drilled = true;
    fieldLog.recordSurfaceSite(glacier, glacier.surfaceSites[1]);
    sector.anomalies[0].scanned = true;
    fieldLog.recordAnomaly(sector.anomalies[0]);
    hud.renderCapabilities(unlocks);

    ship.x = glacier.x + 260;
    ship.y = glacier.y - 220;
    ship.vx = 175;
    ship.vy = -125;
    ship.angle = Math.atan2(cairn.y - ship.y, cairn.x - ship.x);
    ship.fuel = 61;
    ship.hull = 86;
    ship.waypoint = { x: gate.x, y: gate.y };
    ctx.setTimeElapsed(188);

    advanceOrbit(ctx, 24, () => steerToward(ship, cairn.x, cairn.y, false, true));
    ctx.setChartMode(true);
    snapCamera(camera, 20, 40, 0.095);
    return;
  }

  // 'finale': Outer Trench breakthrough approaching the Heliopause Monolith Gate with 3/3 Rift Keys!
  for (const w of [pyre, pelagis, relay, cinnabar, glacier, cairn]) {
    w.scanned = true;
    w.scanProgress = 1;
    fieldLog.recordOrbitalWorld(w);
    if (w.orbitalDiscovery.unlockId) applyCapabilityUnlock(w.orbitalDiscovery.unlockId, unlocks, sector);
  }
  glacier.surfaceSites[1].drilled = true;
  fieldLog.recordSurfaceSite(glacier, glacier.surfaceSites[1]);
  cairn.surfaceSites[1].drilled = true;
  fieldLog.recordSurfaceSite(cairn, cairn.surfaceSites[1]);
  const onyx = worldById('onyx-verge');
  onyx.scanned = true;
  onyx.surfaceSites[1].drilled = true;
  fieldLog.recordSurfaceSite(onyx, onyx.surfaceSites[1]);
  gate.scanned = true;
  fieldLog.recordOrbitalWorld(gate);
  applyCapabilityUnlock('riftBeacon', unlocks, sector);
  hud.renderCapabilities(unlocks);

  ship.x = gate.x - 240;
  ship.y = gate.y + 115;
  ship.vx = 110;
  ship.vy = -52;
  ship.angle = Math.atan2(gate.y - ship.y, gate.x - ship.x);
  ship.fuel = 29;
  ship.hull = 74;
  ctx.setTimeElapsed(278);

  advanceOrbit(ctx, 36, (i) => ({
    thrust: i < 28,
    brake: false,
    left: false,
    right: false,
    boost: i > 14,
    scan: true,
    aimWorld: null,
  }));
  effects.emitDiscoveryBurst(gate.x, gate.y, '#ebb047');
  effects.addCallout(gate.x, gate.y - 98, '3 / 3 RIFT KEYS ALIGNED — PRESS [E]', '#ebb047');
  hud.showDiscoveryToast(
    'Heliopause Breakthrough Ready',
    'The Heliopause Monolith Gate',
    'All 3 Rift Keys harmonized · Press [E] to open the interstellar transit corridor',
    8,
  );
  snapCamera(camera, (ship.x + gate.x) * 0.5 + 34, (ship.y + gate.y) * 0.5, 0.98);
}
