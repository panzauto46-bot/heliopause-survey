// Newtonian orbital flight physics, gravity-assist slingshots, fuel skimming, and trajectory forecast.

import { SECTOR, SHIP } from './config.js';
import { clamp, wrapAngle } from './rng.js';

export function createShipState(carrier) {
  return {
    x: carrier.x + 76,
    y: carrier.y - 42,
    vx: 26,
    vy: -14,
    angle: -0.45,
    angularVel: 0,
    fuel: SHIP.maxFuel,
    hull: SHIP.maxHull,
    thrusting: false,
    boosting: false,
    braking: false,
    rcsDir: 0,
    skimming: false,
    docking: false,
    inSolarTide: false,
    slingshotCharge: 0,
    slingshotFlash: 0,
    trail: [],
    waypoint: null,
  };
}

/**
 * Compute combined gravitational acceleration at (x, y) from the binary star and every world.
 */
export function computeGravityAt(x, y, sector) {
  let ax = 0;
  let ay = 0;
  let dominantWorld = null;
  let maxPull = 0;

  // Binary star pull
  const sdx = sector.star.x - x;
  const sdy = sector.star.y - y;
  const sd2 = sdx * sdx + sdy * sdy;
  const sd = Math.sqrt(sd2) || 1;
  if (sd < sector.star.gravityRadius * 1.8) {
    const pull = sector.star.gravity / Math.max(sd2, 18500);
    ax += (sdx / sd) * pull;
    ay += (sdy / sd) * pull;
  }

  // Planetary gravity wells
  for (const world of sector.worlds) {
    const dx = world.x - x;
    const dy = world.y - y;
    const d2 = dx * dx + dy * dy;
    const maxR = world.gravityRadius;
    if (d2 > maxR * maxR) continue;
    const d = Math.sqrt(d2) || 1;
    const falloff = clamp(1 - d / maxR, 0, 1);
    const pull = (world.gravity / Math.max(d2, world.radius * world.radius * 1.45)) * (0.35 + 0.65 * falloff);
    ax += (dx / d) * pull;
    ay += (dy / d) * pull;
    if (pull > maxPull) {
      maxPull = pull;
      dominantWorld = { world, dist: d, dx, dy };
    }
  }

  return { ax, ay, dominantWorld };
}

export function stepShipPhysics(ship, input, sector, unlocks, tideRadius, dt, effects, audio) {
  const hasCryo = unlocks.has('cryoCondenser');
  const hasScoop = unlocks.has('coronaScoop');
  const hasSlingshot = unlocks.has('slingshotCap');
  const hasThermal = unlocks.has('thermalPlating');

  const fuelEfficiency = hasCryo ? 0.72 : 1.0;

  // Rotation: keyboard A/D or smooth pointer aim when left mouse held
  let turnCmd = 0;
  if (input.left) turnCmd -= 1;
  if (input.right) turnCmd += 1;
  if (turnCmd === 0 && input.aimWorld) {
    const desired = Math.atan2(input.aimWorld.y - ship.y, input.aimWorld.x - ship.x);
    const diff = wrapAngle(desired - ship.angle);
    if (Math.abs(diff) > 0.04) {
      turnCmd = clamp(diff * 3.8, -1, 1);
    }
  }
  ship.rcsDir = turnCmd;
  ship.angle = wrapAngle(ship.angle + turnCmd * SHIP.turnSpeed * dt);

  // Thrust & braking
  const wantsThrust = input.thrust && ship.fuel > 0.05;
  const wantsBoost = input.boost && wantsThrust && ship.fuel > 0.2;
  const wantsBrake = input.brake && ship.fuel > 0.05;
  ship.thrusting = wantsThrust;
  ship.boosting = wantsBoost;
  ship.braking = wantsBrake;

  const { ax: gravX, ay: gravY, dominantWorld } = computeGravityAt(ship.x, ship.y, sector);
  let ax = gravX;
  let ay = gravY;

  if (wantsThrust) {
    const accel = wantsBoost ? SHIP.boostAccel : SHIP.thrustAccel;
    ax += Math.cos(ship.angle) * accel;
    ay += Math.sin(ship.angle) * accel;
    const burnRate = SHIP.fuelBurnPerSec * fuelEfficiency * (wantsBoost ? SHIP.boostBurnMultiplier : 1);
    ship.fuel = Math.max(0, ship.fuel - burnRate * dt);
    effects.emitThruster(ship, wantsBoost);
    if (audio) audio.setThrust(wantsBoost ? 1 : 0.65);
  } else if (wantsBrake) {
    const spd = Math.hypot(ship.vx, ship.vy);
    if (spd > 6) {
      const decel = Math.min(spd / dt, SHIP.thrustAccel * 0.92);
      ax -= (ship.vx / spd) * decel;
      ay -= (ship.vy / spd) * decel;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurnPerSec * 0.55 * fuelEfficiency * dt);
    }
    if (audio) audio.setThrust(0.25);
  } else if (audio) {
    audio.setThrust(0);
  }

  if (Math.abs(turnCmd) > 0.35 && ship.fuel > 0) {
    effects.emitRcsPuff(ship, turnCmd);
  }

  // Gravity-assist slingshot detection when moving fast tangentially inside a planet well
  const speedBefore = Math.hypot(ship.vx, ship.vy);
  if (dominantWorld && speedBefore > 85) {
    const { world, dist, dx, dy } = dominantWorld;
    const radialX = dx / dist;
    const radialY = dy / dist;
    const velX = ship.vx / speedBefore;
    const velY = ship.vy / speedBefore;
    const tangentiality = Math.abs(radialX * velY - radialY * velX);

    if (tangentiality > 0.68 && dist < world.gravityRadius * 0.84 && dist > world.radius + 14) {
      ship.slingshotCharge = clamp(ship.slingshotCharge + dt * 1.4, 0, 1);
      const boostFactor = (hasSlingshot ? 1.4 : 1.0) * 62;
      ax += velX * boostFactor;
      ay += velY * boostFactor;
      if (ship.slingshotCharge > 0.65 && ship.slingshotFlash <= 0) {
        ship.slingshotFlash = 1.2;
        effects.addCallout(ship.x, ship.y - 26, `SLINGSHOT +${Math.round(boostFactor)} m/s`, '#ebb047');
        effects.emitSlingshotSparks(ship);
        if (audio) audio.playSlingshot();
      }
    } else {
      ship.slingshotCharge = Math.max(0, ship.slingshotCharge - dt * 1.1);
    }
  } else {
    ship.slingshotCharge = Math.max(0, ship.slingshotCharge - dt * 1.2);
  }
  ship.slingshotFlash = Math.max(0, ship.slingshotFlash - dt);

  // Integrate velocity with subtle space drag for controllable feel
  ship.vx += ax * dt;
  ship.vy += ay * dt;
  const dragFactor = Math.exp(-SHIP.linearDrag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;

  const maxAllowed = wantsBoost || ship.slingshotCharge > 0.5 ? SHIP.maxSpeed * 1.22 : SHIP.maxSpeed;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > maxAllowed) {
    ship.vx = (ship.vx / speed) * maxAllowed;
    ship.vy = (ship.vy / speed) * maxAllowed;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // Keep inside outer heliopause boundary softly
  const radialDist = Math.hypot(ship.x, ship.y);
  if (radialDist > SECTOR.outerRadius) {
    const nx = ship.x / radialDist;
    const ny = ship.y / radialDist;
    ship.x = nx * SECTOR.outerRadius;
    ship.y = ny * SECTOR.outerRadius;
    const outDot = ship.vx * nx + ship.vy * ny;
    if (outDot > 0) {
      ship.vx -= nx * outDot * 1.3;
      ship.vy -= ny * outDot * 1.3;
    }
  }

  // World & asteroid collisions + Corona Fuel Skimming
  ship.skimming = false;
  for (const world of sector.worlds) {
    const dx = ship.x - world.x;
    const dy = ship.y - world.y;
    const d = Math.hypot(dx, dy) || 1;

    if (world.skimFuel && d < world.radius * 1.85 && d > world.radius * 0.6) {
      ship.skimming = true;
      const rate = SHIP.skimFuelPerSec * (hasScoop ? 2.0 : 1.0);
      ship.fuel = Math.min(SHIP.maxFuel, ship.fuel + rate * dt);
    }

    if (world.biome !== 'nebula-pocket' && !world.isGate) {
      const minClear = world.radius + 14;
      if (d < minClear) {
        const nx = dx / d;
        const ny = dy / d;
        ship.x = world.x + nx * minClear;
        ship.y = world.y + ny * minClear;
        const impact = -(ship.vx * nx + ship.vy * ny);
        if (impact > 42) {
          ship.hull = Math.max(0, ship.hull - impact * 0.085);
          effects.addTrauma(0.45);
          effects.addCallout(ship.x, ship.y - 22, 'HULL SCRAPE', '#ea594e');
          if (audio) audio.playImpact();
        }
        ship.vx += nx * Math.max(25, impact * 1.35);
        ship.vy += ny * Math.max(25, impact * 1.35);
      }
    }
  }

  // Asteroid bumps
  for (const rock of sector.asteroids) {
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    const minDist = rock.radius + 12;
    const d2 = dx * dx + dy * dy;
    if (d2 < minDist * minDist) {
      const d = Math.sqrt(d2) || 1;
      const nx = dx / d;
      const ny = dy / d;
      ship.x = rock.x + nx * minDist;
      ship.y = rock.y + ny * minDist;
      const impact = -(ship.vx * nx + ship.vy * ny);
      if (impact > 24) {
        ship.hull = Math.max(0, ship.hull - clamp(impact * 0.09, 4, 16));
        effects.addTrauma(0.36);
        effects.triggerHitStop(0.045);
        effects.addCallout(ship.x, ship.y - 18, `-${Math.round(clamp(impact * 0.09, 4, 16))} HULL`, '#ea594e');
        if (audio) audio.playImpact();
      }
      ship.vx += nx * Math.max(30, impact * 1.5);
      ship.vy += ny * Math.max(30, impact * 1.5);
    }
  }

  // Carrier Meridian dock refuel & repair
  const carrierDist = Math.hypot(ship.x - sector.carrier.x, ship.y - sector.carrier.y);
  ship.docking = carrierDist < sector.carrier.dockRadius;
  if (ship.docking) {
    ship.fuel = Math.min(SHIP.maxFuel, ship.fuel + SHIP.dockFuelPerSec * dt);
    ship.hull = Math.min(SHIP.maxHull, ship.hull + SHIP.dockHullPerSec * (hasThermal ? 1.8 : 1) * dt);
  }

  // Solar Tide thermal zone & binary star core proximity
  const starDist = Math.hypot(ship.x, ship.y);
  ship.inSolarTide = starDist < tideRadius || starDist < sector.star.dangerRadius;
  if (ship.inSolarTide && !ship.docking) {
    const baseDmg = starDist < sector.star.dangerRadius ? 18 : 5.4;
    const mitigation = hasThermal ? 0.25 : 1.0;
    ship.hull = Math.max(0, ship.hull - baseDmg * mitigation * dt);
  }

  // Record orbital drift trail for crisp visual flight feedback
  const last = ship.trail[ship.trail.length - 1];
  if (!last || Math.hypot(ship.x - last.x, ship.y - last.y) > 9) {
    ship.trail.push({ x: ship.x, y: ship.y, boost: ship.boosting || ship.slingshotCharge > 0.5 });
    if (ship.trail.length > 56) ship.trail.shift();
  }
}

/**
 * Project the vessel's ballistic path forward under live planetary gravity so players
 * can read gravity slingshots and fuel decisions directly on the viewport.
 */
export function predictOrbitalTrajectory(ship, sector, steps = 42, stepDt = 0.085) {
  const points = [];
  let px = ship.x;
  let py = ship.y;
  let vx = ship.vx;
  let vy = ship.vy;
  const drag = Math.exp(-SHIP.linearDrag * stepDt);

  for (let i = 0; i < steps; i += 1) {
    const { ax, ay } = computeGravityAt(px, py, sector);
    vx = (vx + ax * stepDt) * drag;
    vy = (vy + ay * stepDt) * drag;
    px += vx * stepDt;
    py += vy * stepDt;
    points.push({ x: px, y: py });
  }
  return points;
}

export function estimateFuelRange(ship, unlocks) {
  const eff = unlocks.has('cryoCondenser') ? 0.72 : 1.0;
  const burnSeconds = ship.fuel / (SHIP.fuelBurnPerSec * eff);
  return clamp(burnSeconds * 145, 95, 2900);
}
