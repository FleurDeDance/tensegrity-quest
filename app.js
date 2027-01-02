/* ==========================================================================
   TENSEGRITY QUEST — AAA Somatic Atelier Engine (v2.0.0)
   Fleur de Dance • Zero-dependency, Wall-Clock Pacer, Wake Lock, Undo & PNG
   ========================================================================== */

(function () {
  const DATA = window.TQ_DATA;
  const AUDIO = window.TQ_AUDIO;
  const DIAGRAMS = window.TQ_DIAGRAMS;

  const STORAGE_KEY = 'tensegrity_quest_state_v2';
  const LEGACY_KEY = 'tensegrity_quest_state_v1';

  const DEFAULT_STATE = {
    theme: 'dark',
    welcomeSeen: false,
    soundEnabled: true,
    space: 'upstairs',
    energy: 'steady',
    duration: 8,
    focusBucket: 'balanced',
    flaggedJoints: [],
    activeMenuId: null,
    deckTitle: 'Smart Balanced Deck · Zero-Gear',
    deckSubtitle: 'Soft, unlocked joints · 360° breath · Stop early anytime for full credit.',
    deck: [],
    xp: 0,
    weeklyFloor: 2,
    smartStops: 0,
    swapsMade: 0,
    presetStation: '',
    badges: [],
    favorites: ['banded_external_rotations', 'dead_bug_wall', 'glute_bridge_bosu', 'vagal_prolonged_exhale'],
    snoozed: [],
    customExercises: [],
    history: []
  };

  let state = loadState();
  let pickerContext = null; // { mode: 'swap' | 'add', cardUid?: string }
  let activeCodexFilter = 'all';
  let activeDrawerTab = 'armor';
  let activePopover = null; // 'session' | 'guard' | null
  let welcomeEnergyChoice = state.energy || 'steady';
  let undoStack = [];
  let wakeLockSentinel = null;
  let toastTimer = null;
  let demoCtrl = null;
  let demoExercise = null;
  let demoMode = 'diagram';
  let runnerView = 'pacer';
  let runnerDemoCtrl = null;

  // Guided Session Runner ephemeral state (Wall-Clock Date.now() driven)
  const runner = {
    open: false,
    cardIndex: 0,
    currentSet: 1,
    sideIndex: 0,
    timerId: null,
    running: false,
    phaseIdx: 0,
    phaseRemainingMs: 0,
    phaseEndAt: 0,
    lastDisplayedSec: -1,
    repCount: 1,
    holdRemainingMs: 0,
    holdEndAt: 0,
    breatheToggle: true,
    lastBreatheStep: 0
  };

  /* ------------------------------------------------------------------------
     PERSISTENCE & SAFE STORAGE (Try/Catch Wrapped per Studio Standards)
     ------------------------------------------------------------------------ */
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSetStorage(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {
      // Graceful no-op in restricted Safari/Brave/iframe contexts
    }
  }

  function sanitizeState(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const merged = Object.assign(clone(DEFAULT_STATE), parsed);
    merged.theme = merged.theme === 'light' ? 'light' : 'dark';
    merged.welcomeSeen = !!merged.welcomeSeen;
    merged.soundEnabled = merged.soundEnabled !== false;
    if (!DATA.SPACES[merged.space]) merged.space = DEFAULT_STATE.space;
    if (!['low', 'steady', 'playful'].includes(merged.energy)) merged.energy = DEFAULT_STATE.energy;
    if (![3, 8, 12, 18].includes(Number(merged.duration))) merged.duration = DEFAULT_STATE.duration;
    merged.duration = Number(merged.duration);
    if (merged.focusBucket !== 'balanced' && !DATA.BUCKETS[merged.focusBucket]) {
      merged.focusBucket = 'balanced';
    }
    if (!Array.isArray(merged.flaggedJoints)) merged.flaggedJoints = [];
    merged.flaggedJoints = merged.flaggedJoints.filter((j) => DATA.JOINTS.some((x) => x.id === j));
    if (!Array.isArray(merged.favorites)) merged.favorites = [...DEFAULT_STATE.favorites];
    if (!Array.isArray(merged.snoozed)) merged.snoozed = [];
    if (!Array.isArray(merged.badges)) merged.badges = [];
    if (!Array.isArray(merged.history)) merged.history = [];
    if (!Array.isArray(merged.customExercises)) merged.customExercises = [];
    merged.customExercises = merged.customExercises.filter(
      (e) => e && typeof e === 'object' && e.id && e.name && DATA.BUCKETS[e.bucket]
    );
    const validIds = new Set([
      ...DATA.EXERCISES.map((e) => e.id),
      ...merged.customExercises.map((e) => e.id)
    ]);
    if (!Array.isArray(merged.deck)) merged.deck = [];
    merged.deck = merged.deck.filter(
      (c) => c && typeof c === 'object' && validIds.has(c.exerciseId)
    );
    merged.weeklyFloor = Math.max(1, Math.min(7, Number(merged.weeklyFloor) || 2));
    merged.xp = Math.max(0, Number(merged.xp) || 0);
    merged.smartStops = Math.max(0, Number(merged.smartStops) || 0);
    merged.swapsMade = Math.max(0, Number(merged.swapsMade) || 0);
    return merged;
  }

  function loadState() {
    const rawV2 = safeGetStorage(STORAGE_KEY);
    if (rawV2) {
      try {
        const clean = sanitizeState(JSON.parse(rawV2));
        if (clean) return clean;
      } catch (_) {}
    }

    // Gentle migration from v1 user progress while presenting v2 Obsidian Dark & Check-In Gate
    const rawV1 = safeGetStorage(LEGACY_KEY);
    if (rawV1) {
      try {
        const old = JSON.parse(rawV1);
        if (old && typeof old === 'object') {
          const migrated = sanitizeState({
            ...old,
            theme: 'dark',
            welcomeSeen: false
          });
          if (migrated) return migrated;
        }
      } catch (_) {}
    }

    return clone(DEFAULT_STATE);
  }

  function saveState() {
    safeSetStorage(STORAGE_KEY, JSON.stringify(state));
  }

  function uid() {
    return 'c_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
  }

  function getAllExercises() {
    return [...DATA.EXERCISES, ...(state.customExercises || [])];
  }

  function getExerciseById(id) {
    return getAllExercises().find((e) => e.id === id) || null;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function capitalize(str) {
    const s = String(str || '');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  /* ------------------------------------------------------------------------
     UNDO HISTORY STACK (Up to 20 Deck/Filter Snapshots)
     ------------------------------------------------------------------------ */
  function pushUndoSnapshot() {
    undoStack.push(
      clone({
        deck: state.deck,
        activeMenuId: state.activeMenuId,
        deckTitle: state.deckTitle,
        deckSubtitle: state.deckSubtitle,
        space: state.space,
        energy: state.energy,
        duration: state.duration,
        focusBucket: state.focusBucket,
        flaggedJoints: state.flaggedJoints
      })
    );
    if (undoStack.length > 20) undoStack.shift();
    updateUndoButton();
  }

  function undoLastChange() {
    if (!undoStack.length) return;
    const prev = undoStack.pop();
    Object.assign(state, prev);
    saveState();
    AUDIO.cardSwap();
    showToast('Restored previous deck.');
    renderAll();
  }

  function updateUndoButton() {
    const btn = document.getElementById('undoBtn');
    if (btn) btn.disabled = undoStack.length === 0;
  }

  /* ------------------------------------------------------------------------
     WAKE LOCK & MANDATORY EXIT CUTOFF (AGENTS.md Standards)
     ------------------------------------------------------------------------ */
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLockSentinel) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null;
        });
      }
    } catch (_) {
      wakeLockSentinel = null;
    }
  }

  function releaseWakeLock() {
    if (wakeLockSentinel) {
      try {
        wakeLockSentinel.release().catch(() => {});
      } catch (_) {}
      wakeLockSentinel = null;
    }
  }

  function stopDemoMedia() {
    if (demoCtrl) {
      demoCtrl.destroy();
      demoCtrl = null;
    }
    const videoWrap = document.getElementById('demoVideoWrap');
    if (videoWrap) {
      videoWrap.querySelectorAll('video, audio').forEach((m) => {
        try { m.pause(); } catch (_) {}
      });
      videoWrap.querySelectorAll('iframe').forEach((f) => {
        try { f.removeAttribute('src'); } catch (_) {}
      });
      videoWrap.innerHTML = '';
    }
  }

  function stopRunnerDemo() {
    if (runnerDemoCtrl) {
      runnerDemoCtrl.destroy();
      runnerDemoCtrl = null;
    }
  }

  function stopAllMediaAndTimers() {
    if (runner.timerId) {
      clearInterval(runner.timerId);
      runner.timerId = null;
    }
    runner.running = false;
    clearTimeout(toastTimer);
    toastTimer = null;
    releaseWakeLock();
    stopDemoMedia();
    stopRunnerDemo();

    if (AUDIO && typeof AUDIO.stopAll === 'function') {
      AUDIO.stopAll();
    }
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_) {}

    const playBtn = document.getElementById('btnPacerPlay');
    if (playBtn) playBtn.textContent = 'Start Pacer';
  }

  window.addEventListener('pagehide', stopAllMediaAndTimers);
  window.addEventListener('beforeunload', stopAllMediaAndTimers);
  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'fddStopAudio') {
      stopAllMediaAndTimers();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && runner.running) {
      requestWakeLock();
    }
  });

  /* ------------------------------------------------------------------------
     COMPATIBILITY FILTERING (SPACE, ENERGY, JOINTS)
     ------------------------------------------------------------------------ */
  function fitsSpace(ex, spaceId) {
    if (spaceId === 'upstairs' && ex.posture === 'floor') return false;
    if (ex.spaces && Array.isArray(ex.spaces)) return ex.spaces.includes(spaceId);
    const spaceEquip = DATA.SPACES[spaceId]?.equipment || [];
    if (ex.requiredEquip && ex.requiredEquip.length) {
      return ex.requiredEquip.some((eq) => spaceEquip.includes(eq));
    }
    if (!ex.equipment || !ex.equipment.length) return true;
    return ex.equipment.some((eq) => spaceEquip.includes(eq));
  }

  function fitsEnergy(ex, energy) {
    if (energy === 'low') {
      return (ex.energy || []).includes('low') && (ex.posture === 'floor' || ex.posture === 'seated');
    }
    if (energy === 'steady') {
      return (ex.energy || []).includes('steady') || (ex.energy || []).includes('low');
    }
    return true;
  }

  function fitsJoints(ex, flagged) {
    if (!flagged || !flagged.length) return true;
    const loads = ex.jointLoad || [];
    return !loads.some((j) => flagged.includes(j));
  }

  function getCompatiblePool(options = {}) {
    const spaceId = options.space || state.space;
    const energy = options.energy || state.energy;
    const joints = options.flaggedJoints !== undefined ? options.flaggedJoints : state.flaggedJoints;
    const excludeIds = new Set(options.excludeIds || []);
    const bucket = options.bucket || null;
    const ignoreSpace = !!options.ignoreSpace;

    return getAllExercises().filter((ex) => {
      if (state.snoozed.includes(ex.id)) return false;
      if (excludeIds.has(ex.id)) return false;
      if (!ignoreSpace && !fitsSpace(ex, spaceId)) return false;
      if (!options.ignoreEnergy && !fitsEnergy(ex, energy)) return false;
      if (!options.ignoreJoints && !fitsJoints(ex, joints)) return false;
      if (bucket && bucket !== 'balanced' && ex.bucket !== bucket) return false;
      return true;
    });
  }

  function pickWeightedRandom(pool) {
    if (!pool.length) return null;
    const weighted = [];
    pool.forEach((ex) => {
      const weight = state.favorites.includes(ex.id) ? 3 : 1;
      for (let i = 0; i < weight; i++) weighted.push(ex);
    });
    return weighted[Math.floor(Math.random() * weighted.length)];
  }

  function getSideLabels(ex) {
    if (!ex) return [];
    if (Array.isArray(ex.sideLabels) && ex.sideLabels.length) return ex.sideLabels;
    if (ex.perSide) return ['Side 1', 'Side 2'];
    return [];
  }

  function createDeckCard(ex, energyOverride, setsOverride = null) {
    const energy = energyOverride || state.energy;
    let sets = setsOverride || ex.sets || 2;
    if (energy === 'low' && sets > 2) sets = 2;
    if (state.duration === 3 && !setsOverride) sets = 1;
    return {
      uid: uid(),
      exerciseId: ex.id,
      sets,
      reps: ex.reps || null,
      holdSec: ex.holdSec || null,
      locked: false
    };
  }

  function estimateDeckMinutes() {
    if (!state.deck.length) return state.duration;
    let totalSec = 0;
    state.deck.forEach((card) => {
      const ex = getExerciseById(card.exerciseId);
      if (!ex) return;
      const sides = Math.max(1, getSideLabels(ex).length);
      const sets = card.sets || ex.sets || 2;
      if (ex.pacerMode === 'hold' || ex.pacerMode === 'flow') {
        const sec = card.holdSec || ex.holdSec || 25;
        totalSec += sets * sides * (sec + 12);
      } else if (ex.pacerMode === 'breath') {
        const t = ex.tempo || { inhale: 4, hold: 1, exhale: 7 };
        const cycleSec = (t.inhale || 4) + (t.hold || 0) + (t.exhale || 7);
        const reps = card.reps || ex.reps || 6;
        totalSec += sets * sides * (reps * cycleSec + 10);
      } else {
        const t = ex.tempo || { up: 2, hold: 1, down: 3 };
        const repSec = (t.up || 2) + (t.hold || 0) + (t.down || 3);
        const reps = card.reps || ex.reps || 8;
        totalSec += sets * sides * (reps * repSec + 15);
      }
    });
    return Math.max(1, Math.round(totalSec / 60));
  }

  function formatCardDose(card, ex) {
    const sideLabels = getSideLabels(ex);
    const sideTxt =
      sideLabels.length === 3 ? ' each shape' : sideLabels.length === 2 ? ' / side' : '';
    if (ex.pacerMode === 'hold' || ex.pacerMode === 'flow') {
      const sec = card.holdSec || ex.holdSec || 25;
      return `${card.sets} × ${sec}s${sideTxt}`;
    }
    if (ex.pacerMode === 'breath') {
      const reps = card.reps || ex.reps || 6;
      return `${card.sets} × ${reps} breaths`;
    }
    const reps = card.reps || ex.reps || 8;
    return `${card.sets} × ${reps} reps${sideTxt}`;
  }

  function formatPacerTag(ex) {
    if (ex.pacerMode === 'hold') return 'Isometric Hold';
    if (ex.pacerMode === 'flow') return 'Guided Flow';
    if (ex.pacerMode === 'breath') {
      const t = ex.tempo || { inhale: 4, exhale: 7 };
      return `Breath ${t.inhale || 4}-${t.exhale || 7}`;
    }
    const t = ex.tempo || { up: 2, hold: 1, down: 3 };
    return ex.phaseOrder === 'down-hold-up'
      ? `Tempo ${t.down || 3}-${t.hold || 1}-${t.up || 2}`
      : `Tempo ${t.up || 2}-${t.hold || 1}-${t.down || 3}`;
  }

  function energyLabel(energy) {
    if (energy === 'low') return 'Low / Floor';
    if (energy === 'playful') return 'Playful';
    return 'Steady';
  }

  /* ------------------------------------------------------------------------
     ROLLING 7-DAY ANALYTICS & RANKS
     ------------------------------------------------------------------------ */
  function getRolling7History() {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return (state.history || []).filter((h) => h.timestamp >= cutoff);
  }

  function getBucketCounts7Days() {
    const counts = {};
    Object.keys(DATA.BUCKETS).forEach((k) => (counts[k] = 0));
    getRolling7History().forEach((entry) => {
      const seen = new Set(entry.buckets || []);
      seen.forEach((b) => {
        if (counts[b] !== undefined) counts[b] += 1;
      });
    });
    return counts;
  }

  function getLowestBucket() {
    const counts = getBucketCounts7Days();
    const keys = Object.keys(DATA.BUCKETS);
    keys.sort((a, b) => counts[a] / DATA.BUCKETS[a].weeklyTarget - counts[b] / DATA.BUCKETS[b].weeklyTarget);
    return DATA.BUCKETS[keys[0]];
  }

  function getCurrentRank() {
    let rank = DATA.RANKS[0];
    let nextRank = DATA.RANKS[1] || null;
    for (let i = 0; i < DATA.RANKS.length; i++) {
      if (state.xp >= DATA.RANKS[i].minXp) {
        rank = DATA.RANKS[i];
        nextRank = DATA.RANKS[i + 1] || null;
      }
    }
    return { rank, nextRank };
  }

  function unlockBadge(badgeId, newlyUnlocked) {
    if (!state.badges.includes(badgeId)) {
      state.badges.push(badgeId);
      const badge = DATA.BADGES.find((b) => b.id === badgeId);
      if (badge && newlyUnlocked) newlyUnlocked.push(badge);
    }
  }

  /* ------------------------------------------------------------------------
     SMART DECK DEALER & QUICK MENU LOADER
     ------------------------------------------------------------------------ */
  function targetCardCount(duration) {
    if (duration <= 3) return 1;
    if (duration <= 8) return 3;
    if (duration <= 12) return 4;
    return 5;
  }

  function dealFreshDeck(opts = {}) {
    if (!opts.skipUndo && state.deck.length) {
      pushUndoSnapshot();
    }

    const count = targetCardCount(state.duration);
    const keepLocked = opts.keepLocked !== false;
    let droppedForJoints = 0;
    const rawLocked = keepLocked ? state.deck.filter((c) => c.locked) : [];
    const safeLocked = rawLocked.filter((c) => {
      const ex = getExerciseById(c.exerciseId);
      if (!ex) return false;
      if (!fitsJoints(ex, state.flaggedJoints)) {
        droppedForJoints += 1;
        return false;
      }
      return true;
    });
    const lockedCards = safeLocked.slice(0, count);
    const usedIds = new Set(lockedCards.map((c) => c.exerciseId));
    const result = [...lockedCards];

    const bucketCounts = getBucketCounts7Days();
    const allBucketKeys = Object.keys(DATA.BUCKETS);
    const sortedBuckets = [...allBucketKeys].sort((a, b) => {
      const ratioA = bucketCounts[a] / DATA.BUCKETS[a].weeklyTarget;
      const ratioB = bucketCounts[b] / DATA.BUCKETS[b].weeklyTarget;
      return ratioA - ratioB;
    });
    const remainingBuckets = sortedBuckets.filter((b) => b !== 'proprioception');

    const focus = state.focusBucket;
    let relaxedEnergy = false;

    while (result.length < count) {
      let desiredBucket = null;
      if (focus !== 'balanced') {
        desiredBucket = focus;
      } else if (state.energy === 'low') {
        const lowOrder = ['recovery', 'shoulders', 'lower', 'core', 'proprioception'];
        desiredBucket = lowOrder[result.length % lowOrder.length];
      } else if (count < 3) {
        desiredBucket = sortedBuckets[result.length % sortedBuckets.length];
      } else {
        desiredBucket =
          result.length === 0
            ? 'proprioception'
            : remainingBuckets[(result.length - 1) % remainingBuckets.length];
      }

      let pool = getCompatiblePool({
        bucket: desiredBucket,
        excludeIds: Array.from(usedIds)
      });

      if (!pool.length) {
        pool = getCompatiblePool({ bucket: 'balanced', excludeIds: Array.from(usedIds) });
      }
      if (!pool.length) {
        pool = getCompatiblePool({
          bucket: 'balanced',
          excludeIds: Array.from(usedIds),
          ignoreEnergy: true
        });
        if (pool.length) relaxedEnergy = true;
      }
      if (!pool.length) break;

      const pick = pickWeightedRandom(pool);
      if (!pick) break;
      usedIds.add(pick.id);
      result.push(createDeckCard(pick));
    }

    state.deck = result;
    state.activeMenuId = null;

    const spaceLabel = DATA.SPACES[state.space].shortLabel;
    const focusLabel = focus === 'balanced' ? 'Smart Balanced' : DATA.BUCKETS[focus].name;
    state.deckTitle = `${focusLabel} Deck · ${spaceLabel}`;
    state.deckSubtitle =
      state.duration === 3
        ? 'Rule of One: just 1 high-value move. Full permission to stop right after.'
        : `Tailored for ${energyLabel(state.energy).toLowerCase()} energy${state.flaggedJoints.length ? ' · protecting flagged joints' : ''}.`;

    saveState();
    if (!opts.silent) {
      AUDIO.cardSwap();
      if (droppedForJoints > 0) {
        showToast(`Joint Guard replaced ${droppedForJoints} locked card(s) for safety.`);
      } else if (relaxedEnergy) {
        showToast('Fresh deck dealt (included steady moves to match your filters).');
      } else {
        showToast('Fresh movement deck dealt.');
      }
    }
    renderAll();
  }

  function autoProtectDeckForJoints(jointId) {
    if (!state.deck.length || !state.flaggedJoints.length) return;
    let swappedCount = 0;
    let removedCount = 0;
    const nextDeck = [];
    const reservedIds = new Set(state.deck.map((c) => c.exerciseId));

    state.deck.forEach((card) => {
      const ex = getExerciseById(card.exerciseId);
      if (!ex) return;
      if (fitsJoints(ex, state.flaggedJoints)) {
        nextDeck.push(card);
        return;
      }
      let altPool = getCompatiblePool({
        bucket: ex.bucket,
        excludeIds: Array.from(reservedIds)
      });
      if (!altPool.length) {
        altPool = getCompatiblePool({ bucket: 'balanced', excludeIds: Array.from(reservedIds) });
      }
      if (!altPool.length) {
        altPool = getCompatiblePool({
          bucket: 'balanced',
          excludeIds: Array.from(reservedIds),
          ignoreEnergy: true
        });
      }
      const alt = pickWeightedRandom(altPool);
      if (alt) {
        reservedIds.add(alt.id);
        nextDeck.push(createDeckCard(alt));
        swappedCount += 1;
      } else {
        removedCount += 1;
      }
    });

    if (swappedCount > 0 || removedCount > 0) {
      state.deck = nextDeck;
      state.activeMenuId = null;
      const jointLabel = DATA.JOINTS.find((j) => j.id === jointId)?.label || 'joint';
      const parts = [];
      if (swappedCount) parts.push(`swapped ${swappedCount}`);
      if (removedCount) parts.push(`removed ${removedCount}`);
      showToast(`Joint Guard auto-${parts.join(' & ')} card(s) to protect ${jointLabel}.`);
    }
  }

  function loadQuickMenu(menuId, opts = {}) {
    const menu = DATA.QUICK_MENUS.find((m) => m.id === menuId);
    if (!menu) return;

    if (!opts.skipUndo && state.deck.length) {
      pushUndoSnapshot();
    }

    if (menu.dynamic === 'rule_of_one') {
      state.duration = 3;
      state.activeMenuId = menu.id;
      const pool = getCompatiblePool();
      const pick = pickWeightedRandom(pool.length ? pool : getCompatiblePool({ ignoreEnergy: true }));
      if (!pick) {
        showToast('No compatible moves match your current filters.');
        return;
      }
      state.deck = [createDeckCard(pick, state.energy, 1)];
      state.deckTitle = 'Rule of One (3-Min Spark)';
      state.deckSubtitle = 'One controlled stability move. Full permission to stop right after.';
      saveState();
      if (!opts.silent) {
        AUDIO.cardSwap();
        showToast('Rule of One loaded — zero pressure.');
      }
      closePopovers();
      renderAll();
      return;
    }

    if (menu.space && menu.space !== 'any') state.space = menu.space;
    if (menu.energy) state.energy = menu.energy;
    if (menu.durationMin) state.duration = menu.durationMin;

    const cards = [];
    const reservedIds = new Set(menu.exerciseIds || []);
    const usedIds = new Set();
    let skippedUnsafe = 0;

    (menu.exerciseIds || []).forEach((exId) => {
      let ex = getExerciseById(exId);
      if (!ex) return;

      const needsSwap =
        !fitsJoints(ex, state.flaggedJoints) ||
        !fitsSpace(ex, state.space) ||
        state.snoozed.includes(ex.id) ||
        usedIds.has(ex.id);

      if (needsSwap) {
        const excludeList = Array.from(new Set([...usedIds, ...reservedIds]));
        let altPool = getCompatiblePool({ bucket: ex.bucket, excludeIds: excludeList });
        if (!altPool.length) {
          altPool = getCompatiblePool({ bucket: 'balanced', excludeIds: excludeList });
        }
        if (!altPool.length) {
          altPool = getCompatiblePool({
            bucket: 'balanced',
            excludeIds: excludeList,
            ignoreEnergy: true
          });
        }
        const alt = pickWeightedRandom(altPool);
        if (alt) {
          ex = alt;
        } else {
          skippedUnsafe += 1;
          return;
        }
      }

      usedIds.add(ex.id);
      reservedIds.add(ex.id);
      cards.push(createDeckCard(ex, menu.energy, menu.setsOverride || null));
    });

    state.deck = cards;
    state.activeMenuId = menu.id;
    state.deckTitle = menu.title;
    state.deckSubtitle = menu.subtitle;
    saveState();
    closePopovers();
    if (!opts.silent) {
      AUDIO.cardSwap();
      if (skippedUnsafe > 0) {
        showToast(`Loaded ${menu.title} (skipped ${skippedUnsafe} move(s) for Joint Guard).`);
      } else {
        showToast(`Loaded: ${menu.title}`);
      }
    }
    renderAll();
  }

  function swapSingleCard(cardUid) {
    const idx = state.deck.findIndex((c) => c.uid === cardUid);
    if (idx === -1) return;
    const currentCard = state.deck[idx];
    const currentEx = getExerciseById(currentCard.exerciseId);
    const excludeIds = state.deck.map((c) => c.exerciseId);

    let relaxedEnergy = false;
    let pool = getCompatiblePool({
      bucket: currentEx ? currentEx.bucket : 'balanced',
      excludeIds
    });
    if (!pool.length) {
      pool = getCompatiblePool({ bucket: 'balanced', excludeIds });
    }
    if (!pool.length) {
      pool = getCompatiblePool({ bucket: 'balanced', excludeIds, ignoreEnergy: true });
      if (pool.length) relaxedEnergy = true;
    }
    if (!pool.length) {
      showToast('No other compatible moves available for current filters.');
      return;
    }

    pushUndoSnapshot();
    const pick = pickWeightedRandom(pool);
    const newCard = createDeckCard(pick);
    newCard.locked = currentCard.locked;
    state.deck[idx] = newCard;
    state.activeMenuId = null;
    state.swapsMade = (state.swapsMade || 0) + 1;

    unlockBadge('card_alchemist');
    saveState();
    AUDIO.cardSwap();
    showToast(
      relaxedEnergy ? `Swapped to: ${pick.name} (steady fallback)` : `Swapped to: ${pick.name}`
    );
    renderAll();

    if (runner.open && runner.cardIndex === idx) {
      stopPacer(false);
      runner.currentSet = 1;
      runner.sideIndex = 0;
      renderRunner();
    }
  }

  /* ------------------------------------------------------------------------
     SESSION COMPLETION & CELEBRATION
     ------------------------------------------------------------------------ */
  function completeCurrentDeck(options = {}) {
    if (!state.deck.length) {
      showToast('Add at least one movement card first.');
      return;
    }
    const earlyStop = !!options.earlyStop;
    const buckets = state.deck
      .map((c) => getExerciseById(c.exerciseId)?.bucket)
      .filter(Boolean);

    const baseXp = 25 + state.deck.length * 15 + (earlyStop ? 15 : 0);
    const oldRank = getCurrentRank().rank.level;
    state.xp += baseXp;
    if (earlyStop) state.smartStops = (state.smartStops || 0) + 1;

    state.history.unshift({
      id: uid(),
      timestamp: Date.now(),
      title: state.deckTitle,
      space: state.space,
      energy: state.energy,
      buckets: Array.from(new Set(buckets)),
      moveCount: state.deck.length,
      xp: baseXp,
      earlyStop
    });

    const newlyUnlocked = [];
    if (state.deck.length === 1 || state.activeMenuId === 'rule_of_one') {
      unlockBadge('rule_of_one_hero', newlyUnlocked);
    }
    if (earlyStop) unlockBadge('smart_stopper', newlyUnlocked);
    if (state.space === 'upstairs') unlockBadge('upstairs_ninja', newlyUnlocked);
    if (buckets.includes('recovery') || state.energy === 'low') {
      unlockBadge('vagal_zen', newlyUnlocked);
    }
    if (buckets.includes('proprioception')) unlockBadge('kinesphere_mapper', newlyUnlocked);

    const rolling7 = getRolling7History();
    if (rolling7.length >= state.weeklyFloor) unlockBadge('floor_keeper', newlyUnlocked);

    const bucketCounts = getBucketCounts7Days();
    const activeBuckets = Object.values(bucketCounts).filter((v) => v > 0).length;
    if (activeBuckets >= 3) unlockBadge('spiral_weaver', newlyUnlocked);

    const newRank = getCurrentRank().rank;
    const leveledUp = newRank.level > oldRank;

    saveState();
    AUDIO.questComplete();
    closeRunner();
    renderAll();
    openCompleteModal({ baseXp, earlyStop, newlyUnlocked, leveledUp, newRank, buckets });
  }

  function openCompleteModal(info) {
    const modal = document.getElementById('completeModal');
    if (!modal) return;
    document.getElementById('completeEmblem').textContent = info.newRank.icon || 'I';
    document.getElementById('completeHeading').textContent = info.leveledUp
      ? `Rank Up: ${info.newRank.title}`
      : info.earlyStop
      ? 'Smart Stop — Full Quest Banked'
      : 'Quest Banked';
    document.getElementById('completeSubtitle').textContent = info.earlyStop
      ? 'Listening before fatigue protects hypermobile connective tissue. Full credit awarded.'
      : 'Joint armor reinforced without draining your battery.';

    const uniqueBuckets = Array.from(new Set(info.buckets));
    document.getElementById('completeRewards').innerHTML =
      `<span class="reward-pill">+${info.baseXp} Tensegrity XP</span>` +
      uniqueBuckets
        .map((b) => `<span class="reward-pill">${escapeHtml(DATA.BUCKETS[b].name)} +1</span>`)
        .join('');

    const badgesEl = document.getElementById('completeNewBadges');
    if (info.newlyUnlocked.length) {
      badgesEl.hidden = false;
      badgesEl.innerHTML =
        `<strong>Badge Unlocked:</strong> ` +
        info.newlyUnlocked.map((b) => `${escapeHtml(b.icon)} · ${escapeHtml(b.name)}`).join(', ');
    } else {
      badgesEl.hidden = true;
    }

    const nextBucket = getLowestBucket();
    const r7Count = getRolling7History().length;
    const goalTxt =
      r7Count >= state.weeklyFloor
        ? `Weekly Floor Met (${r7Count}/${state.weeklyFloor})`
        : `Weekly Floor: ${r7Count} of ${state.weeklyFloor} done`;
    document.getElementById('completeNextStep').innerHTML =
      `<strong>${goalTxt}</strong> &middot; Next time you have 5 minutes, try <strong>${escapeHtml(nextBucket.name)}</strong>.`;

    const select = document.getElementById('completePresetSelect');
    select.innerHTML =
      `<option value="">Skip for now</option>` +
      DATA.PRESET_STATIONS.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');

    modal.hidden = false;
  }

  function closeCompleteModal() {
    const modal = document.getElementById('completeModal');
    const select = document.getElementById('completePresetSelect');
    if (select && select.value) {
      state.presetStation = select.value;
      state.xp += 10;
      unlockBadge('preset_pro');
      saveState();
      showToast('Ready Station saved (+10 XP).');
      renderAll();
    }
    if (modal) modal.hidden = true;
  }

  /* ------------------------------------------------------------------------
     GUIDED SESSION RUNNER & WALL-CLOCK DATE.NOW() TEMPO / BREATH PACER
     ------------------------------------------------------------------------ */
  function openRunner() {
    state.deck = state.deck.filter((c) => !!getExerciseById(c.exerciseId));
    if (!state.deck.length) {
      showToast('Deal or add a movement card first.');
      return;
    }
    closePopovers();
    closeDrawer();
    runner.open = true;
    runner.cardIndex = 0;
    runner.currentSet = 1;
    runner.sideIndex = 0;
    stopPacer(false);
    document.getElementById('runnerModal').hidden = false;
    renderRunner();
  }

  function closeRunner() {
    stopPacer(false);
    stopRunnerDemo();
    runner.open = false;
    const modal = document.getElementById('runnerModal');
    if (modal) modal.hidden = true;
  }

  function syncRunnerVisualMode() {
    const orb = document.getElementById('pacerOrb');
    const demoWrap = document.getElementById('runnerDemoWrap');
    const canvas = document.getElementById('runnerDiagramCanvas');
    document.querySelectorAll('#runnerViewToggle [data-rview]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.rview === runnerView);
    });
    const showDemo = runnerView === 'demo';
    if (orb) orb.hidden = showDemo;
    if (demoWrap) demoWrap.hidden = !showDemo;

    stopRunnerDemo();
    if (showDemo && runner.open && canvas && DIAGRAMS) {
      const item = getActiveRunnerCard();
      if (item) {
        runnerDemoCtrl = DIAGRAMS.createController(canvas, item.ex, { autoplay: true });
      }
    }
  }

  function updateCompactPacerStatus(phaseText, countText, subText) {
    const el = document.getElementById('runnerCompactStatus');
    if (!el) return;
    el.textContent = `${phaseText} · ${countText}${subText ? ' · ' + subText : ''}`;
  }

  function getActiveRunnerCard() {
    const card = state.deck[runner.cardIndex];
    if (!card) return null;
    const ex = getExerciseById(card.exerciseId);
    return ex ? { card, ex } : null;
  }

  function renderRunner() {
    const item = getActiveRunnerCard();
    if (!item) return;
    const { card, ex } = item;
    const bucket = DATA.BUCKETS[ex.bucket];
    const sideLabels = getSideLabels(ex);
    const totalSides = Math.max(1, sideLabels.length);

    document.getElementById('runnerDots').innerHTML = state.deck
      .map((_, i) => {
        const cls = i < runner.cardIndex ? 'done' : i === runner.cardIndex ? 'current' : '';
        return `<span class="runner-dot ${cls}"></span>`;
      })
      .join('');

    document.getElementById('runnerMetaBadges').innerHTML = `
      <span class="mc-bucket" style="--bcol:${bucket.color}">${escapeHtml(bucket.name)}</span>
      <span class="deck-meta-pill">${escapeHtml(DATA.CHAIN_LABELS[ex.chainType] || ex.chainType)}</span>
      <span class="deck-meta-pill">${escapeHtml(capitalize(ex.posture || 'standing'))}</span>
    `;

    const warnEl = document.getElementById('runnerJointWarning');
    const conflicts = (ex.jointLoad || []).filter((j) => state.flaggedJoints.includes(j));
    if (conflicts.length) {
      const names = conflicts
        .map((id) => DATA.JOINTS.find((j) => j.id === id)?.label || id)
        .join(', ');
      warnEl.textContent = `Joint Guard Alert: this move loads your flagged ${names}. Tap Swap Move above for a gentler alternative.`;
      warnEl.hidden = false;
    } else {
      warnEl.hidden = true;
    }

    document.getElementById('runnerMoveName').textContent = ex.name;
    const sideText =
      sideLabels.length > 0
        ? ` · ${sideLabels[runner.sideIndex] || `Side ${runner.sideIndex + 1}`} (${runner.sideIndex + 1}/${totalSides})`
        : '';
    document.getElementById('runnerSetPill').textContent =
      `Card ${runner.cardIndex + 1}/${state.deck.length} · Set ${runner.currentSet} of ${card.sets}${sideText} · ${formatCardDose(card, ex)}`;

    document.getElementById('runnerFormCue').textContent = ex.cues || '';
    document.getElementById('runnerBreathCue').textContent = ex.breathCue || '';
    document.getElementById('runnerTensegrityTip').textContent = ex.tensegrityTip
      ? `Tensegrity Note: ${ex.tensegrityTip}`
      : '';

    const isLastCard = runner.cardIndex === state.deck.length - 1;
    const isLastSide = runner.sideIndex >= totalSides - 1;
    const isLastSet = runner.currentSet >= card.sets && isLastSide;

    const nextBtn = document.getElementById('btnRunnerNext');
    if (isLastCard && isLastSet) {
      nextBtn.textContent = 'Finish & Bank Quest';
    } else if (!isLastSide) {
      const nextSideName = sideLabels[runner.sideIndex + 1] || `Side ${runner.sideIndex + 2}`;
      nextBtn.textContent = `Switch to ${nextSideName}`;
    } else if (runner.currentSet < card.sets) {
      nextBtn.textContent = `Next Set (${runner.currentSet + 1}/${card.sets})`;
    } else {
      nextBtn.textContent = 'Next Card';
    }

    document.getElementById('btnRunnerPrev').disabled =
      runner.cardIndex === 0 && runner.currentSet === 1 && runner.sideIndex === 0;

    document.getElementById('btnPacerSound').textContent = state.soundEnabled ? 'Chimes On' : 'Chimes Off';
    resetPacerVisual();
    syncRunnerVisualMode();
  }

  function buildPhasesForExercise(ex) {
    if (ex.pacerMode === 'breath') {
      const t = ex.tempo || {
        inhale: 4,
        hold: 1,
        exhale: 7,
        labels: ['360° Inhale', 'Buoyant Pause', 'Long Vagal Exhale']
      };
      const labels = t.labels || ['360° Inhale', 'Buoyant Pause', 'Long Vagal Exhale'];
      return [
        { key: 'inhale', label: labels[0] || 'Inhale 360°', sec: t.inhale || 4, orb: 'expand' },
        { key: 'hold', label: labels[1] || 'Soft Pause', sec: t.hold || 0, orb: 'hold-glow' },
        { key: 'exhale', label: labels[2] || 'Long Exhale', sec: t.exhale || 7, orb: 'contract' }
      ].filter((p) => p.sec > 0);
    }
    if (ex.pacerMode === 'tempo') {
      const t = ex.tempo || {
        up: 2,
        hold: 1,
        down: 3,
        labels: ['Lift / Press', 'Control Pause', 'Slow Lower']
      };
      const labels = t.labels || ['Lift / Press', 'Control Pause', 'Slow Lower'];
      if (ex.phaseOrder === 'down-hold-up') {
        return [
          { key: 'down', label: labels[0] || 'Slow Lower', sec: t.down || 3, orb: 'contract' },
          { key: 'hold', label: labels[1] || 'Pause Soft', sec: t.hold || 0, orb: 'hold-glow' },
          { key: 'up', label: labels[2] || 'Rise Soft-Knee', sec: t.up || 2, orb: 'expand' }
        ].filter((p) => p.sec > 0);
      }
      return [
        { key: 'up', label: labels[0] || 'Move Smoothly', sec: t.up || 2, orb: 'expand' },
        { key: 'hold', label: labels[1] || 'Pause Soft', sec: t.hold || 0, orb: 'hold-glow' },
        { key: 'down', label: labels[2] || 'Slow Lower', sec: t.down || 3, orb: 'contract' }
      ].filter((p) => p.sec > 0);
    }
    return [];
  }

  function resetPacerVisual() {
    stopPacer(false);
    const item = getActiveRunnerCard();
    if (!item) return;
    const { card, ex } = item;
    const orb = document.getElementById('pacerOrb');
    orb.className = 'pacer-ring';

    runner.phaseIdx = 0;
    runner.phaseRemainingMs = 0;
    runner.phaseEndAt = 0;
    runner.lastDisplayedSec = -1;
    runner.breatheToggle = true;
    runner.lastBreatheStep = 0;

    const labelEl = document.getElementById('pacerPhaseLabel');
    const countEl = document.getElementById('pacerCount');
    const subEl = document.getElementById('pacerSub');

    if (ex.pacerMode === 'hold' || ex.pacerMode === 'flow') {
      const sec = card.holdSec || ex.holdSec || 25;
      runner.holdRemainingMs = sec * 1000;
      labelEl.textContent = ex.pacerMode === 'flow' ? 'Guided Flow' : 'Isometric Hold';
      countEl.textContent = `${sec}s`;
      subEl.textContent = 'Tap Start Pacer';
    } else if (ex.pacerMode === 'breath') {
      const t = ex.tempo || { inhale: 4, exhale: 7 };
      runner.repCount = 1;
      labelEl.textContent = 'Vagal Breath';
      countEl.textContent = `${t.inhale || 4} · ${t.exhale || 7}`;
      subEl.textContent = `${card.reps || ex.reps || 6} slow cycles`;
    } else {
      const t = ex.tempo || { up: 2, hold: 1, down: 3 };
      runner.repCount = 1;
      labelEl.textContent = 'Slow Tempo';
      countEl.textContent =
        ex.phaseOrder === 'down-hold-up'
          ? `${t.down || 3}-${t.hold || 1}-${t.up || 2}`
          : `${t.up || 2}-${t.hold || 1}-${t.down || 3}`;
      subEl.textContent = `${card.reps || ex.reps || 8} controlled reps`;
    }
    updateCompactPacerStatus(labelEl.textContent, countEl.textContent, subEl.textContent);
    document.getElementById('btnPacerPlay').textContent = 'Start Pacer';
  }

  function stopPacer(isPause = false) {
    if (runner.running && isPause) {
      const now = Date.now();
      if (runner.holdEndAt > 0) {
        runner.holdRemainingMs = Math.max(0, runner.holdEndAt - now);
      }
      if (runner.phaseEndAt > 0) {
        runner.phaseRemainingMs = Math.max(0, runner.phaseEndAt - now);
      }
    }
    if (runner.timerId) {
      clearInterval(runner.timerId);
      runner.timerId = null;
    }
    runner.running = false;
    runner.holdEndAt = 0;
    runner.phaseEndAt = 0;
    releaseWakeLock();

    const playBtn = document.getElementById('btnPacerPlay');
    if (playBtn) {
      playBtn.textContent = isPause ? 'Resume Pacer' : 'Start Pacer';
    }
  }

  function togglePacer() {
    if (runner.running) {
      stopPacer(true);
      return;
    }
    const item = getActiveRunnerCard();
    if (!item) return;
    const { card, ex } = item;
    const sideLabels = getSideLabels(ex);
    const hasMoreSides = sideLabels.length > 0 && runner.sideIndex < sideLabels.length - 1;
    const doneTitle = hasMoreSides ? `${sideLabels[runner.sideIndex]} Done` : 'Set Complete';
    const doneSub = hasMoreSides
      ? `Tap Switch to ${sideLabels[runner.sideIndex + 1]}`
      : 'Rest 45–60s or continue';

    runner.running = true;
    document.getElementById('btnPacerPlay').textContent = 'Pause Pacer';
    requestWakeLock();

    const orb = document.getElementById('pacerOrb');
    const labelEl = document.getElementById('pacerPhaseLabel');
    const countEl = document.getElementById('pacerCount');
    const subEl = document.getElementById('pacerSub');

    // Mode A: Isometric Hold or Guided Flow (Wall-Clock Date.now() + 200ms Heartbeat)
    if (ex.pacerMode === 'hold' || ex.pacerMode === 'flow') {
      const totalSec = card.holdSec || ex.holdSec || 25;
      if (runner.holdRemainingMs <= 0) {
        runner.holdRemainingMs = totalSec * 1000;
      }
      runner.holdEndAt = Date.now() + runner.holdRemainingMs;
      runner.lastDisplayedSec = Math.ceil(runner.holdRemainingMs / 1000);
      runner.lastBreatheStep = Math.floor(runner.lastDisplayedSec / 4);
      AUDIO.phase('up');

      const updateHoldUI = (sec) => {
        labelEl.textContent = ex.pacerMode === 'flow' ? 'Move With Breath' : 'Hold Soft & Steady';
        countEl.textContent = `${sec}s`;
        subEl.textContent = 'Stop early if form wobbles';
        orb.className = 'pacer-ring ' + (runner.breatheToggle ? 'expand' : 'hold-glow');
        updateCompactPacerStatus(labelEl.textContent, `${sec}s`, '');
      };
      updateHoldUI(runner.lastDisplayedSec);

      runner.timerId = setInterval(() => {
        const remMs = Math.max(0, runner.holdEndAt - Date.now());
        runner.holdRemainingMs = remMs;
        const sec = Math.ceil(remMs / 1000);

        if (remMs <= 0) {
          stopPacer(false);
          runner.holdRemainingMs = 0;
          orb.className = 'pacer-ring';
          labelEl.textContent = doneTitle;
          countEl.textContent = 'Done';
          subEl.textContent = doneSub;
          updateCompactPacerStatus(doneTitle, 'Done', doneSub);
          AUDIO.setDone();
          return;
        }

        if (sec !== runner.lastDisplayedSec) {
          runner.lastDisplayedSec = sec;
          const step = Math.floor(sec / 4);
          if (step !== runner.lastBreatheStep) {
            runner.lastBreatheStep = step;
            runner.breatheToggle = !runner.breatheToggle;
          }
          if (sec <= 3) AUDIO.tick(false);
          updateHoldUI(sec);
        }
      }, 200);
      return;
    }

    // Mode B: Slow Tempo or 360° Vagal Breath (Wall-Clock Date.now() + 200ms Heartbeat)
    const phases = buildPhasesForExercise(ex);
    const totalReps = card.reps || ex.reps || 8;
    const isFreshStart = runner.phaseRemainingMs <= 0 || runner.repCount > totalReps;
    if (isFreshStart) {
      if (runner.repCount > totalReps) runner.repCount = 1;
      runner.phaseIdx = 0;
      runner.phaseRemainingMs = phases[0].sec * 1000;
    }
    runner.phaseEndAt = Date.now() + runner.phaseRemainingMs;
    runner.lastDisplayedSec = Math.ceil(runner.phaseRemainingMs / 1000);

    const applyPhaseUI = (sec) => {
      const p = phases[runner.phaseIdx];
      labelEl.textContent = p.label;
      countEl.textContent = `${sec}`;
      subEl.textContent =
        ex.pacerMode === 'breath'
          ? `Breath ${runner.repCount} of ${totalReps}`
          : `Rep ${runner.repCount} of ${totalReps}`;
      orb.className = 'pacer-ring ' + p.orb;
      updateCompactPacerStatus(p.label, `${sec}s`, subEl.textContent);
    };

    AUDIO.phase(phases[runner.phaseIdx].key);
    applyPhaseUI(runner.lastDisplayedSec);

    runner.timerId = setInterval(() => {
      const now = Date.now();
      let remMs = runner.phaseEndAt - now;

      // Handle phase transitions accurately even after background tab sleep
      if (remMs <= 0) {
        let overshotMs = -remMs;
        while (overshotMs >= 0) {
          runner.phaseIdx += 1;
          if (runner.phaseIdx >= phases.length) {
            runner.phaseIdx = 0;
            runner.repCount += 1;
            if (runner.repCount > totalReps) {
              stopPacer(false);
              runner.phaseRemainingMs = 0;
              orb.className = 'pacer-ring';
              labelEl.textContent = doneTitle;
              countEl.textContent = 'Done';
              subEl.textContent = doneSub;
              updateCompactPacerStatus(doneTitle, 'Done', doneSub);
              AUDIO.setDone();
              return;
            }
          }
          const nextPhaseMs = phases[runner.phaseIdx].sec * 1000;
          if (overshotMs < nextPhaseMs) {
            remMs = nextPhaseMs - overshotMs;
            runner.phaseEndAt = now + remMs;
            break;
          }
          overshotMs -= nextPhaseMs;
        }
        runner.phaseRemainingMs = remMs;
        const sec = Math.max(1, Math.ceil(remMs / 1000));
        runner.lastDisplayedSec = sec;
        AUDIO.phase(phases[runner.phaseIdx].key);
        applyPhaseUI(sec);
        return;
      }

      runner.phaseRemainingMs = remMs;
      const sec = Math.max(1, Math.ceil(remMs / 1000));
      if (sec !== runner.lastDisplayedSec) {
        runner.lastDisplayedSec = sec;
        AUDIO.tick(true);
        applyPhaseUI(sec);
      }
    }, 200);
  }

  function advanceRunner() {
    const item = getActiveRunnerCard();
    if (!item) return;
    const { card, ex } = item;
    const totalSides = Math.max(1, getSideLabels(ex).length);
    stopPacer(false);

    if (runner.sideIndex < totalSides - 1) {
      runner.sideIndex += 1;
      AUDIO.cardSwap();
      renderRunner();
      return;
    }
    if (runner.currentSet < card.sets) {
      runner.currentSet += 1;
      runner.sideIndex = 0;
      AUDIO.setDone();
      renderRunner();
      return;
    }
    if (runner.cardIndex < state.deck.length - 1) {
      runner.cardIndex += 1;
      runner.currentSet = 1;
      runner.sideIndex = 0;
      AUDIO.setDone();
      renderRunner();
      return;
    }
    completeCurrentDeck({ earlyStop: false });
  }

  function retreatRunner() {
    stopPacer(false);
    const item = getActiveRunnerCard();
    const curTotalSides = item ? Math.max(1, getSideLabels(item.ex).length) : 1;
    if (runner.sideIndex > 0) {
      runner.sideIndex -= 1;
    } else if (runner.currentSet > 1) {
      runner.currentSet -= 1;
      runner.sideIndex = curTotalSides - 1;
    } else if (runner.cardIndex > 0) {
      runner.cardIndex -= 1;
      const prevCard = state.deck[runner.cardIndex];
      const prevEx = prevCard ? getExerciseById(prevCard.exerciseId) : null;
      runner.currentSet = prevCard ? prevCard.sets : 1;
      runner.sideIndex = prevEx ? Math.max(0, getSideLabels(prevEx).length - 1) : 0;
    }
    renderRunner();
  }

  /* ------------------------------------------------------------------------
     POPOVERS & DRAWER CONTROLS
     ------------------------------------------------------------------------ */
  function openPopover(which) {
    if (activePopover === which) {
      closePopovers();
      return;
    }
    closeDrawer();
    activePopover = which;
    const sessionPop = document.getElementById('sessionPopover');
    const guardPop = document.getElementById('jointGuardPopover');
    const backdrop = document.getElementById('popoverBackdrop');
    const sessionBtn = document.getElementById('sessionPopoverBtn');
    const guardBtn = document.getElementById('jointGuardPopoverBtn');

    sessionPop.hidden = which !== 'session';
    guardPop.hidden = which !== 'guard';
    backdrop.hidden = false;
    sessionBtn.setAttribute('aria-expanded', which === 'session' ? 'true' : 'false');
    guardBtn.setAttribute('aria-expanded', which === 'guard' ? 'true' : 'false');
  }

  function closePopovers() {
    activePopover = null;
    const sessionPop = document.getElementById('sessionPopover');
    const guardPop = document.getElementById('jointGuardPopover');
    const backdrop = document.getElementById('popoverBackdrop');
    const sessionBtn = document.getElementById('sessionPopoverBtn');
    const guardBtn = document.getElementById('jointGuardPopoverBtn');
    if (sessionPop) sessionPop.hidden = true;
    if (guardPop) guardPop.hidden = true;
    if (backdrop) backdrop.hidden = true;
    if (sessionBtn) sessionBtn.setAttribute('aria-expanded', 'false');
    if (guardBtn) guardBtn.setAttribute('aria-expanded', 'false');
  }

  function openDrawer(tabName) {
    closePopovers();
    if (tabName) activeDrawerTab = tabName;
    document.getElementById('drawerBackdrop').hidden = false;
    document.getElementById('studioDrawer').hidden = false;
    renderDrawerTabs();
    renderArmorPane();
    renderCodex();
  }

  function closeDrawer() {
    const backdrop = document.getElementById('drawerBackdrop');
    const drawer = document.getElementById('studioDrawer');
    if (backdrop) backdrop.hidden = true;
    if (drawer) drawer.hidden = true;
  }

  function renderDrawerTabs() {
    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      const isAct = btn.dataset.dtab === activeDrawerTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    document.getElementById('drawerPaneArmor').hidden = activeDrawerTab !== 'armor';
    document.getElementById('drawerPaneCodex').hidden = activeDrawerTab !== 'codex';
    document.getElementById('drawerPaneGuide').hidden = activeDrawerTab !== 'guide';
  }

  /* ------------------------------------------------------------------------
     RENDERERS (STRICTLY <= 3 FOCUS ZONES, ZERO OS EMOJIS)
     ------------------------------------------------------------------------ */
  function applyTheme() {
    document.body.setAttribute('data-theme', state.theme === 'light' ? 'light' : 'dark');
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === state.theme);
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'light' ? '#f5f0e6' : '#0b0c10');
  }

  function renderWelcomeGate() {
    const gate = document.getElementById('welcomeGate');
    if (!gate) return;
    gate.hidden = !!state.welcomeSeen;
    document.querySelectorAll('[data-wenergy]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.wenergy === welcomeEnergyChoice);
    });
  }

  function renderTopRail() {
    const spaceShort = DATA.SPACES[state.space]?.shortLabel || 'Zero-Gear';
    document.getElementById('sessionTriggerLabel').textContent =
      `${spaceShort} · ${energyLabel(state.energy)} · ${state.duration}m`;

    const guardBtn = document.getElementById('jointGuardPopoverBtn');
    const guardText = document.getElementById('jointGuardBtnText');
    const count = state.flaggedJoints.length;
    guardBtn.classList.toggle('guard-active', count > 0);
    guardText.textContent = count > 0 ? `Guard (${count})` : 'Joint Guard';

    const r7 = getRolling7History().length;
    const goalBtn = document.getElementById('goalPillBtn');
    goalBtn.classList.toggle('goal-met', r7 >= state.weeklyFloor);
    document.getElementById('headerFloorText').textContent = `Goal ${r7}/${state.weeklyFloor}`;
  }

  function renderStageDeck() {
    // Ready Station strip
    const presetBanner = document.getElementById('presetBanner');
    if (state.presetStation) {
      presetBanner.hidden = false;
      document.getElementById('presetBannerLabel').textContent = state.presetStation;
    } else {
      presetBanner.hidden = true;
    }

    const est = estimateDeckMinutes();
    const cardCount = state.deck.length;
    document.getElementById('deckEstimatePill').textContent =
      `~${est} min · ${cardCount} ${cardCount === 1 ? 'card' : 'cards'}`;

    const guardPill = document.getElementById('guardActivePill');
    if (state.flaggedJoints.length > 0) {
      guardPill.hidden = false;
      const names = state.flaggedJoints
        .map((id) => DATA.JOINTS.find((j) => j.id === id)?.label || id)
        .join(', ');
      guardPill.textContent = `Protecting: ${names}`;
    } else {
      guardPill.hidden = true;
    }

    document.getElementById('deckTitle').textContent = state.deckTitle;
    document.getElementById('deckSubtitle').textContent = state.deckSubtitle;

    const lowest = getLowestBucket();
    document.getElementById('missionNextFocus').textContent = `Next focus: ${lowest.name}`;

    const grid = document.getElementById('activeDeckGrid');
    grid.classList.toggle('single-card', cardCount === 1);

    if (!cardCount) {
      grid.innerHTML = `
        <div class="move-card">
          <h3 class="mc-title">Deck Empty</h3>
          <p class="mc-cue">Tap Deal New below or tap + to add a specific movement card.</p>
        </div>`;
      return;
    }

    const CHAIN_TIPS = {
      ckc: 'Closed Chain: hands or feet press into a steady surface (floor/wall/chair) for built-in joint support.',
      open: 'Open Chain: limb moves freely through space using slow, controlled muscle tension.',
      proprioception: 'Proprioception (Joint Sense): trains your brain to feel exact joint position without looking.',
      somatic: 'Somatic / Dance: smooth, flowing full-body movement and coordination.',
      recovery: 'Floor / Vagal: calm nervous-system reset and gentle decompression.'
    };

    const lockSvg = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.6" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;
    const removeSvg = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;

    grid.innerHTML = state.deck
      .map((card) => {
        const ex = getExerciseById(card.exerciseId);
        if (!ex) return '';
        const bucket = DATA.BUCKETS[ex.bucket] || DATA.BUCKETS.shoulders;
        const dose = formatCardDose(card, ex);
        const pacerTag = formatPacerTag(ex);
        const chainTip = CHAIN_TIPS[ex.chainType] || 'Movement style category';
        const pacerTip = ex.pacerMode === 'breath'
          ? 'Guided breathing cadence in seconds (inhale - slow exhale).'
          : 'Slow movement rhythm in seconds (lift - pause - slow lower) for joint control.';
        return `
          <article class="move-card ${card.locked ? 'is-locked' : ''}" style="--bcol:${bucket.color}" data-card-uid="${card.uid}">
            <div class="mc-top">
              <span class="mc-bucket">${escapeHtml(bucket.name)}</span>
              <span class="mc-chain mc-tip" title="${escapeHtml(chainTip)}">${escapeHtml(DATA.CHAIN_LABELS[ex.chainType] || ex.chainType)}</span>
            </div>
            <h2 class="mc-title">${escapeHtml(ex.name)}</h2>
            <div class="mc-dose-row">
              <span>${escapeHtml(dose)}</span>
              <span class="mc-pacer-tag mc-tip" title="${escapeHtml(pacerTip)}">&middot; ${escapeHtml(pacerTag)}</span>
            </div>
            <p class="mc-cue">${escapeHtml(ex.cues)}</p>
            <div class="mc-actions">
              <div class="mc-actions-left">
                <button type="button" class="micro-btn" data-action="demo" data-uid="${card.uid}">Demo</button>
                <button type="button" class="micro-btn" data-action="swap" data-uid="${card.uid}">Swap</button>
                <button type="button" class="micro-btn" data-action="pick" data-uid="${card.uid}">Pick</button>
              </div>
              <div class="mc-actions-left">
                <button type="button" class="mc-icon-btn ${card.locked ? 'locked' : ''}" data-action="lock" data-uid="${card.uid}" title="${card.locked ? 'Unlock card' : 'Keep card on next deal'}" aria-label="${card.locked ? 'Unlock card' : 'Lock card'}">${lockSvg}</button>
                <button type="button" class="mc-icon-btn remove" data-action="remove" data-uid="${card.uid}" title="Remove card from deck" aria-label="Remove card">${removeSvg}</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderDock() {
    const soundBtn = document.getElementById('btnSoundToggle');
    if (soundBtn) {
      soundBtn.classList.toggle('active', state.soundEnabled);
      soundBtn.textContent = state.soundEnabled ? 'Chimes' : 'Muted';
    }
    updateUndoButton();
  }

  function renderSessionPopover() {
    document.querySelectorAll('#spaceSelector [data-space]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.space === state.space);
    });
    const spaceObj = DATA.SPACES[state.space];
    document.getElementById('spaceHint').textContent = spaceObj ? spaceObj.desc : '';

    document.querySelectorAll('#energySelector [data-energy]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.energy === state.energy);
    });
    document.querySelectorAll('#durationSelector [data-duration]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.duration) === state.duration);
    });
    document.getElementById('focusBucketSelect').value = state.focusBucket;

    document.getElementById('quickMenusStrip').innerHTML = DATA.QUICK_MENUS.map(
      (m) => `
        <button type="button" class="qmenu-btn ${state.activeMenuId === m.id ? 'active' : ''}" data-qmenu="${m.id}">
          <strong>${escapeHtml(m.title)}</strong>
          <span>${escapeHtml(m.duration)} &middot; ${escapeHtml(m.tag)}</span>
        </button>
      `
    ).join('');
  }

  function renderJointGuardPopover() {
    const clearBtn = document.getElementById('btnClearJoints');
    clearBtn.hidden = state.flaggedJoints.length === 0;

    document.getElementById('jointChips').innerHTML = DATA.JOINTS.map((j) => {
      const flagged = state.flaggedJoints.includes(j.id);
      return `
        <button type="button" class="joint-chip-btn ${flagged ? 'flagged' : ''}" data-joint="${j.id}">
          <strong>${escapeHtml(j.label)}${flagged ? ' (Guarded)' : ''}</strong>
          <span>${escapeHtml(j.note)}</span>
        </button>
      `;
    }).join('');
  }

  function renderArmorPane() {
    const { rank, nextRank } = getCurrentRank();
    document.getElementById('heroRankIcon').textContent = rank.icon;
    document.getElementById('headerRankText').textContent = `Lv. ${rank.level}`;
    document.getElementById('heroRankTitle').textContent = rank.title;
    document.getElementById('heroXpCurrent').textContent = `${state.xp} XP`;

    if (nextRank) {
      const span = Math.max(1, nextRank.minXp - rank.minXp);
      const pct = Math.min(100, Math.round(((state.xp - rank.minXp) / span) * 100));
      document.getElementById('heroXpFill').style.width = `${pct}%`;
      document.getElementById('heroXpNext').textContent = `${nextRank.minXp - state.xp} XP to ${nextRank.title}`;
    } else {
      document.getElementById('heroXpFill').style.width = '100%';
      document.getElementById('heroXpNext').textContent = 'Master Rank Reached';
    }

    const r7 = getRolling7History();
    document.getElementById('statTotalSessions').textContent = String(state.history.length);
    document.getElementById('statRolling7').textContent = String(r7.length);
    document.getElementById('statSmartStops').textContent = String(state.smartStops || 0);

    document.getElementById('floorTargetDisplay').textContent = String(state.weeklyFloor);
    const floorPct = Math.min(100, Math.round((r7.length / Math.max(1, state.weeklyFloor)) * 100));
    document.getElementById('floorMeterFill').style.width = `${floorPct}%`;
    document.getElementById('floorStatusCopy').textContent =
      r7.length >= state.weeklyFloor
        ? `Rolling 7-day floor met (${r7.length}/${state.weeklyFloor}). Everything else this week is pure bonus.`
        : `${r7.length} of ${state.weeklyFloor} completed in the last 7 days — even a 3-min Rule of One counts.`;

    // Armor Rings
    const bucketCounts = getBucketCounts7Days();
    document.getElementById('armorRingsGrid').innerHTML = Object.values(DATA.BUCKETS)
      .map((b) => {
        const cur = bucketCounts[b.id] || 0;
        return `
          <button type="button" class="armor-ring-row" style="--bcol:${b.color}" data-ring-bucket="${b.id}">
            <div>
              <strong>${escapeHtml(b.name)}</strong>
              <small>${escapeHtml(b.desc)}</small>
            </div>
            <span class="armor-ring-count">${cur} / ${b.weeklyTarget}</span>
          </button>
        `;
      })
      .join('');

    // Studio Badges
    document.getElementById('badgesCountMeta').textContent =
      `${state.badges.length} / ${DATA.BADGES.length}`;
    document.getElementById('badgesGrid').innerHTML = DATA.BADGES.map((b) => {
      const unlocked = state.badges.includes(b.id);
      return `
        <div class="badge-tile ${unlocked ? 'unlocked' : ''}" title="${escapeHtml(b.desc)}">
          <strong>${escapeHtml(b.icon)}</strong>
          <span>${escapeHtml(b.name)}</span>
        </div>
      `;
    }).join('');

    // Recent History
    const histEl = document.getElementById('historyList');
    if (!state.history.length) {
      histEl.innerHTML = `<div class="history-item">No quests logged yet. Start a 3-min or 8-min session to begin your rolling 7-day log.</div>`;
    } else {
      histEl.innerHTML = state.history
        .slice(0, 12)
        .map((h) => {
          const dt = new Date(h.timestamp).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric'
          });
          const stopTag = h.earlyStop ? ' · Smart Stop' : '';
          return `
            <div class="history-item">
              <strong>${escapeHtml(h.title)}</strong>
              <div style="color:var(--ink-muted);font-size:0.7rem;margin-top:2px;">
                ${dt} &middot; ${h.moveCount} moves &middot; +${h.xp} XP${stopTag}
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  function renderCodex() {
    const q = (document.getElementById('codexSearch')?.value || '').trim().toLowerCase();
    const list = getAllExercises().filter((ex) => {
      if (activeCodexFilter === 'favorites' && !state.favorites.includes(ex.id)) return false;
      if (activeCodexFilter === 'snoozed' && !state.snoozed.includes(ex.id)) return false;
      if (
        activeCodexFilter !== 'all' &&
        activeCodexFilter !== 'favorites' &&
        activeCodexFilter !== 'snoozed' &&
        ex.bucket !== activeCodexFilter
      ) {
        return false;
      }
      if (q) {
        const equipText = (ex.equipment || []).map((k) => DATA.EQUIPMENT_LABELS[k] || k).join(' ');
        const hay = `${ex.name} ${ex.cues} ${equipText} ${DATA.BUCKETS[ex.bucket]?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const el = document.getElementById('codexGrid');
    if (!list.length) {
      el.innerHTML = `<div class="codex-item">No moves match this filter yet.</div>`;
      return;
    }

    el.innerHTML = list
      .map((ex) => {
        const b = DATA.BUCKETS[ex.bucket] || DATA.BUCKETS.shoulders;
        const isFav = state.favorites.includes(ex.id);
        const isSnoozed = state.snoozed.includes(ex.id);
        return `
          <div class="codex-item">
            <div class="codex-item-top">
              <strong>${escapeHtml(ex.name)}</strong>
              <span class="mc-bucket" style="--bcol:${b.color}">${escapeHtml(b.name)}</span>
            </div>
            <p>${escapeHtml(ex.cues)}</p>
            <div class="codex-item-actions">
              <button type="button" class="micro-btn" data-codex-demo="${ex.id}">Demo</button>
              <button type="button" class="micro-btn" data-codex-add="${ex.id}">+ Add to Deck</button>
              <button type="button" class="micro-btn ${isFav ? 'active' : ''}" data-codex-fav="${ex.id}">${isFav ? 'Favorited' : 'Favorite'}</button>
              <button type="button" class="micro-btn ${isSnoozed ? 'active' : ''}" data-codex-snooze="${ex.id}">${isSnoozed ? 'Unsnooze' : 'Snooze'}</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderFieldGuide() {
    const el = document.getElementById('fieldGuideGrid');
    if (!el) return;
    el.innerHTML = DATA.HYPERMOBILITY_GUIDE.map(
      (sec) => `
        <div class="guide-box">
          <strong>${escapeHtml(sec.title)}</strong>
          <ul>
            ${sec.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
          </ul>
        </div>
      `
    ).join('');
  }

  /* ------------------------------------------------------------------------
     GOLD-LINE SOMATIC POSTURE DEMO MODAL (+ OPTIONAL VIDEO CLIP)
     ------------------------------------------------------------------------ */
  function openDemoModal(ex) {
    if (!ex || !DIAGRAMS) return;
    stopDemoMedia();
    demoExercise = ex;

    const bucket = DATA.BUCKETS[ex.bucket] || DATA.BUCKETS.shoulders;
    document.getElementById('demoKicker').textContent =
      `${bucket.name.toUpperCase()} · ${formatPacerTag(ex).toUpperCase()}`;
    document.getElementById('demoMoveTitle').textContent = ex.name;
    document.getElementById('demoFormCue').textContent = ex.cues || '';
    document.getElementById('demoBreathCue').textContent = ex.breathCue || '';

    const media = DIAGRAMS.parseMedia(ex);
    const tabs = document.getElementById('demoModeTabs');
    tabs.hidden = !media;
    demoMode = media ? 'video' : 'diagram';

    document.getElementById('demoModal').hidden = false;
    renderDemoContent();
  }

  function renderDemoContent() {
    if (!demoExercise || !DIAGRAMS) return;
    stopDemoMedia();

    const diagramEl = document.getElementById('demoDiagramCanvas');
    const videoEl = document.getElementById('demoVideoWrap');
    const phaseBtns = document.getElementById('demoPhaseBtns');
    const playBtn = document.getElementById('btnDemoPlayToggle');
    const media = DIAGRAMS.parseMedia(demoExercise);

    document.querySelectorAll('#demoModeTabs [data-dmode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.dmode === demoMode);
    });

    if (demoMode === 'video' && media) {
      diagramEl.hidden = true;
      phaseBtns.hidden = true;
      videoEl.hidden = false;
      if (media.type === 'youtube') {
        videoEl.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(media.id)}?rel=0" title="${escapeHtml(demoExercise.name)} video demo" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
      } else {
        videoEl.innerHTML = `<video src="${escapeHtml(media.url)}" autoplay loop muted playsinline controls></video>`;
      }
      return;
    }

    videoEl.hidden = true;
    diagramEl.hidden = false;
    phaseBtns.hidden = false;
    document.querySelectorAll('#demoPhaseBtns [data-demo-pose]').forEach((b) => b.classList.remove('active'));
    playBtn.textContent = 'Pause';
    demoCtrl = DIAGRAMS.createController(diagramEl, demoExercise, { autoplay: true });
  }

  function closeDemoModal() {
    stopDemoMedia();
    demoExercise = null;
    const modal = document.getElementById('demoModal');
    if (modal) modal.hidden = true;
  }

  /* ------------------------------------------------------------------------
     SWAP / ADD PICKER MODAL
     ------------------------------------------------------------------------ */
  function openPicker(mode, cardUid = null) {
    pickerContext = { mode, cardUid };
    document.getElementById('pickerTitle').textContent =
      mode === 'add' ? 'Add Card to Deck' : 'Choose Replacement Move';
    document.getElementById('pickerSearch').value = '';
    document.getElementById('pickerShowAll').checked = false;
    document.getElementById('pickerModal').hidden = false;
    renderPickerList();
  }

  function closePicker() {
    pickerContext = null;
    document.getElementById('pickerModal').hidden = true;
  }

  function renderPickerList() {
    const q = (document.getElementById('pickerSearch').value || '').trim().toLowerCase();
    const showAll = document.getElementById('pickerShowAll').checked;
    const inDeck = new Set(state.deck.map((c) => c.exerciseId));

    const pool = getCompatiblePool({
      ignoreSpace: showAll,
      ignoreEnergy: true
    }).filter((ex) => {
      if (inDeck.has(ex.id)) return false;
      if (!q) return true;
      const equipText = (ex.equipment || []).map((k) => DATA.EQUIPMENT_LABELS[k] || k).join(' ');
      const hay = `${ex.name} ${equipText} ${DATA.BUCKETS[ex.bucket]?.name || ''} ${ex.cues}`.toLowerCase();
      return hay.includes(q);
    });

    const listEl = document.getElementById('pickerList');
    if (!pool.length) {
      listEl.innerHTML = `<div class="codex-item">No compatible moves found. Try checking "All spaces" or clearing search.</div>`;
      return;
    }

    listEl.innerHTML = pool
      .map((ex) => {
        const b = DATA.BUCKETS[ex.bucket];
        const equip = (ex.equipment || []).map((k) => DATA.EQUIPMENT_LABELS[k] || k).join(', ');
        return `
          <button type="button" class="picker-item" data-pick-ex="${ex.id}">
            <strong>${escapeHtml(ex.name)}</strong>
            <span>${escapeHtml(b.name)} &middot; ${escapeHtml(ex.dose || formatPacerTag(ex))} &middot; ${escapeHtml(equip || 'Bodyweight')}</span>
          </button>
        `;
      })
      .join('');
  }

  function applyPickerSelection(exId) {
    const ex = getExerciseById(exId);
    if (!ex || !pickerContext) return;
    pushUndoSnapshot();

    if (pickerContext.mode === 'add') {
      state.deck.push(createDeckCard(ex));
      state.activeMenuId = null;
      showToast(`Added: ${ex.name}`);
    } else if (pickerContext.mode === 'swap') {
      const idx = state.deck.findIndex((c) => c.uid === pickerContext.cardUid);
      if (idx !== -1) {
        const wasLocked = state.deck[idx].locked;
        const card = createDeckCard(ex);
        card.locked = wasLocked;
        state.deck[idx] = card;
        state.activeMenuId = null;
        unlockBadge('card_alchemist');
        showToast(`Replaced with: ${ex.name}`);
      }
    }

    saveState();
    AUDIO.cardSwap();
    closePicker();
    renderAll();
  }

  /* ------------------------------------------------------------------------
     CUSTOM MOVE BUILDER & JSON BACKUP
     ------------------------------------------------------------------------ */
  function openCustomMoveModal() {
    document.getElementById('customMoveModal').hidden = false;
  }

  function closeCustomMoveModal() {
    document.getElementById('customMoveModal').hidden = true;
  }

  function handleCustomMoveSubmit(e) {
    e.preventDefault();
    const name = document.getElementById('cmName').value.trim();
    if (!name) return;
    const bucket = document.getElementById('cmBucket').value;
    const pacerMode = document.getElementById('cmPacer').value;
    const energy = document.getElementById('cmEnergy').value;
    const dose = document.getElementById('cmDose').value.trim() || '2 × 8 slow reps';
    const cues =
      document.getElementById('cmCues').value.trim() ||
      'Keep knees and elbows 5% soft; move with slow control.';
    const breathCue =
      document.getElementById('cmBreath').value.trim() ||
      '360° rib expansion on inhale; lift pelvic floor gently on exhale.';
    const videoUrl = (document.getElementById('cmVideoUrl')?.value || '').trim();

    const spaces = [];
    if (document.getElementById('cmUpstairs').checked) spaces.push('upstairs');
    if (document.getElementById('cmDownstairs').checked) spaces.push('downstairs');
    if (document.getElementById('cmTravel').checked) spaces.push('travel');
    if (!spaces.length) spaces.push('upstairs', 'downstairs', 'travel');

    const newEx = {
      id: 'custom_' + Date.now().toString(36),
      name,
      bucket,
      chainType: 'somatic',
      equipment: ['none'],
      spaces,
      energy: [energy],
      posture: energy === 'low' ? 'seated' : 'standing',
      jointLoad: [],
      dose,
      sets: 2,
      reps: pacerMode === 'breath' ? 6 : 8,
      holdSec: pacerMode === 'flow' ? 60 : 25,
      pacerMode,
      tempo:
        pacerMode === 'breath'
          ? { inhale: 4, hold: 1, exhale: 7, labels: ['Inhale 360°', 'Soft Pause', 'Long Exhale'] }
          : { up: 2, hold: 1, down: 3, labels: ['Move Smoothly', 'Soft Pause', 'Slow Lower'] },
      cues,
      breathCue,
      videoUrl: videoUrl || undefined,
      tensegrityTip: 'Custom Studio Move'
    };

    state.customExercises.push(newEx);
    saveState();
    e.target.reset();
    closeCustomMoveModal();
    renderCodex();
    showToast(`Saved "${name}" to your Move Codex.`);
  }

  function exportJsonBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tensegrity-quest-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup JSON exported.');
  }

  function importJsonBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const clean = sanitizeState(parsed);
        if (!clean) throw new Error('Invalid');
        state = clean;
        saveState();
        AUDIO.setEnabled(state.soundEnabled);
        renderAll();
        showToast('Backup imported cleanly.');
      } catch (_) {
        showToast('Could not read that JSON backup file.');
      }
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------------
     BRANDED 1080x1350 PNG QUEST CARD EXPORT
     ------------------------------------------------------------------------ */
  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = w;
        if (lines.length >= maxLines) break;
      } else {
        current = test;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines;
  }

  function exportQuestCardPng() {
    if (!state.deck.length) {
      showToast('Deal a deck first to export a Quest Card.');
      return;
    }
    const isLight = state.theme === 'light';
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background
    ctx.fillStyle = isLight ? '#f5f0e6' : '#0b0c10';
    ctx.fillRect(0, 0, 1080, 1350);

    // Subtle radial sage glow
    const grad = ctx.createRadialGradient(540, 320, 40, 540, 320, 620);
    grad.addColorStop(0, isLight ? 'rgba(37,122,98,0.12)' : 'rgba(70,168,140,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1350);

    const gold = isLight ? '#9a6f28' : '#e2c078';
    const ink = isLight ? '#19181d' : '#f6f2ea';
    const inkSub = isLight ? 'rgba(25,24,29,0.72)' : 'rgba(236,229,217,0.76)';
    const tileBg = isLight ? 'rgba(255,253,248,0.94)' : 'rgba(20,24,34,0.9)';
    const hairline = isLight ? 'rgba(25,24,29,0.14)' : 'rgba(255,244,224,0.16)';

    // Double gold foil border
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 44, 992, 1262);
    ctx.globalAlpha = 0.42;
    ctx.strokeRect(56, 56, 968, 1238);
    ctx.globalAlpha = 1;

    // Header
    ctx.textAlign = 'center';
    ctx.fillStyle = gold;
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('FLEUR DE DANCE  ·  TENSEGRITY QUEST', 540, 118);

    ctx.fillStyle = ink;
    ctx.font = '600 48px Cinzel, Georgia, serif';
    const titleLines = wrapCanvasText(ctx, state.deckTitle, 880, 2);
    let y = 186;
    titleLines.forEach((ln) => {
      ctx.fillText(ln, 540, y);
      y += 56;
    });

    ctx.fillStyle = inkSub;
    ctx.font = 'italic 28px "Cormorant Garamond", Georgia, serif';
    const metaLine = `${DATA.SPACES[state.space].shortLabel}  ·  ${energyLabel(state.energy)} Energy  ·  ~${estimateDeckMinutes()} min`;
    ctx.fillText(metaLine, 540, y + 6);

    // Cards
    const cards = state.deck.slice(0, 5);
    const startY = y + 54;
    const availH = 1175 - startY;
    const gap = 18;
    const boxH = Math.min(200, Math.floor((availH - gap * (cards.length - 1)) / cards.length));

    ctx.textAlign = 'left';
    cards.forEach((card, i) => {
      const ex = getExerciseById(card.exerciseId);
      if (!ex) return;
      const b = DATA.BUCKETS[ex.bucket] || DATA.BUCKETS.shoulders;
      const cy = startY + i * (boxH + gap);

      ctx.fillStyle = tileBg;
      ctx.fillRect(88, cy, 904, boxH);
      ctx.strokeStyle = hairline;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(88, cy, 904, boxH);

      // Left accent stripe
      ctx.fillStyle = b.color;
      ctx.fillRect(88, cy, 7, boxH);

      ctx.fillStyle = b.color;
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(b.name.toUpperCase(), 118, cy + 34);

      ctx.fillStyle = gold;
      ctx.textAlign = 'right';
      ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${formatCardDose(card, ex)}  ·  ${formatPacerTag(ex)}`, 966, cy + 34);

      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      ctx.font = '600 28px Cinzel, Georgia, serif';
      ctx.fillText(ex.name, 118, cy + 74);

      ctx.fillStyle = inkSub;
      ctx.font = '400 19px "Plus Jakarta Sans", sans-serif';
      const cueLines = wrapCanvasText(ctx, ex.cues, 840, boxH > 155 ? 2 : 1);
      cueLines.forEach((ln, li) => {
        ctx.fillText(ln, 118, cy + 112 + li * 26);
      });
    });

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = gold;
    ctx.font = 'italic 24px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('Soft joints  ·  360° breath  ·  Smart stops earn full credit  ·  fleurdedance.com', 540, 1258);

    const a = document.createElement('a');
    a.download = `tensegrity-quest-card-${new Date().toISOString().slice(0, 10)}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    showToast('Branded Quest Card PNG downloaded.');
  }

  /* ------------------------------------------------------------------------
     IFRAME AUTO-RESIZE BRIDGE (Measures Inner #appShell Only)
     ------------------------------------------------------------------------ */
  function postIframeHeight() {
    try {
      if (window.parent === window) return;
      const shell = document.getElementById('appShell');
      if (!shell) return;
      const h = Math.ceil(shell.getBoundingClientRect().height);
      if (h > 300) {
        window.parent.postMessage({ type: 'fddResize', height: h }, '*');
      }
    } catch (_) {}
  }

  /* ------------------------------------------------------------------------
     EVENT BINDINGS
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Welcome Check-In Gate
    document.getElementById('welcomeEnergyGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-wenergy]');
      if (!btn) return;
      welcomeEnergyChoice = btn.dataset.wenergy;
      renderWelcomeGate();
    });

    document.getElementById('welcomeStartDeckBtn').addEventListener('click', () => {
      state.energy = welcomeEnergyChoice;
      state.space = 'upstairs';
      state.duration = 8;
      state.welcomeSeen = true;
      dealFreshDeck({ skipUndo: true, keepLocked: false });
    });

    document.getElementById('welcomeRuleOfOneBtn').addEventListener('click', () => {
      state.energy = welcomeEnergyChoice;
      state.space = 'upstairs';
      state.welcomeSeen = true;
      loadQuickMenu('rule_of_one', { skipUndo: true });
    });

    document.getElementById('welcomeQuickMenusBtn').addEventListener('click', () => {
      state.energy = welcomeEnergyChoice;
      state.welcomeSeen = true;
      if (!state.deck.length) dealFreshDeck({ skipUndo: true, silent: true });
      saveState();
      renderAll();
      openPopover('session');
    });

    function returnToStart() {
      stopAllMediaAndTimers();
      closePopovers();
      closeDrawer();
      welcomeEnergyChoice = state.energy;
      state.welcomeSeen = false;
      saveState();
      renderWelcomeGate();
    }

    document.getElementById('brandHomeBtn').addEventListener('click', returnToStart);
    document.getElementById('backStartBtn').addEventListener('click', returnToStart);

    // Top Rail Triggers
    document.getElementById('sessionPopoverBtn').addEventListener('click', () => openPopover('session'));
    document.getElementById('jointGuardPopoverBtn').addEventListener('click', () => openPopover('guard'));
    document.getElementById('popoverBackdrop').addEventListener('click', closePopovers);
    document.querySelectorAll('[data-close-popover]').forEach((btn) => {
      btn.addEventListener('click', closePopovers);
    });

    document.getElementById('goalPillBtn').addEventListener('click', () => openDrawer('armor'));
    document.getElementById('drawerOpenBtn').addEventListener('click', () => openDrawer(activeDrawerTab));
    document.getElementById('drawerCloseBtn').addEventListener('click', closeDrawer);
    document.getElementById('drawerBackdrop').addEventListener('click', closeDrawer);

    // Drawer Tabs
    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDrawerTab = btn.dataset.dtab;
        renderDrawerTabs();
        if (activeDrawerTab === 'armor') renderArmorPane();
        if (activeDrawerTab === 'codex') renderCodex();
      });
    });

    // Stage Ready Station Clear
    document.getElementById('btnClearPreset').addEventListener('click', () => {
      state.presetStation = '';
      saveState();
      renderStageDeck();
    });

    // Stage Deck Card Actions
    document.getElementById('activeDeckGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const cardUid = btn.dataset.uid;
      if (action === 'demo') {
        const card = state.deck.find((c) => c.uid === cardUid);
        const ex = card ? getExerciseById(card.exerciseId) : null;
        if (ex) openDemoModal(ex);
      } else if (action === 'swap') {
        swapSingleCard(cardUid);
      } else if (action === 'pick') {
        openPicker('swap', cardUid);
      } else if (action === 'lock') {
        const card = state.deck.find((c) => c.uid === cardUid);
        if (card) {
          card.locked = !card.locked;
          saveState();
          AUDIO.cardSwap();
          renderStageDeck();
          showToast(card.locked ? 'Card locked for next deal.' : 'Card unlocked.');
        }
      } else if (action === 'remove') {
        if (state.deck.length <= 1) {
          showToast('Keep at least 1 card — swap it instead.');
          return;
        }
        pushUndoSnapshot();
        state.deck = state.deck.filter((c) => c.uid !== cardUid);
        state.activeMenuId = null;
        saveState();
        AUDIO.cardSwap();
        renderAll();
      }
    });

    // Action Dock
    document.getElementById('btnRollDeck').addEventListener('click', () => dealFreshDeck());
    document.getElementById('btnAddCard').addEventListener('click', () => openPicker('add'));
    document.getElementById('btnStartSession').addEventListener('click', openRunner);
    document.getElementById('btnQuickComplete').addEventListener('click', () =>
      completeCurrentDeck({ earlyStop: false })
    );
    document.getElementById('btnSoundToggle').addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      AUDIO.setEnabled(state.soundEnabled);
      saveState();
      renderDock();
      showToast(state.soundEnabled ? 'Studio chimes enabled.' : 'Studio chimes muted.');
    });
    document.getElementById('undoBtn').addEventListener('click', undoLastChange);
    document.getElementById('exportCardQuickBtn').addEventListener('click', exportQuestCardPng);
    document.getElementById('exportCardDrawerBtn').addEventListener('click', exportQuestCardPng);

    // Session Popover Controls
    document.getElementById('spaceSelector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-space]');
      if (!btn || btn.dataset.space === state.space) return;
      state.space = btn.dataset.space;
      dealFreshDeck({ keepLocked: false });
    });

    document.getElementById('energySelector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-energy]');
      if (!btn || btn.dataset.energy === state.energy) return;
      state.energy = btn.dataset.energy;
      dealFreshDeck({ keepLocked: false });
    });

    document.getElementById('durationSelector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-duration]');
      if (!btn) return;
      const dur = Number(btn.dataset.duration);
      if (dur === state.duration) return;
      state.duration = dur;
      dealFreshDeck({ keepLocked: true });
    });

    document.getElementById('focusBucketSelect').addEventListener('change', (e) => {
      state.focusBucket = e.target.value;
      dealFreshDeck({ keepLocked: false });
    });

    document.getElementById('quickMenusStrip').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-qmenu]');
      if (!btn) return;
      loadQuickMenu(btn.dataset.qmenu);
    });

    // Joint Guard Popover
    document.getElementById('jointChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-joint]');
      if (!btn) return;
      const jId = btn.dataset.joint;
      pushUndoSnapshot();
      if (state.flaggedJoints.includes(jId)) {
        state.flaggedJoints = state.flaggedJoints.filter((x) => x !== jId);
      } else {
        state.flaggedJoints.push(jId);
        autoProtectDeckForJoints(jId);
      }
      saveState();
      renderAll();
    });

    document.getElementById('btnClearJoints').addEventListener('click', () => {
      pushUndoSnapshot();
      state.flaggedJoints = [];
      saveState();
      showToast('Joint Guard cleared.');
      renderAll();
    });

    // Runner Sanctuary Modal
    document.getElementById('btnRunnerClose').addEventListener('click', closeRunner);
    document.getElementById('runnerViewToggle').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rview]');
      if (!btn || btn.dataset.rview === runnerView) return;
      runnerView = btn.dataset.rview;
      syncRunnerVisualMode();
    });
    document.getElementById('btnRunnerSwap').addEventListener('click', () => {
      const item = getActiveRunnerCard();
      if (item) swapSingleCard(item.card.uid);
    });
    document.getElementById('btnPacerPlay').addEventListener('click', togglePacer);
    document.getElementById('btnPacerReset').addEventListener('click', resetPacerVisual);
    document.getElementById('btnPacerSound').addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      AUDIO.setEnabled(state.soundEnabled);
      saveState();
      document.getElementById('btnPacerSound').textContent = state.soundEnabled ? 'Chimes On' : 'Chimes Off';
      renderDock();
    });
    document.getElementById('btnBankEarly').addEventListener('click', () =>
      completeCurrentDeck({ earlyStop: true })
    );
    document.getElementById('btnRunnerPrev').addEventListener('click', retreatRunner);
    document.getElementById('btnRunnerNext').addEventListener('click', advanceRunner);

    // Demo Modal
    document.getElementById('btnDemoClose').addEventListener('click', closeDemoModal);
    document.getElementById('btnDemoPlayToggle').addEventListener('click', () => {
      if (!demoCtrl) return;
      const next = !demoCtrl.isPlaying();
      demoCtrl.setPlaying(next);
      document.getElementById('btnDemoPlayToggle').textContent = next ? 'Pause' : 'Play';
      if (next) {
        document.querySelectorAll('#demoPhaseBtns [data-demo-pose]').forEach((b) => b.classList.remove('active'));
      }
    });
    document.getElementById('demoPhaseBtns').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-demo-pose]');
      if (!btn || !demoCtrl) return;
      demoCtrl.setPose(Number(btn.dataset.demoPose));
      document.getElementById('btnDemoPlayToggle').textContent = 'Play';
      document.querySelectorAll('#demoPhaseBtns [data-demo-pose]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
    });
    document.getElementById('demoModeTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dmode]');
      if (!btn || btn.dataset.dmode === demoMode) return;
      demoMode = btn.dataset.dmode;
      renderDemoContent();
    });

    // Picker Modal
    document.getElementById('btnPickerClose').addEventListener('click', closePicker);
    document.getElementById('pickerSearch').addEventListener('input', renderPickerList);
    document.getElementById('pickerShowAll').addEventListener('change', renderPickerList);
    document.getElementById('pickerList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-ex]');
      if (btn) applyPickerSelection(btn.dataset.pickEx);
    });

    // Complete Modal
    document.getElementById('btnCloseComplete').addEventListener('click', closeCompleteModal);

    // Custom Move Modal
    document.getElementById('btnOpenCustomMove').addEventListener('click', openCustomMoveModal);
    document.getElementById('btnCustomClose').addEventListener('click', closeCustomMoveModal);
    document.getElementById('customMoveForm').addEventListener('submit', handleCustomMoveSubmit);

    // Armor Pane Controls
    document.getElementById('btnFloorMinus').addEventListener('click', () => {
      state.weeklyFloor = Math.max(1, state.weeklyFloor - 1);
      saveState();
      renderAll();
    });
    document.getElementById('btnFloorPlus').addEventListener('click', () => {
      state.weeklyFloor = Math.min(7, state.weeklyFloor + 1);
      saveState();
      renderAll();
    });
    document.getElementById('armorRingsGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ring-bucket]');
      if (!btn) return;
      state.focusBucket = btn.dataset.ringBucket;
      closeDrawer();
      dealFreshDeck({ keepLocked: false });
    });
    document.getElementById('btnExportData').addEventListener('click', exportJsonBackup);
    document.getElementById('inputImportData').addEventListener('change', (e) => {
      importJsonBackup(e.target.files?.[0]);
      e.target.value = '';
    });

    // Codex Controls
    document.getElementById('codexSearch').addEventListener('input', renderCodex);
    document.getElementById('codexFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-codex-filter]');
      if (!btn) return;
      activeCodexFilter = btn.dataset.codexFilter;
      document.querySelectorAll('#codexFilters .pop-pill').forEach((p) => {
        p.classList.toggle('active', p.dataset.codexFilter === activeCodexFilter);
      });
      renderCodex();
    });
    document.getElementById('codexGrid').addEventListener('click', (e) => {
      const demoBtn = e.target.closest('[data-codex-demo]');
      if (demoBtn) {
        const ex = getExerciseById(demoBtn.dataset.codexDemo);
        if (ex) openDemoModal(ex);
        return;
      }
      const addBtn = e.target.closest('[data-codex-add]');
      if (addBtn) {
        const ex = getExerciseById(addBtn.dataset.codexAdd);
        if (ex) {
          pushUndoSnapshot();
          state.deck.push(createDeckCard(ex));
          state.activeMenuId = null;
          saveState();
          AUDIO.cardSwap();
          renderAll();
          showToast(`Added "${ex.name}" to your deck.`);
        }
        return;
      }
      const favBtn = e.target.closest('[data-codex-fav]');
      if (favBtn) {
        const id = favBtn.dataset.codexFav;
        state.favorites = state.favorites.includes(id)
          ? state.favorites.filter((x) => x !== id)
          : [...state.favorites, id];
        saveState();
        renderCodex();
        return;
      }
      const snoozeBtn = e.target.closest('[data-codex-snooze]');
      if (snoozeBtn) {
        const id = snoozeBtn.dataset.codexSnooze;
        state.snoozed = state.snoozed.includes(id)
          ? state.snoozed.filter((x) => x !== id)
          : [...state.snoozed, id];
        saveState();
        renderCodex();
      }
    });

    // Guide Theme Switcher
    document.getElementById('themeToggleGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-theme-choice]');
      if (!btn) return;
      state.theme = btn.dataset.themeChoice === 'light' ? 'light' : 'dark';
      saveState();
      applyTheme();
    });

    // Safe Keyboard Shortcuts (AGENTS.md compliant)
    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key === 'Escape') {
          closePicker();
          closeCustomMoveModal();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (!document.getElementById('demoModal').hidden) return closeDemoModal();
        if (!document.getElementById('pickerModal').hidden) return closePicker();
        if (!document.getElementById('customMoveModal').hidden) return closeCustomMoveModal();
        if (!document.getElementById('completeModal').hidden) return closeCompleteModal();
        if (runner.open) return closeRunner();
        closePopovers();
        closeDrawer();
        return;
      }

      if (!state.welcomeSeen) return;

      if (e.code === 'Space') {
        if (tag === 'BUTTON' || tag === 'A') return;
        e.preventDefault();
        if (runner.open) {
          togglePacer();
        } else if (
          document.getElementById('pickerModal').hidden &&
          document.getElementById('customMoveModal').hidden &&
          document.getElementById('completeModal').hidden &&
          document.getElementById('studioDrawer').hidden
        ) {
          openRunner();
        }
        return;
      }

      if ((e.key === 'r' || e.key === 'R') && !runner.open) {
        dealFreshDeck();
      } else if ((e.key === 'z' || e.key === 'Z') && !runner.open) {
        undoLastChange();
      }
    });
  }

  function renderAll() {
    applyTheme();
    renderWelcomeGate();
    renderTopRail();
    renderStageDeck();
    renderDock();
    renderSessionPopover();
    renderJointGuardPopover();
    renderArmorPane();
    postIframeHeight();
  }

  function init() {
    AUDIO.setEnabled(state.soundEnabled);
    renderFieldGuide();
    bindEvents();

    if (!state.deck.length) {
      dealFreshDeck({ skipUndo: true, silent: true });
    } else {
      renderAll();
    }

    if ('ResizeObserver' in window) {
      const shell = document.getElementById('appShell');
      if (shell) new ResizeObserver(postIframeHeight).observe(shell);
    }
    window.addEventListener('resize', postIframeHeight);

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js?v=2.1.0').catch(() => {});
    }
  }

  init();
})();
