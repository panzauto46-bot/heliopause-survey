// Event-driven Expedition Field Log tracking orbital charts, rover cores, Rift Keys, and score.

import { UNLOCKS } from './config.js';

export function createFieldLog(totalTargets) {
  const entries = [];
  const listeners = new Set();
  let score = 0;
  let orbitalCount = 0;
  let surfaceCores = 0;
  let riftKeys = 0;

  function emit() {
    const snapshot = getSnapshot();
    for (const fn of listeners) fn(snapshot);
  }

  function getSnapshot() {
    return {
      entries,
      score,
      orbitalCount,
      surfaceCores,
      riftKeys,
      totalTargets,
    };
  }

  function recordOrbitalWorld(world) {
    const d = world.orbitalDiscovery;
    const unlock = d.unlockId ? UNLOCKS[d.unlockId] : null;
    const entry = {
      id: `world-${world.id}`,
      kind: 'orbital',
      title: `${world.name} — ${d.title}`,
      note: d.note,
      points: d.points,
      unlockLabel: unlock ? `${unlock.label}: ${unlock.shortTag}` : null,
    };
    entries.unshift(entry);
    score += d.points;
    orbitalCount += 1;
    emit();
    return entry;
  }

  function recordSurfaceSite(world, site) {
    const entry = {
      id: `site-${site.id}`,
      kind: 'surface',
      title: `${site.name} (${world.name})`,
      note: site.note,
      points: site.points,
      unlockLabel: site.grantsRiftKey ? `Rift Key Acquired (${riftKeys + 1} / 3)` : '+18% Synthesized Ship Fuel',
    };
    entries.unshift(entry);
    score += site.points;
    surfaceCores += 1;
    if (site.grantsRiftKey) riftKeys += 1;
    emit();
    return entry;
  }

  function recordAnomaly(anomaly) {
    const entry = {
      id: `anom-${anomaly.id}`,
      kind: 'anomaly',
      title: anomaly.name,
      note: anomaly.note,
      points: anomaly.points,
      unlockLabel: `+${anomaly.fuelBonus}% Reserve Propellant`,
    };
    entries.unshift(entry);
    score += anomaly.points;
    orbitalCount += 1;
    emit();
    return entry;
  }

  return {
    subscribe(fn) {
      listeners.add(fn);
      fn(getSnapshot());
      return () => listeners.delete(fn);
    },
    getSnapshot,
    recordOrbitalWorld,
    recordSurfaceSite,
    recordAnomaly,
  };
}
