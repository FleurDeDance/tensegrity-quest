/* ==========================================================================
   TENSEGRITY QUEST — Gentle Web Audio Studio Synthesizer
   Soft singing-bowl, wooden marimba & cozy chime cues (zero external files)
   ========================================================================== */

window.TQ_AUDIO = (function () {
  let ctx = null;
  let enabled = true;

  function ensureContext() {
    if (!enabled) return null;
    try {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
      }
      return ctx;
    } catch (_) {
      return null;
    }
  }

  function scheduleTone(audio, freq, duration, type, volume, delay) {
    try {
      if (!audio || audio.state !== 'running') return;
      const now = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    } catch (_) {
      // Ignore Web Audio scheduling errors in restricted contexts
    }
  }

  function playTone(freq, duration = 0.22, type = 'sine', volume = 0.08, delay = 0) {
    const audio = ensureContext();
    if (!audio) return;
    if (audio.state === 'suspended' || audio.state === 'interrupted') {
      audio
        .resume()
        .then(() => scheduleTone(audio, freq, duration, type, volume, delay))
        .catch(() => {});
      return;
    }
    scheduleTone(audio, freq, duration, type, volume, delay);
  }

  return {
    setEnabled(val) {
      enabled = !!val;
    },
    isEnabled() {
      return enabled;
    },
    // Soft wooden click for eccentric tempo seconds
    tick(soft = false) {
      playTone(soft ? 440 : 528, 0.09, 'triangle', soft ? 0.035 : 0.055);
    },
    // Phase transition cue (up / hold / down / inhale / exhale)
    phase(kind) {
      if (kind === 'up' || kind === 'inhale') {
        playTone(396, 0.35, 'sine', 0.07, 0);
        playTone(528, 0.35, 'sine', 0.05, 0.07);
      } else if (kind === 'hold') {
        playTone(594, 0.28, 'sine', 0.055, 0);
      } else if (kind === 'down' || kind === 'exhale') {
        playTone(495, 0.35, 'sine', 0.065, 0);
        playTone(352, 0.45, 'sine', 0.055, 0.08);
      } else {
        playTone(440, 0.25, 'sine', 0.06, 0);
      }
    },
    // Card shuffle / swap tactile blip
    cardSwap() {
      playTone(330, 0.1, 'triangle', 0.045, 0);
      playTone(440, 0.12, 'triangle', 0.045, 0.05);
    },
    // Set or hold completed
    setDone() {
      playTone(523.25, 0.25, 'sine', 0.07, 0);
      playTone(659.25, 0.35, 'sine', 0.07, 0.1);
    },
    // Cozy RPG Quest complete arpeggio
    questComplete() {
      const notes = [392, 493.88, 587.33, 783.99];
      notes.forEach((n, idx) => {
        playTone(n, 0.48, 'sine', 0.075, idx * 0.11);
      });
    },
    stopAll() {
      if (ctx) {
        try {
          ctx.suspend().catch(() => {});
        } catch (_) {}
      }
    }
  };
})();
