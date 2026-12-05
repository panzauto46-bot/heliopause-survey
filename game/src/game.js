// Main application coordinator for HELIOPAUSE: fixed-timestep simulation, mode switching, and render loop.

import { FIXED_DT, SECTOR, SHIP, UNLOCKS } from './config.js';
import { createAudioEngine } from './audio.js';
import { createCamera, snapCamera, stepCamera } from './camera.js';
import { createEffects } from './effects.js';
import { createFieldLog } from './field-log.js';
import { createShipState, stepShipPhysics } from './flight-physics.js';
import { createHudController } from './hud.js';
import { createInputController } from './input.js';
import { createPlanetSpriteCache } from './planet-textures.js';
import { renderSpaceScene } from './render-space.js';
import { renderSurfaceScene } from './render-surface.js';
import { createScannerState, findNearestInteractableWorld, stepOrbitalScanner } from './scanner.js';
import { generateSector } from './sector-generator.js';
import { runShotScenario } from './shots.js';
import { createSurfaceExpedition, stepSurfaceRover } from './surface-rover.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const urlParams = new URLSearchParams(window.location.search);
const shotParam = urlParams.get('shot');
let currentSeed = Number(urlParams.get('seed')) || 42;

let viewWidth = window.innerWidth;
let viewHeight = window.innerHeight;

let mode = 'title'; // 'title' | 'space' | 'starchart' | 'surface' | 'debrief'
let sector = null;
let sprites = null;
let ship = null;
let scanner = null;
let fieldLog = null;
let unlocks = new Set();
let surface = null;
let surfaceStatus = null;
let timeElapsed = 0;
let visualTime = 0;
let accumulator = 0;
let lastFrameMs = performance.now();
let victoryAchieved = false;

const camera = createCamera(0, 0);
const effects = createEffects(camera);
const audio = createAudioEngine();

const hud = createHudController({
  onLaunch() {
    audio.unlock();
    audio.playTransition();
    startExpedition();
  },
  onReseed() {
    currentSeed = ((currentSeed * 7 + 13) % 997) + 1;
    initWorld(currentSeed);
    hud.updateSeedLabel(currentSeed);
  },
  onToggleChart() {
    if (mode === 'space') {
      mode = 'starchart';
      audio.playTransition();
    } else if (mode === 'starchart') {
      mode = 'space';
      audio.playTransition();
    }
  },
  onToggleAudio() {
    const muted = audio.toggleMute();
    hud.setAudioLabel(muted);
  },
  onRestart() {
    audio.unlock();
    initWorld(currentSeed);
    startExpedition();
  },
  onContinue() {
    mode = 'space';
    hud.setScreen('play');
  },
});

const input = createInputController(canvas, camera, {
  onUserGesture() {
    audio.unlock();
  },
  onInteract() {
    handleInteract();
  },
  onToggleChart() {
    if (mode === 'space') {
      mode = 'starchart';
      audio.playTransition();
    } else if (mode === 'starchart') {
      mode = 'space';
      audio.playTransition();
    }
  },
  onToggleAudio() {
    hud.setAudioLabel(audio.toggleMute());
  },
  onRestart() {
    if (mode === 'debrief' || mode === 'space' || mode === 'surface' || mode === 'starchart') {
      initWorld(currentSeed);
      startExpedition();
    }
  },
  onCanvasClick(worldPt) {
    if (mode === 'starchart' || mode === 'space') {
      ship.waypoint = { x: worldPt.x, y: worldPt.y };
      effects.addCallout(worldPt.x, worldPt.y - 16, 'WAYPOINT PLOTTED', '#3dd9c4');
    }
  },
});

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewWidth = window.innerWidth;
  viewHeight = window.innerHeight;
  canvas.width = Math.floor(viewWidth * dpr);
  canvas.height = Math.floor(viewHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function initWorld(seed) {
  sector = generateSector(seed);
  sprites = createPlanetSpriteCache(sector);
  ship = createShipState(sector.carrier);
  scanner = createScannerState();
  unlocks = new Set();
  surface = null;
  surfaceStatus = null;
  timeElapsed = 0;
  victoryAchieved = false;
  effects.clear();

  fieldLog = createFieldLog(sector.totalDiscoveries);
  fieldLog.subscribe((snapshot) => hud.renderFieldLog(snapshot));
  hud.renderCapabilities(unlocks);
  hud.updateSeedLabel(seed);

  snapCamera(camera, ship.x, ship.y, 0.92);
}

function startExpedition() {
  mode = 'space';
  hud.setScreen('play');
}

function getCurrentTideRadius() {
  const frac = Math.min(1, timeElapsed / SECTOR.missionDurationSec);
  return SECTOR.initialTideRadius + (SECTOR.finalTideRadius - SECTOR.initialTideRadius) * frac;
}

function handleInteract() {
  if (mode === 'title') {
    audio.unlock();
    startExpedition();
    return;
  }
  if (mode === 'debrief') return;

  if (mode === 'surface' && surface) {
    const d = Math.hypot(surface.rover.x, surface.rover.y);
    if (d <= surface.lander.launchRadius) {
      // Launch Moth Rover back to orbiting ISV Orrery-4
      const w = surface.world;
      ship.x = w.x + w.radius + 36;
      ship.y = w.y - 18;
      ship.vx = 28;
      ship.vy = -12;
      surface = null;
      surfaceStatus = null;
      mode = 'space';
      effects.clear();
      snapCamera(camera, ship.x, ship.y, 1.0);
      audio.playTransition();
      hud.showDiscoveryToast('Orbit Achieved', `Departed ${w.name}`, 'Surface data uploaded to Field Log', 3.0);
    } else {
      effects.addCallout(surface.rover.x, surface.rover.y - 24, 'RETURN TO LANDER PAD', '#ebb047');
    }
    return;
  }

  if (mode === 'space' || mode === 'starchart') {
    const snap = fieldLog.getSnapshot();

    // Check docking victory at Carrier Meridian
    if (ship.docking && snap.orbitalCount >= 5) {
      victoryAchieved = true;
      mode = 'debrief';
      audio.playDiscovery();
      hud.showDebrief({
        kicker: 'SURVEY BANKED AT CARRIER MERIDIAN',
        title: 'Expedition Complete',
        summary: `You safely returned the ISV Orrery-4 with ${snap.orbitalCount} charted bodies and ${snap.surfaceCores} planetary core samples before the Solar Tide sealed the inner lanes.`,
        snapshot: snap,
        fuelLeft: ship.fuel,
        allowContinue: true,
      });
      return;
    }

    // Check Heliopause Gate or landable world
    const nearest = findNearestInteractableWorld(ship, sector);
    if (!nearest) return;

    if (nearest.world.isGate && nearest.dist < nearest.world.radius + 100) {
      if (snap.riftKeys >= 3) {
        victoryAchieved = true;
        mode = 'debrief';
        audio.playDiscovery();
        hud.showDebrief({
          kicker: 'HELIOPAUSE MONOLITH UNLOCKED · 3 / 3 RIFT KEYS',
          title: 'Interstellar Breakthrough',
          summary: 'With all three harmonic Rift Keys aligned, the Heliopause Gate folds open beyond the Saffron Binary, carrying your complete expedition dossier into interstellar space.',
          snapshot: snap,
          fuelLeft: ship.fuel,
          allowContinue: false,
        });
      } else {
        effects.addCallout(nearest.world.x, nearest.world.y - 90, `NEED ${3 - snap.riftKeys} MORE RIFT KEY(S)`, '#ebb047');
      }
      return;
    }

    if (nearest.world.landable && nearest.dist < nearest.world.radius + SHIP.landRadiusPadding) {
      surface = createSurfaceExpedition(nearest.world);
      mode = 'surface';
      audio.setThrust(0);
      audio.playTransition();
      effects.clear();
      snapCamera(camera, surface.rover.x, surface.rover.y, 1.18);
      hud.showDiscoveryToast(
        'Moth Rover Deployed',
        nearest.world.name,
        'Drive to pulsing sites & hold [Space] to drill core samples (+18% Ship Fuel each)',
        4.2,
      );
    }
  }
}

function stepSimulation(sampledInput, dt) {
  visualTime += dt;
  if (mode === 'title' || mode === 'debrief') {
    stepCamera(camera, ship.x, ship.y, 0, 0, 0.88, dt, dt);
    return;
  }

  timeElapsed += dt;
  const tideRadius = getCurrentTideRadius();
  const timeRemaining = Math.max(0, SECTOR.missionDurationSec - timeElapsed);

  if (mode === 'surface' && surface) {
    surfaceStatus = stepSurfaceRover(surface, sampledInput, ship, fieldLog, effects, audio, dt);
    if (surfaceStatus.completedDiscovery) {
      const d = surfaceStatus.completedDiscovery;
      hud.showDiscoveryToast('Surface Sample Logged', d.title, d.unlockLabel ?? d.note, 4.4);
    }
    effects.step(dt);
    stepCamera(camera, surface.rover.x, surface.rover.y, surface.rover.vx, surface.rover.vy, 1.18, dt, dt);

    if (surface.rover.oxygen <= 0) {
      // Emergency auto-recall to orbiter at hull cost
      ship.hull = Math.max(10, ship.hull - 20);
      surface = null;
      mode = 'space';
      snapCamera(camera, ship.x, ship.y, 1.0);
      hud.showDiscoveryToast('Emergency Recall', 'Suit O2 Depleted', 'Auto-launched to ISV Orrery-4 (-20% Hull)', 4.0);
    }
  } else {
    stepShipPhysics(ship, sampledInput, sector, unlocks, tideRadius, dt, effects, audio);
    const discovery = stepOrbitalScanner(scanner, ship, sampledInput, sector, unlocks, fieldLog, effects, audio, dt);
    if (discovery) {
      hud.renderCapabilities(unlocks);
      const unlockText = discovery.unlockLabel ?? discovery.note;
      hud.showDiscoveryToast('Discovery Logged', discovery.title, unlockText, 4.5);
    }
    effects.step(dt);

    const targetZoom = mode === 'starchart' ? Math.min(viewWidth, viewHeight) / (SECTOR.outerRadius * 2.18) : 1.0;
    const camGoalX = mode === 'starchart' ? 0 : ship.x;
    const camGoalY = mode === 'starchart' ? 0 : ship.y;
    stepCamera(camera, camGoalX, camGoalY, ship.vx, ship.vy, targetZoom, dt, dt);
  }

  hud.stepToast(dt);

  // Check failure conditions (hull destroyed, solar tide expired, or stranded with 0 fuel & stopped)
  if (!victoryAchieved && !shotParam) {
    const stranded = mode !== 'surface' && ship.fuel <= 0.05 && Math.hypot(ship.vx, ship.vy) < 8 && !ship.docking && !ship.skimming;
    if (ship.hull <= 0 || timeRemaining <= 0 || stranded) {
      const reason = ship.hull <= 0
        ? 'The hull of ISV Orrery-4 buckled under thermal and kinetic stress.'
        : timeRemaining <= 0
          ? 'The Perihelion Solar Tide enveloped the sector before the survey could exit.'
          : 'Propellant tanks ran dry far from any skimming band or docking carrier.';
      mode = 'debrief';
      audio.setThrust(0);
      hud.showDebrief({
        kicker: 'EXPEDITION SIGNAL LOST',
        title: 'Drift Recorded',
        summary: reason,
        snapshot: fieldLog.getSnapshot(),
        fuelLeft: ship.fuel,
        allowContinue: false,
      });
    }
  }
}

function renderFrame() {
  const tideRadius = getCurrentTideRadius();
  const timeRemaining = Math.max(0, SECTOR.missionDurationSec - timeElapsed);
  const nearestWorld = mode === 'surface' ? null : findNearestInteractableWorld(ship, sector);

  if (mode === 'surface' && surface) {
    renderSurfaceScene(ctx, viewWidth, viewHeight, {
      surface,
      camera,
      time: visualTime,
      effects,
    });
  } else {
    renderSpaceScene(ctx, viewWidth, viewHeight, {
      sector,
      ship,
      camera,
      scanner,
      unlocks,
      tideRadius,
      time: visualTime,
      sprites,
      effects,
      mode,
    });
  }

  hud.updateTelemetry({
    mode,
    ship,
    surface,
    timeRemaining,
    missionDuration: SECTOR.missionDurationSec,
    logSnapshot: fieldLog.getSnapshot(),
    scanner,
    nearestWorld,
    surfaceStatus,
  });
}

function frameLoop(nowMs) {
  const realDt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  const scale = effects.consumeTimeScale(realDt);
  accumulator += realDt * scale;

  const sampled = input.sample(viewWidth, viewHeight);
  while (accumulator >= FIXED_DT) {
    stepSimulation(sampled, FIXED_DT);
    accumulator -= FIXED_DT;
  }

  renderFrame();
  requestAnimationFrame(frameLoop);
}

// Bootstrap
resizeCanvas();
window.addEventListener('resize', resizeCanvas);
initWorld(currentSeed);

if (shotParam) {
  runShotScenario(shotParam, {
    sector,
    ship,
    scanner,
    unlocks,
    fieldLog,
    camera,
    hud,
    effects,
    startExpedition,
    stepSimulation,
    setTimeElapsed(sec) {
      timeElapsed = sec;
    },
    setChartMode(enabled) {
      mode = enabled ? 'starchart' : 'space';
    },
    enterSurfaceWithState(nextSurface) {
      surface = nextSurface;
      mode = 'surface';
    },
  });
  renderFrame();
  // Keep a gentle idle paint so headless browser screenshot waits cleanly on settled frame
  requestAnimationFrame(() => renderFrame());
} else {
  hud.setScreen('title');
  requestAnimationFrame(frameLoop);
}
