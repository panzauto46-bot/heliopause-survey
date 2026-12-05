// Event-driven HUD & screen-stack controller updating telemetry gauges, field log, toasts, and overlays.

import { UNLOCKS } from './config.js';
import { getZoneName } from './sector-generator.js';

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function createHudController(callbacks) {
  const el = {
    hudLayer: document.getElementById('hud-layer'),
    vesselTitle: document.getElementById('vessel-title'),
    zonePill: document.getElementById('zone-pill'),
    res1Label: document.getElementById('res1-label'),
    res1Value: document.getElementById('res1-value'),
    res1Fill: document.getElementById('res1-fill'),
    res2Label: document.getElementById('res2-label'),
    res2Value: document.getElementById('res2-value'),
    res2Fill: document.getElementById('res2-fill'),
    res3Label: document.getElementById('res3-label'),
    res3Value: document.getElementById('res3-value'),
    res3Fill: document.getElementById('res3-fill'),
    stat1K: document.getElementById('stat1-k'),
    stat1V: document.getElementById('stat1-v'),
    stat2K: document.getElementById('stat2-k'),
    stat2V: document.getElementById('stat2-v'),
    stat3K: document.getElementById('stat3-k'),
    stat3V: document.getElementById('stat3-v'),
    modeBanner: document.getElementById('mode-banner'),
    modeBannerTitle: document.getElementById('mode-banner-title'),
    modeBannerSub: document.getElementById('mode-banner-sub'),
    toast: document.getElementById('discovery-toast'),
    toastKicker: document.getElementById('toast-kicker'),
    toastTitle: document.getElementById('toast-title'),
    toastEffect: document.getElementById('toast-effect'),
    logProgress: document.getElementById('log-progress'),
    logList: document.getElementById('field-log-list'),
    targetCard: document.getElementById('target-card'),
    targetName: document.getElementById('target-name'),
    targetTag: document.getElementById('target-tag'),
    targetDetail: document.getElementById('target-detail'),
    targetScanTrack: document.getElementById('target-scan-track'),
    targetScanFill: document.getElementById('target-scan-fill'),
    capabilitiesTray: document.getElementById('capabilities-tray'),
    contextPrompt: document.getElementById('context-prompt'),
    btnChart: document.getElementById('btn-chart'),
    btnAudio: document.getElementById('btn-audio'),
    screenTitle: document.getElementById('screen-title'),
    btnLaunch: document.getElementById('btn-launch'),
    btnReseed: document.getElementById('btn-reseed'),
    screenDebrief: document.getElementById('screen-debrief'),
    debriefKicker: document.getElementById('debrief-kicker'),
    debriefTitle: document.getElementById('debrief-title'),
    debriefSummary: document.getElementById('debrief-summary'),
    debriefDiscoveries: document.getElementById('debrief-discoveries'),
    debriefCores: document.getElementById('debrief-cores'),
    debriefFuel: document.getElementById('debrief-fuel'),
    debriefScore: document.getElementById('debrief-score'),
    debriefLogHighlights: document.getElementById('debrief-log-highlights'),
    btnRestart: document.getElementById('btn-restart'),
    btnContinue: document.getElementById('btn-continue'),
  };

  let toastTimer = 0;

  el.btnLaunch.addEventListener('click', () => callbacks.onLaunch());
  el.btnReseed.addEventListener('click', () => callbacks.onReseed());
  el.btnChart.addEventListener('click', () => callbacks.onToggleChart());
  el.btnAudio.addEventListener('click', () => callbacks.onToggleAudio());
  el.btnRestart.addEventListener('click', () => callbacks.onRestart());
  el.btnContinue.addEventListener('click', () => callbacks.onContinue());

  function setScreen(screen) {
    el.screenTitle.classList.toggle('hidden', screen !== 'title');
    el.screenDebrief.classList.toggle('hidden', screen !== 'debrief');
    el.hudLayer.classList.toggle('hidden', screen === 'title');
    if (screen === 'title') el.btnLaunch.focus();
    if (screen === 'debrief') el.btnRestart.focus();
  }

  function updateSeedLabel(seed) {
    el.btnReseed.textContent = `Sector Seed #${seed}`;
  }

  function renderFieldLog(snapshot) {
    el.logProgress.textContent = `${snapshot.orbitalCount} / ${snapshot.totalTargets} · ${snapshot.score} pts`;
    el.stat3V.textContent = `${snapshot.riftKeys} / 3`;

    el.logList.replaceChildren();
    if (snapshot.entries.length === 0) {
      const li = document.createElement('li');
      li.className = 'log-entry kind-empty';
      li.textContent = 'No field readings logged yet. Approach any world and hold [Space] to sweep the directional radar cone.';
      el.logList.appendChild(li);
      return;
    }

    for (const item of snapshot.entries.slice(0, 8)) {
      const li = document.createElement('li');
      li.className = `log-entry kind-${item.kind}`;

      const head = document.createElement('div');
      head.className = 'log-head';
      const title = document.createElement('span');
      title.className = 'log-title';
      title.textContent = item.title;
      const pts = document.createElement('span');
      pts.className = 'log-pts mono';
      pts.textContent = `+${item.points}`;
      head.append(title, pts);

      const note = document.createElement('div');
      note.className = 'log-note';
      note.textContent = item.note;

      li.append(head, note);
      if (item.unlockLabel) {
        const unlock = document.createElement('div');
        unlock.className = 'log-unlock mono';
        unlock.textContent = `↳ ${item.unlockLabel}`;
        li.appendChild(unlock);
      }
      el.logList.appendChild(li);
    }
  }

  function renderCapabilities(unlocks) {
    el.capabilitiesTray.replaceChildren();
    for (const id of unlocks) {
      const info = UNLOCKS[id];
      if (!info) continue;
      const chip = document.createElement('span');
      chip.className = 'cap-chip mono';
      chip.textContent = `${info.label} · ${info.shortTag}`;
      el.capabilitiesTray.appendChild(chip);
    }
  }

  function showDiscoveryToast(kicker, title, effect, durationSec = 4.2) {
    el.toastKicker.textContent = kicker;
    el.toastTitle.textContent = title;
    el.toastEffect.textContent = effect;
    el.toast.classList.remove('hidden');
    toastTimer = durationSec;
  }

  function stepToast(dt) {
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) {
        el.toast.classList.add('hidden');
      }
    }
  }

  function updateTelemetry(state) {
    const { mode, ship, surface, timeRemaining, missionDuration, logSnapshot, scanner, nearestWorld, surfaceStatus } = state;

    if (mode === 'surface' && surface) {
      const { rover, world, style } = surface;
      el.vesselTitle.textContent = 'Moth Rover-6';
      el.zonePill.textContent = world.name;
      el.modeBanner.classList.remove('hidden');
      el.modeBannerTitle.textContent = 'Surface Expedition';
      el.modeBannerSub.textContent = `${world.name} · ${style.gravityLabel}`;

      el.res1Label.textContent = 'Rover Battery';
      el.res1Value.textContent = `${Math.round(rover.battery)}%`;
      el.res1Fill.style.width = `${rover.battery}%`;
      el.res1Value.classList.toggle('gauge-danger', rover.battery < 22);

      el.res2Label.textContent = 'Suit Oxygen';
      el.res2Value.textContent = `${Math.round(rover.oxygen)}%`;
      el.res2Fill.style.width = `${rover.oxygen}%`;
      el.res2Value.classList.toggle('gauge-danger', rover.oxygen < 25);

      el.res3Label.textContent = 'Orbiter Fuel';
      el.res3Value.textContent = `${Math.round(ship.fuel)}%`;
      el.res3Fill.style.width = `${ship.fuel}%`;

      el.stat1K.textContent = 'Speed';
      el.stat1V.textContent = `${Math.round(Math.hypot(rover.vx, rover.vy))} km/h`;
      const drilled = world.surfaceSites.filter((s) => s.drilled).length;
      el.stat2K.textContent = 'Cores';
      el.stat2V.textContent = `${drilled} / ${world.surfaceSites.length}`;
      el.stat3K.textContent = 'Rift Keys';
      el.stat3V.textContent = `${logSnapshot.riftKeys} / 3`;

      // Target card for active surface site
      const site = surfaceStatus?.nearbySite ?? world.surfaceSites.find((s) => !s.drilled);
      if (site) {
        el.targetCard.classList.remove('hidden');
        el.targetName.textContent = site.name;
        el.targetTag.textContent = site.grantsRiftKey ? 'Rift Key' : 'Core Site';
        const d = Math.round(Math.hypot(rover.x - site.x, rover.y - site.y));
        el.targetDetail.textContent = d <= 64
          ? 'In drill range — hold [Space] to extract sample & synthesize ship fuel.'
          : `${d}m away — drive Moth Rover within 64m to deploy seismic drill.`;
        el.targetScanTrack.classList.toggle('hidden', site.drillProgress <= 0);
        el.targetScanFill.style.width = `${Math.round(site.drillProgress * 100)}%`;
      } else {
        el.targetCard.classList.remove('hidden');
        el.targetName.textContent = 'Surface Complete';
        el.targetTag.textContent = 'Ready';
        el.targetDetail.textContent = 'All surface samples collected. Return to Lander Pad and press [E] to launch.';
        el.targetScanTrack.classList.add('hidden');
      }

      el.contextPrompt.textContent = surfaceStatus?.nearLander
        ? '[E] Launch to Orbit · [WASD] Drive Rover · Battery & O2 Recharging'
        : surfaceStatus?.nearbySite
          ? 'Hold [Space] Seismic Core-Drill · [WASD] Drive · Return to Lander [E]'
          : '[WASD] Drive Moth Rover · Follow Radar Pings to Core Sites · [E] Launch at Lander';
      return;
    }

    // Space / Star Chart mode telemetry
    const distFromStar = Math.hypot(ship.x, ship.y);
    el.vesselTitle.textContent = 'ISV Orrery-4';
    el.zonePill.textContent = getZoneName(distFromStar);

    if (mode === 'starchart') {
      el.modeBanner.classList.remove('hidden');
      el.modeBannerTitle.textContent = 'Astrolabe Star Chart';
      el.modeBannerSub.textContent = 'Click to plot route · [M] Return to Helm';
    } else if (ship.inSolarTide) {
      el.modeBanner.classList.remove('hidden');
      el.modeBannerTitle.textContent = 'Solar Tide Thermal Warning';
      el.modeBannerSub.textContent = 'Fly outward past the crimson wavefront';
    } else {
      el.modeBanner.classList.add('hidden');
    }

    el.res1Label.textContent = ship.skimming ? 'Propellant (Skimming!)' : 'Propellant';
    el.res1Value.textContent = `${Math.round(ship.fuel)}%`;
    el.res1Fill.style.width = `${ship.fuel}%`;
    el.res1Value.classList.toggle('gauge-danger', ship.fuel < 22);

    el.res2Label.textContent = ship.docking ? 'Hull (Dock Repair)' : 'Hull Integrity';
    el.res2Value.textContent = `${Math.round(ship.hull)}%`;
    el.res2Fill.style.width = `${ship.hull}%`;
    el.res2Value.classList.toggle('gauge-danger', ship.hull < 28);

    const tidePct = (timeRemaining / missionDuration) * 100;
    el.res3Label.textContent = 'Solar Tide Window';
    el.res3Value.textContent = formatClock(timeRemaining);
    el.res3Fill.style.width = `${Math.max(0, Math.min(100, tidePct))}%`;
    el.res3Value.classList.toggle('gauge-danger', timeRemaining < 45);

    el.stat1K.textContent = 'Vel';
    el.stat1V.textContent = `${Math.round(Math.hypot(ship.vx, ship.vy))} m/s`;
    el.stat2K.textContent = 'Dist';
    el.stat2V.textContent = `${(distFromStar / 500).toFixed(2)} AU`;
    el.stat3K.textContent = 'Rift Keys';
    el.stat3V.textContent = `${logSnapshot.riftKeys} / 3`;

    // Target card in space
    const lockedBody = scanner.lockedTarget?.body ?? nearestWorld?.world ?? null;
    if (lockedBody) {
      el.targetCard.classList.remove('hidden');
      el.targetName.textContent = lockedBody.name;
      el.targetTag.textContent = lockedBody.scanned ? 'Surveyed' : lockedBody.zone ?? 'Anomaly';
      if (!lockedBody.scanned) {
        el.targetDetail.textContent = 'Hold [Space] or Right-Click to sweep directional radar and log discovery.';
        el.targetScanTrack.classList.toggle('hidden', lockedBody.scanProgress <= 0);
        el.targetScanFill.style.width = `${Math.round((lockedBody.scanProgress ?? 0) * 100)}%`;
      } else if (lockedBody.isGate) {
        el.targetDetail.textContent = logSnapshot.riftKeys >= 3
          ? 'All 3 Rift Keys aligned! Press [E] to activate the Heliopause Gate.'
          : `Requires 3 Rift Keys from planetary rover digs (${logSnapshot.riftKeys}/3 found).`;
        el.targetScanTrack.classList.add('hidden');
      } else if (lockedBody.landable) {
        const left = lockedBody.surfaceSites.filter((s) => !s.drilled).length;
        el.targetDetail.textContent = left > 0
          ? `Orbital scan complete. Fly close & press [E] to deploy Moth Rover (${left} surface site${left > 1 ? 's' : ''}).`
          : 'Orbital and surface surveys complete.';
        el.targetScanTrack.classList.add('hidden');
      } else {
        el.targetDetail.textContent = lockedBody.skimFuel
          ? 'Skim the outer golden band to scoop propellant directly into tanks.'
          : lockedBody.orbitalDiscovery?.note ?? lockedBody.note ?? 'Survey complete.';
        el.targetScanTrack.classList.add('hidden');
      }
    } else {
      el.targetCard.classList.add('hidden');
    }

    // Contextual bottom action bar
    if (ship.docking) {
      el.contextPrompt.textContent = logSnapshot.orbitalCount >= 5
        ? 'Docked at Carrier Meridian · Refueling · Press [E] to Bank Expedition Victory'
        : `Docked at Carrier Meridian · Refueling & Repairing · Log ${5 - logSnapshot.orbitalCount} more worlds to bank survey`;
    } else if (nearestWorld && nearestWorld.world.isGate && nearestWorld.dist < nearestWorld.world.radius + 95) {
      el.contextPrompt.textContent = logSnapshot.riftKeys >= 3
        ? 'Heliopause Gate Resonating! Press [E] to Trigger Interstellar Breakthrough'
        : `Heliopause Gate Locked · Collect ${3 - logSnapshot.riftKeys} more Rift Key(s) via Rover Expeditions`;
    } else if (nearestWorld && nearestWorld.world.landable && nearestWorld.dist < nearestWorld.world.radius + 78) {
      el.contextPrompt.textContent = `Orbiting ${nearestWorld.world.name} · Press [E] to Deploy Moth Rover · [Space] Scan`;
    } else if (ship.skimming) {
      el.contextPrompt.textContent = 'Corona Fuel Skimming Active · Propellant Rising · [Shift] Afterburner · [M] Star Chart';
    } else {
      el.contextPrompt.textContent = '[WASD] Thrust · [Shift] Boost · [Space] Scan Cone · [E] Land / Dock · [M] Star Chart';
    }
  }

  function showDebrief({ kicker, title, summary, snapshot, fuelLeft, allowContinue }) {
    el.debriefKicker.textContent = kicker;
    el.debriefTitle.textContent = title;
    el.debriefSummary.textContent = summary;
    el.debriefDiscoveries.textContent = `${snapshot.orbitalCount} / ${snapshot.totalTargets}`;
    el.debriefCores.textContent = String(snapshot.surfaceCores);
    el.debriefFuel.textContent = `${Math.round(fuelLeft)}%`;
    el.debriefScore.textContent = String(snapshot.score);

    el.debriefLogHighlights.replaceChildren();
    for (const item of snapshot.entries.slice(0, 6)) {
      const li = document.createElement('li');
      li.textContent = `${item.title} (+${item.points} pts)`;
      el.debriefLogHighlights.appendChild(li);
    }

    el.btnContinue.classList.toggle('hidden', !allowContinue);
    setScreen('debrief');
  }

  function setAudioLabel(muted) {
    el.btnAudio.textContent = muted ? 'Muted [V]' : 'Audio [V]';
  }

  return {
    setScreen,
    updateSeedLabel,
    renderFieldLog,
    renderCapabilities,
    showDiscoveryToast,
    stepToast,
    updateTelemetry,
    showDebrief,
    setAudioLabel,
  };
}
