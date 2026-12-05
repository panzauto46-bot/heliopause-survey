// Zero-asset procedural Web Audio synthesizer for thruster rumble, sonar pings, and discovery chimes.

export function createAudioEngine() {
  let ctx = null;
  let muted = false;
  let thrustGain = null;
  let thrustFilter = null;

  function ensureContext() {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      setupThrusterBed();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function setupThrusterBed() {
    if (!ctx) return;
    const bufferSize = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      channel[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    thrustFilter = ctx.createBiquadFilter();
    thrustFilter.type = 'lowpass';
    thrustFilter.frequency.value = 180;

    thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;

    source.connect(thrustFilter);
    thrustFilter.connect(thrustGain);
    thrustGain.connect(ctx.destination);
    source.start();
  }

  function playTone(freqStart, freqEnd, duration, type = 'sine', volume = 0.08, delay = 0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    isMuted() {
      return muted;
    },

    toggleMute() {
      muted = !muted;
      if (muted && thrustGain && ctx) {
        thrustGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      }
      return muted;
    },

    unlock() {
      ensureContext();
    },

    setThrust(intensity) {
      if (muted || !thrustGain || !ctx) return;
      const target = Math.max(0, Math.min(1, intensity)) * 0.055;
      thrustGain.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
      if (thrustFilter) {
        thrustFilter.frequency.setTargetAtTime(140 + intensity * 380, ctx.currentTime, 0.08);
      }
    },

    playPing() {
      playTone(620, 960, 0.28, 'sine', 0.055);
    },

    playDiscovery() {
      playTone(440, 440, 0.32, 'triangle', 0.075, 0);
      playTone(554.37, 554.37, 0.36, 'triangle', 0.075, 0.09);
      playTone(659.25, 659.25, 0.48, 'sine', 0.085, 0.18);
    },

    playSlingshot() {
      playTone(220, 540, 0.34, 'sine', 0.065);
    },

    playImpact() {
      playTone(150, 55, 0.2, 'sawtooth', 0.08);
    },

    playTransition() {
      playTone(320, 480, 0.24, 'triangle', 0.06);
    },
  };
}
