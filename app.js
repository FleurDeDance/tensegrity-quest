/* ==========================================================================
   TENSEGRITY QUEST — Main Application Engine
   Zero-dependency, offline-first, localStorage persisted studio-RPG app
   ========================================================================== */

(function () {
  const DATA = window.TQ_DATA;
  const AUDIO = window.TQ_AUDIO;

  const STORAGE_KEY = 'tensegrity_quest_state_v1';

  const DEFAULT_STATE = {
    theme: 'studio',
    soundEnabled: true,
    space: 'upstairs',
    energy: 'steady',
    duration: 8,
    focusBucket: 'balanced',
    flaggedJoints: [],
    activeMenuId: null,
    deckTitle: 'Your Drawn Quest Deck',
    deckSubtitle: 'Swap, lock, or adjust any card in one tap.',
    deck: [], // [{ uid, exerciseId, sets, reps, holdSec, locked }]
    xp: 0,
    weeklyFloor: 2,
    smartStops: 0,
    swapsMade: 0,
    presetStation: '',
    badges: [],
    favorites: ['banded_external_rotations', 'dead_bug_wall', 'glute_bridge_bosu', 'vagal_prolonged_exhale'],
    snoozed: [],
    customExercises: [],
    history: [] // [{ id, timestamp, title, space, energy, buckets, moveCount, xp, earlyStop }]
  };

  let state = loadState();
  let pickerContext = null; // { mode: 'swap' | 'add', cardUid?: string }
  let activeCodexFilter = 'all';

  // Guided Session Runner ephemeral state
  let runner = {
    open: false,
    cardIndex: 0,
    currentSet: 1,
    sideIndex: 0, // 0 = Side 1, 1 = Side 2 (if perSide)
    timerId: null,
    running: false,
    phaseIdx: 0,
    phaseRemaining: 0,
    repCount: 1,
    holdRemaining: 0
  };

  /* ------------------------------------------------------------------------
     PERSISTENCE & HELPERS
     ------------------------------------------------------------------------ */
  function sanitizeState(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const merged = Object.assign(structuredCloneFallback(DEFAULT_STATE), parsed);
    if (!DATA.SPACES[merged.space]) merged.space = DEFAULT_STATE.space;
    if (!['low', 'steady', 'playful'].includes(merged.energy)) merged.energy = DEFAULT_STATE.energy;
    const validDurations = [3, 8, 12, 18];
    if (!validDurations.includes(Number(merged.duration))) merged.duration = DEFAULT_STATE.duration;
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
    return merged;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredCloneFallback(DEFAULT_STATE);
      const clean = sanitizeState(JSON.parse(raw));
      return clean || structuredCloneFallback(DEFAULT_STATE);
    } catch (e) {
      return structuredCloneFallback(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Graceful no-op if storage full/blocked
    }
  }

  function structuredCloneFallback(obj) {
    return JSON.parse(JSON.stringify(obj));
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

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ------------------------------------------------------------------------
     COMPATIBILITY FILTERING (SPACE, ENERGY, JOINTS)
     ------------------------------------------------------------------------ */
  function fitsSpace(ex, spaceId) {
    if (spaceId === 'upstairs' && ex.posture === 'floor') {
      return false;
    }
    if (ex.spaces && Array.isArray(ex.spaces)) {
      return ex.spaces.includes(spaceId);
    }
    const spaceEquip = DATA.SPACES[spaceId]?.equipment || [];
    if (ex.requiredEquip && ex.requiredEquip.length) {
      return ex.requiredEquip.some((eq) => spaceEquip.includes(eq));
    }
    if (!ex.equipment || !ex.equipment.length) return true;
    return ex.equipment.some((eq) => spaceEquip.includes(eq));
  }

  function fitsEnergy(ex, energy) {
    if (energy === 'low') {
      // Hashimoto's / Low-BP friendly: strictly floor or seated low-energy work
      return (ex.energy || []).includes('low') && (ex.posture === 'floor' || ex.posture === 'seated');
    }
    if (energy === 'steady') {
      return (ex.energy || []).includes('steady') || (ex.energy || []).includes('low');
    }
    return true; // playful allows full library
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
      locked: false,
      justSwapped: true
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
      sideLabels.length === 3
        ? ' each shape'
        : sideLabels.length === 2
          ? ' / side'
          : '';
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

  /* ------------------------------------------------------------------------
     ROLLING 7-DAY ANALYTICS & RPG PROGRESSION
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
     SMART DECK DEALER & MENU LOADER
     ------------------------------------------------------------------------ */
  function targetCardCount(duration) {
    if (duration <= 3) return 1;
    if (duration <= 8) return 3;
    if (duration <= 12) return 4;
    return 5;
  }

  function dealFreshDeck(opts = {}) {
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

    // Prioritize buckets that are lowest in the rolling 7-day window!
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
        // Gentle low-energy mix: recovery + gentle floor/seated stability
        const lowOrder = ['recovery', 'shoulders', 'lower', 'core', 'proprioception'];
        desiredBucket = lowOrder[result.length % lowOrder.length];
      } else if (count < 3) {
        // 3-Min Rule of One: target the LOWEST Armor Ring cleanly
        desiredBucket = sortedBuckets[result.length % sortedBuckets.length];
      } else {
        // Start with proprioception warm-up on slot 0, then fill lowest non-proprioception armor rings
        if (result.length === 0) {
          desiredBucket = 'proprioception';
        } else {
          desiredBucket = remainingBuckets[(result.length - 1) % remainingBuckets.length];
        }
      }

      let pool = getCompatiblePool({
        bucket: desiredBucket,
        excludeIds: Array.from(usedIds)
      });

      // Fallback 1: any compatible bucket for current space/energy/joints
      if (!pool.length) {
        pool = getCompatiblePool({
          bucket: 'balanced',
          excludeIds: Array.from(usedIds)
        });
      }
      // Fallback 2: relax energy if strict low-energy pool exhausted (never relaxes Joint Guard!)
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
    const focusLabel =
      focus === 'balanced' ? 'Smart Balanced' : DATA.BUCKETS[focus].name;
    state.deckTitle = `${focusLabel} Deck · ${spaceLabel}`;
    state.deckSubtitle =
      state.duration === 3
        ? 'Rule of One: just 1 high-value move. You have full permission to stop right after!'
        : `Tailored for ${state.energy} energy${state.flaggedJoints.length ? ' · protecting flagged joints' : ''}.`;

    saveState();
    if (!opts.silent) {
      AUDIO.cardSwap();
      if (droppedForJoints > 0) {
        showToast(`🛡️ Replaced ${droppedForJoints} locked card(s) to protect flagged joints.`);
      } else if (relaxedEnergy) {
        showToast('🎲 Deck dealt (included steady moves to honor your room & joint filters).');
      } else {
        showToast('🎲 Fresh movement deck dealt!');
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
        altPool = getCompatiblePool({
          bucket: 'balanced',
          excludeIds: Array.from(reservedIds)
        });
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
      showToast(`🛡️ Joint Guard auto-${parts.join(' & ')} card(s) to protect ${jointLabel}.`);
    }
  }

  function loadQuickMenu(menuId) {
    const menu = DATA.QUICK_MENUS.find((m) => m.id === menuId);
    if (!menu) return;

    if (menu.dynamic === 'rule_of_one') {
      state.duration = 3;
      state.activeMenuId = menu.id;
      const pool = getCompatiblePool();
      const pick = pickWeightedRandom(pool.length ? pool : getCompatiblePool({ ignoreEnergy: true }));
      if (!pick) {
        showToast('No compatible moves match your current filters — try un-snoozing or clearing a joint.');
        return;
      }
      state.deck = [createDeckCard(pick, state.energy, 1)];
      state.deckTitle = '⚡ Rule of One (3-Min Spark)';
      state.deckSubtitle = 'Walk in, do this single controlled move, and you have full permission to stop!';
      saveState();
      AUDIO.cardSwap();
      showToast('⚡ Rule of One loaded — zero pressure!');
      renderAll();
      return;
    }

    // Switch space, energy & duration cleanly to match the curated menu
    if (menu.space && menu.space !== 'any') {
      state.space = menu.space;
    }
    if (menu.energy) {
      state.energy = menu.energy;
    }
    if (menu.durationMin) {
      state.duration = menu.durationMin;
    }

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
        let altPool = getCompatiblePool({
          bucket: ex.bucket,
          excludeIds: excludeList
        });
        if (!altPool.length) {
          altPool = getCompatiblePool({
            bucket: 'balanced',
            excludeIds: excludeList
          });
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
    state.deckTitle = `${menu.icon} ${menu.title}`;
    state.deckSubtitle = menu.subtitle;
    saveState();
    AUDIO.cardSwap();
    if (skippedUnsafe > 0) {
      showToast(`Loaded ${menu.title} (skipped ${skippedUnsafe} move(s) to honor Joint Guard).`);
    } else {
      showToast(`Loaded: ${menu.title}`);
    }
    renderAll();
  }

  function swapSingleCard(cardUid) {
    const idx = state.deck.findIndex((c) => c.uid === cardUid);
    if (idx === -1) return;
    const currentCard = state.deck[idx];
    const currentEx = getExerciseById(currentCard.exerciseId);
    const excludeIds = state.deck.map((c) => c.exerciseId);

    // Prefer same bucket first, then any compatible move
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

    const pick = pickWeightedRandom(pool);
    const newCard = createDeckCard(pick);
    newCard.locked = currentCard.locked;
    state.deck[idx] = newCard;
    state.activeMenuId = null;
    state.swapsMade = (state.swapsMade || 0) + 1;

    const unlocked = [];
    unlockBadge('card_alchemist', unlocked);

    saveState();
    AUDIO.cardSwap();
    showToast(
      relaxedEnergy
        ? `🎲 Swapped to: ${pick.name} (steady-energy fallback)`
        : `🎲 Swapped to: ${pick.name}`
    );
    renderAll();

    // If runner is open and we swapped the active card, refresh runner seamlessly
    if (runner.open && runner.cardIndex === idx) {
      stopPacer(false);
      runner.currentSet = 1;
      runner.sideIndex = 0;
      renderRunner();
    }
  }

  /* ------------------------------------------------------------------------
     SESSION COMPLETION & REWARDS
     ------------------------------------------------------------------------ */
  function completeCurrentDeck(options = {}) {
    if (!state.deck.length) {
      showToast('Add at least one movement card first!');
      return;
    }
    const earlyStop = !!options.earlyStop;
    const buckets = state.deck
      .map((c) => getExerciseById(c.exerciseId)?.bucket)
      .filter(Boolean);

    // XP formula: generous even for 1-move snacks! Stopping early STILL awards full XP + wisdom bonus!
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
    if (rolling7.length >= state.weeklyFloor) {
      unlockBadge('floor_keeper', newlyUnlocked);
    }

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

  function getLowestBucket() {
    const counts = getBucketCounts7Days();
    const keys = Object.keys(DATA.BUCKETS);
    keys.sort((a, b) => counts[a] / DATA.BUCKETS[a].weeklyTarget - counts[b] / DATA.BUCKETS[b].weeklyTarget);
    return DATA.BUCKETS[keys[0]];
  }

  function openCompleteModal(info) {
    const modal = document.getElementById('completeModal');
    document.getElementById('completeEmblem').textContent = info.earlyStop ? '🧠' : info.leveledUp ? info.newRank.icon : '✦';
    document.getElementById('completeHeading').textContent = info.leveledUp
      ? `Rank Up: ${info.newRank.title}!`
      : info.earlyStop
      ? 'Smart Stop — Full Quest Banked!'
      : 'Quest Banked!';
    document.getElementById('completeSubtitle').textContent = info.earlyStop
      ? 'Listening before fatigue protects hypermobile connective tissue. That is mastery!'
      : 'You built joint stability without draining your energy tank.';

    const rewardsEl = document.getElementById('completeRewards');
    const uniqueBuckets = Array.from(new Set(info.buckets));
    rewardsEl.innerHTML =
      `<span class="reward-pill">+${info.baseXp} Tensegrity XP</span>` +
      uniqueBuckets
        .map((b) => `<span class="reward-pill">${DATA.BUCKETS[b].icon} ${DATA.BUCKETS[b].name} +1</span>`)
        .join('');

    const badgesEl = document.getElementById('completeNewBadges');
    if (info.newlyUnlocked.length) {
      badgesEl.classList.remove('hidden');
      badgesEl.innerHTML =
        `<strong>🏅 Badge Unlocked:</strong> ` +
        info.newlyUnlocked.map((b) => `${b.icon} ${escapeHtml(b.name)}`).join(' · ');
    } else {
      badgesEl.classList.add('hidden');
    }

    const nextBucket = getLowestBucket();
    const r7Count = getRolling7History().length;
    const goalTxt =
      r7Count >= state.weeklyFloor
        ? `Weekly Goal Met (${r7Count}/${state.weeklyFloor}) ✓`
        : `Weekly Goal: ${r7Count} of ${state.weeklyFloor} done`;
    document.getElementById('completeNextStep').innerHTML =
      `<strong>${goalTxt}</strong> · Next time you have 5 minutes, try <strong>${nextBucket.icon} ${nextBucket.name}</strong>.`;

    const select = document.getElementById('completePresetSelect');
    select.innerHTML =
      `<option value="">Skip for now</option>` +
      DATA.PRESET_STATIONS.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');

    modal.classList.remove('hidden');
  }

  /* ------------------------------------------------------------------------
     GUIDED SESSION RUNNER & VISUAL/AUDIO TEMPO + BREATH PACER
     ------------------------------------------------------------------------ */
  function openRunner() {
    state.deck = state.deck.filter((c) => !!getExerciseById(c.exerciseId));
    if (!state.deck.length) {
      showToast('Deal or add a movement card first!');
      return;
    }
    runner.open = true;
    runner.cardIndex = 0;
    runner.currentSet = 1;
    runner.sideIndex = 0;
    stopPacer(false);
    document.getElementById('runnerModal').classList.remove('hidden');
    renderRunner();
  }

  function closeRunner() {
    stopPacer();
    runner.open = false;
    document.getElementById('runnerModal').classList.add('hidden');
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

    // Dots
    document.getElementById('runnerDots').innerHTML = state.deck
      .map((_, i) => {
        const cls = i < runner.cardIndex ? 'done' : i === runner.cardIndex ? 'current' : '';
        return `<span class="runner-dot ${cls}"></span>`;
      })
      .join('');

    document.getElementById('runnerMetaBadges').innerHTML = `
      <span class="pill" style="background:${bucket.color}22;color:${bucket.color}">${bucket.icon} ${bucket.name}</span>
      <span class="pill pill-chain">${DATA.CHAIN_LABELS[ex.chainType] || ex.chainType}</span>
      <span class="pill pill-posture">${capitalize(ex.posture || 'standing')}</span>
    `;

    // Joint Guard safety warning inside Runner if a flagged joint is ever loaded
    const warnEl = document.getElementById('runnerJointWarning');
    if (warnEl) {
      const conflicts = (ex.jointLoad || []).filter((j) => state.flaggedJoints.includes(j));
      if (conflicts.length) {
        const names = conflicts
          .map((id) => DATA.JOINTS.find((j) => j.id === id)?.label || id)
          .join(', ');
        warnEl.textContent = `⚠️ Joint Guard Alert: this move loads your flagged ${names}. Tap "🎲 Swap Move" above for a safer alternative.`;
        warnEl.classList.remove('hidden');
      } else {
        warnEl.classList.add('hidden');
      }
    }

    document.getElementById('runnerMoveName').textContent = ex.name;

    const sideText =
      sideLabels.length > 0
        ? ` · ${sideLabels[runner.sideIndex] || `Side ${runner.sideIndex + 1}`} (${runner.sideIndex + 1}/${totalSides})`
        : '';
    document.getElementById('runnerSetPill').textContent =
      `Card ${runner.cardIndex + 1}/${state.deck.length} · Set ${runner.currentSet} of ${card.sets}${sideText} · ${formatCardDose(card, ex)}`;

    document.getElementById('runnerFormCue').textContent = ex.cues;
    document.getElementById('runnerBreathCue').textContent = ex.breathCue;
    document.getElementById('runnerTensegrityTip').textContent = ex.tensegrityTip
      ? `✨ Tensegrity Note: ${ex.tensegrityTip}`
      : '';

    const isLastCard = runner.cardIndex === state.deck.length - 1;
    const isLastSide = runner.sideIndex >= totalSides - 1;
    const isLastSet = runner.currentSet >= card.sets && isLastSide;

    const nextBtn = document.getElementById('btnRunnerNext');
    if (isLastCard && isLastSet) {
      nextBtn.textContent = 'Finish & Bank Quest ✦';
    } else if (!isLastSide) {
      const nextSideName = sideLabels[runner.sideIndex + 1] || `Side ${runner.sideIndex + 2}`;
      nextBtn.textContent = `Switch to ${nextSideName} →`;
    } else if (runner.currentSet < card.sets) {
      nextBtn.textContent = `Next Set (${runner.currentSet + 1}/${card.sets}) →`;
    } else {
      nextBtn.textContent = 'Next Card →';
    }

    document.getElementById('btnRunnerPrev').disabled =
      runner.cardIndex === 0 && runner.currentSet === 1 && runner.sideIndex === 0;

    document.getElementById('btnPacerSound').textContent = state.soundEnabled ? '🔔 Chimes On' : '🔕 Muted';
    resetPacerVisual();
  }

  function buildPhasesForExercise(ex) {
    if (ex.pacerMode === 'breath') {
      const t = ex.tempo || { inhale: 4, hold: 1, exhale: 7, labels: ['360° Inhale', 'Buoyant Pause', 'Long Vagal Exhale'] };
      return [
        { key: 'inhale', label: t.labels[0] || 'Inhale 360°', sec: t.inhale || 4, orb: 'expand' },
        { key: 'hold', label: t.labels[1] || 'Soft Pause', sec: t.hold || 1, orb: 'hold-glow' },
        { key: 'exhale', label: t.labels[2] || 'Long Exhale', sec: t.exhale || 7, orb: 'contract' }
      ].filter((p) => p.sec > 0);
    }
    if (ex.pacerMode === 'tempo') {
      const t = ex.tempo || { up: 2, hold: 1, down: 3, labels: ['Lift / Press', 'Control Pause', 'Slow Lower'] };
      if (ex.phaseOrder === 'down-hold-up') {
        return [
          { key: 'down', label: t.labels[0] || 'Slow Lower', sec: t.down || 3, orb: 'contract' },
          { key: 'hold', label: t.labels[1] || 'Pause Soft', sec: t.hold || 1, orb: 'hold-glow' },
          { key: 'up', label: t.labels[2] || 'Rise Soft-Knee', sec: t.up || 2, orb: 'expand' }
        ].filter((p) => p.sec > 0);
      }
      return [
        { key: 'up', label: t.labels[0] || 'Move Smoothly', sec: t.up || 2, orb: 'expand' },
        { key: 'hold', label: t.labels[1] || 'Pause Soft', sec: t.hold || 1, orb: 'hold-glow' },
        { key: 'down', label: t.labels[2] || 'Slow Lower', sec: t.down || 3, orb: 'contract' }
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
    orb.style.transitionDuration = '';
    orb.className = 'pacer-orb';
    runner.phaseIdx = 0;
    runner.phaseRemaining = 0;

    const labelEl = document.getElementById('pacerPhaseLabel');
    const countEl = document.getElementById('pacerCount');
    const subEl = document.getElementById('pacerSub');

    if (ex.pacerMode === 'hold' || ex.pacerMode === 'flow') {
      const sec = card.holdSec || ex.holdSec || 25;
      runner.holdRemaining = sec;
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
    document.getElementById('btnPacerPlay').textContent = '▶ Start Pacer';
  }

  function stopPacer(isPause = false) {
    if (runner.timerId) {
      clearInterval(runner.timerId);
      runner.timerId = null;
    }
    runner.running = false;
    const playBtn = document.getElementById('btnPacerPlay');
    if (playBtn) {
      playBtn.textContent = isPause ? '▶ Resume Pacer' : '▶ Start Pacer';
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
    const doneTitle = hasMoreSides
      ? `${sideLabels[runner.sideIndex]} Done!`
      : 'Set Complete!';
    const doneSub = hasMoreSides
      ? `Tap Switch to ${sideLabels[runner.sideIndex + 1]} →`
      : 'Rest 45–60s or continue';

    runner.running = true;
    document.getElementById('btnPacerPlay').textContent = '⏸ Pause Pacer';

    const orb = document.getElementById('pacerOrb');
    const labelEl = document.getElementById('pacerPhaseLabel');
    const countEl = document.getElementById('pacerCount');
    const subEl = document.getElementById('pacerSub');

    if (ex.pacerMode === 'hold' || ex.pacerMode === 'flow') {
      if (runner.holdRemaining <= 0) {
        runner.holdRemaining = card.holdSec || ex.holdSec || 25;
      }
      AUDIO.phase('up');
      let breatheToggle = true;
      const updateHoldUI = () => {
        labelEl.textContent = ex.pacerMode === 'flow' ? 'Move With Breath' : 'Hold Soft & Steady';
        countEl.textContent = `${runner.holdRemaining}s`;
        subEl.textContent = 'Stop early if form wobbles';
        orb.style.transitionDuration = '3.5s';
        orb.className = 'pacer-orb ' + (breatheToggle ? 'expand' : 'hold-glow');
      };
      updateHoldUI();
      runner.timerId = setInterval(() => {
        runner.holdRemaining -= 1;
        if (runner.holdRemaining % 4 === 0) breatheToggle = !breatheToggle;
        if (runner.holdRemaining <= 0) {
          stopPacer(false);
          orb.style.transitionDuration = '';
          orb.className = 'pacer-orb';
          labelEl.textContent = doneTitle;
          countEl.textContent = '✓';
          subEl.textContent = doneSub;
          AUDIO.setDone();
        } else {
          if (runner.holdRemaining <= 3) AUDIO.tick(false);
          updateHoldUI();
        }
      }, 1000);
      return;
    }

    // Tempo or Breath multi-phase pacer (preserves current phase when resuming from Pause!)
    const phases = buildPhasesForExercise(ex);
    const totalReps = card.reps || ex.reps || 8;
    const isFreshStart = runner.phaseRemaining <= 0 || runner.repCount > totalReps;
    if (isFreshStart) {
      if (runner.repCount > totalReps) runner.repCount = 1;
      runner.phaseIdx = 0;
      runner.phaseRemaining = phases[0].sec;
    }

    const applyPhaseUI = (isPhaseStart = false) => {
      const p = phases[runner.phaseIdx];
      labelEl.textContent = p.label;
      countEl.textContent = `${runner.phaseRemaining}`;
      subEl.textContent =
        ex.pacerMode === 'breath'
          ? `Breath ${runner.repCount} of ${totalReps}`
          : `Rep ${runner.repCount} of ${totalReps}`;
      if (isPhaseStart) {
        orb.style.transitionDuration = `${Math.max(0.6, runner.phaseRemaining)}s`;
      }
      orb.className = 'pacer-orb ' + p.orb;
    };

    AUDIO.phase(phases[runner.phaseIdx].key);
    applyPhaseUI(true);

    runner.timerId = setInterval(() => {
      runner.phaseRemaining -= 1;
      if (runner.phaseRemaining <= 0) {
        runner.phaseIdx += 1;
        if (runner.phaseIdx >= phases.length) {
          runner.phaseIdx = 0;
          runner.repCount += 1;
          if (runner.repCount > totalReps) {
            stopPacer(false);
            runner.phaseRemaining = 0;
            orb.style.transitionDuration = '';
            orb.className = 'pacer-orb';
            labelEl.textContent = doneTitle;
            countEl.textContent = '✓';
            subEl.textContent = doneSub;
            AUDIO.setDone();
            return;
          }
        }
        runner.phaseRemaining = phases[runner.phaseIdx].sec;
        AUDIO.phase(phases[runner.phaseIdx].key);
        applyPhaseUI(true);
      } else {
        AUDIO.tick(true);
        applyPhaseUI(false);
      }
    }, 1000);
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
     RENDERERS
     ------------------------------------------------------------------------ */
  function renderAll() {
    applyThemeAndAudio();
    renderHeader();
    renderQuestView();
    renderArmorView();
    renderCodexView();
  }

  function applyThemeAndAudio() {
    document.documentElement.setAttribute('data-theme', state.theme || 'studio');
    document.getElementById('btnThemeToggle').textContent = state.theme === 'hearth' ? '☀️' : '🌙';
    AUDIO.setEnabled(state.soundEnabled);
    document.getElementById('btnSoundToggle').textContent = state.soundEnabled ? '🔊' : '🔇';
  }

  function renderHeader() {
    const { rank } = getCurrentRank();
    document.getElementById('headerRankText').textContent = `Lv. ${rank.level} ${rank.title}`;
    document.getElementById('headerXpText').textContent = `${state.xp} XP`;

    const r7Count = getRolling7History().length;
    const floorMet = r7Count >= state.weeklyFloor;
    const pill = document.getElementById('headerFloorPill');
    pill.classList.toggle('met', floorMet);
    document.getElementById('headerFloorText').textContent = floorMet
      ? `Goal Met: ${r7Count}/${state.weeklyFloor} ✓`
      : `Goal: ${r7Count}/${state.weeklyFloor}`;
  }

  function renderQuestView() {
    // Mission hero & weekly goal strip
    const r7Count = getRolling7History().length;
    const goalPct = Math.min(100, Math.round((r7Count / Math.max(1, state.weeklyFloor)) * 100));
    const nextB = getLowestBucket();

    const estMin = estimateDeckMinutes();
    document.getElementById('missionHeading').textContent =
      state.deck.length === 1
        ? `Today’s ${estMin}-Min Spark: 1 Controlled Move`
        : `Today’s ${estMin}-Min Quest (${state.deck.length} Cards Ready)`;
    document.getElementById('missionGoalLabel').textContent =
      r7Count >= state.weeklyFloor
        ? `Weekly Goal Met: ${r7Count} of ${state.weeklyFloor} ✓`
        : `Weekly Goal: ${r7Count} of ${state.weeklyFloor} sessions`;
    document.getElementById('missionGoalFill').style.width = `${goalPct}%`;
    document.getElementById('missionNextFocus').textContent = `Next focus: ${nextB.icon} ${nextB.name}`;
    document.getElementById('btnStartSession').textContent = `▶ Start ~${estMin}-Min Session`;

    // Compact summary pills
    const spaceObj = DATA.SPACES[state.space];
    const energyLabel = state.energy === 'low' ? '🌿 Low / Floor' : state.energy === 'playful' ? '✨ Playful' : '⚖️ Steady';
    const jointPill = state.flaggedJoints.length
      ? `<button type="button" class="summary-pill summary-pill-btn warn" data-open-joint-guard="1">🛡️ Guarding ${state.flaggedJoints.length} joint${state.flaggedJoints.length === 1 ? '' : 's'}</button>`
      : `<button type="button" class="summary-pill summary-pill-btn" data-open-joint-guard="1">🛡️ All Joints Clear</button>`;
    document.getElementById('settingsSummaryPills').innerHTML = `
      <span class="summary-pill">${spaceObj.icon} ${spaceObj.shortLabel}</span>
      <span class="summary-pill">${energyLabel}</span>
      <span class="summary-pill">⏱ ~${estMin} min</span>
      ${jointPill}
    `;
    const quickJgBtn = document.getElementById('btnQuickJointGuard');
    if (quickJgBtn) {
      quickJgBtn.textContent = state.flaggedJoints.length
        ? `🛡️ Joint Guard (${state.flaggedJoints.length})`
        : '🛡️ Joint Guard';
      quickJgBtn.classList.toggle('jg-active', state.flaggedJoints.length > 0);
    }

    // Pre-set banner
    const banner = document.getElementById('presetBanner');
    if (state.presetStation) {
      banner.classList.remove('hidden');
      document.getElementById('presetBannerLabel').textContent = state.presetStation;
    } else {
      banner.classList.add('hidden');
    }

    // Space / Energy / Duration segmented controls
    document.querySelectorAll('#spaceSelector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.space === state.space);
    });
    document.getElementById('spaceHint').textContent = DATA.SPACES[state.space].desc;

    document.querySelectorAll('#energySelector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.energy === state.energy);
    });
    const energyHints = {
      low: 'Floor & seated priority — gentle on low energy and low blood pressure.',
      steady: 'Controlled CKC + proprioception — leaves you feeling more put together than before.',
      playful: 'Full playground unlocked — heavier holds, carries & dynamic single-leg stability.'
    };
    document.getElementById('energyHint').textContent = energyHints[state.energy];

    document.querySelectorAll('#durationSelector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.duration) === Number(state.duration));
    });

    document.getElementById('focusBucketSelect').value = state.focusBucket;

    // Joint Check-In Chips
    const clearBtn = document.getElementById('btnClearJoints');
    clearBtn.classList.toggle('hidden', state.flaggedJoints.length === 0);
    document.getElementById('jointChips').innerHTML = DATA.JOINTS.map((j) => {
      const flagged = state.flaggedJoints.includes(j.id);
      return `<button class="chip ${flagged ? 'joint-flagged' : ''}" data-joint="${j.id}" title="${escapeHtml(j.note)}">
        ${j.icon} ${j.label}${flagged ? ' · Guarded' : ''}
      </button>`;
    }).join('');

    // 1-Tap Doorway Menus
    document.getElementById('quickMenusStrip').innerHTML = DATA.QUICK_MENUS.map((m) => {
      const isActive = state.activeMenuId === m.id;
      return `<button class="menu-tile ${isActive ? 'active-menu' : ''}" data-menu-id="${m.id}">
        <div class="menu-tile-top">
          <span class="menu-tile-icon">${m.icon}</span>
          <span class="menu-tile-tag">${m.duration} · ${m.tag}</span>
        </div>
        <div class="menu-tile-title">${escapeHtml(m.title)}</div>
        <div class="menu-tile-sub">${escapeHtml(m.subtitle)}</div>
      </button>`;
    }).join('');

    // Active Deck
    document.getElementById('deckTitle').textContent = state.deckTitle;
    document.getElementById('deckSubtitle').textContent = state.deckSubtitle;

    const grid = document.getElementById('activeDeckGrid');
    if (!state.deck.length) {
      grid.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;">
        <p class="muted-text">No cards in your hand right now. Tap <strong>Deal Fresh Deck</strong> or pick a 1-Tap Doorway Menu above!</p>
      </div>`;
      return;
    }

    grid.innerHTML = state.deck
      .map((card) => {
        const ex = getExerciseById(card.exerciseId);
        if (!ex) return '';
        const bucket = DATA.BUCKETS[ex.bucket];
        const jointConflict = !fitsJoints(ex, state.flaggedJoints);
        const spaceMismatch = !fitsSpace(ex, state.space);

        const equipHtml = (ex.equipment || [])
          .slice(0, 3)
          .map((eq) => `<span class="equip-tag">${DATA.EQUIPMENT_LABELS[eq] || eq}</span>`)
          .join('');

        return `<article class="move-card ${card.locked ? 'locked' : ''} ${card.justSwapped ? 'just-swapped' : ''}" data-card-uid="${card.uid}">
          <div class="card-ribbon" style="background:${bucket.color}"></div>
          <div class="card-body">
            <div class="card-top-badges">
              <span class="pill" style="background:${bucket.color}20;color:${bucket.color}">${bucket.icon} ${bucket.name}</span>
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                <span class="pill pill-chain">${DATA.CHAIN_LABELS[ex.chainType] || ex.chainType}</span>
                <span class="pill pill-posture">${capitalize(ex.posture || 'standing')}</span>
              </div>
            </div>

            ${jointConflict ? `<div class="pill pill-warn">⚠️ Touches a flagged joint — tap Swap</div>` : ''}
            ${spaceMismatch ? `<div class="pill pill-warn">🏛️ Uses Home Gym gear — tap Swap for ${DATA.SPACES[state.space].shortLabel}</div>` : ''}

            <h3 class="card-title">${escapeHtml(ex.name)}</h3>

            <div class="card-dose-row">
              <span class="dose-label">${formatCardDose(card, ex)}</span>
              <div class="dose-stepper">
                <button class="step-btn" data-action="dose-minus" data-uid="${card.uid}" title="Lighter set">−</button>
                <button class="step-btn" data-action="dose-plus" data-uid="${card.uid}" title="Add set">＋</button>
              </div>
            </div>

            <p class="card-cue">${escapeHtml(ex.cues)}</p>
            <p class="card-breath">🌬️ ${escapeHtml(ex.breathCue)}</p>

            <div class="card-equip-row">${equipHtml}</div>
          </div>

          <div class="card-footer">
            <button class="card-action-btn" data-action="swap" data-uid="${card.uid}" title="Instant 1-tap swap">🎲 Swap</button>
            <button class="card-action-btn" data-action="pick" data-uid="${card.uid}" title="Browse compatible replacements">⇄ Pick</button>
            <button class="card-action-btn ${card.locked ? 'active-lock' : ''}" data-action="lock" data-uid="${card.uid}" title="Lock card when re-rolling">${card.locked ? '🔒 Locked' : '🔓 Lock'}</button>
            <button class="card-action-btn card-action-icon" data-action="remove" data-uid="${card.uid}" title="Remove card">✕</button>
          </div>
        </article>`;
      })
      .join('');

    // Clear one-shot animation flag
    state.deck.forEach((c) => (c.justSwapped = false));
  }

  function renderArmorView() {
    const { rank, nextRank } = getCurrentRank();
    document.getElementById('heroRankIcon').textContent = rank.icon;
    document.getElementById('heroRankTitle').textContent = `Lv. ${rank.level} · ${rank.title}`;
    document.getElementById('heroXpCurrent').textContent = `${state.xp} XP`;

    if (nextRank) {
      const span = nextRank.minXp - rank.minXp;
      const pct = Math.min(100, Math.round(((state.xp - rank.minXp) / span) * 100));
      document.getElementById('heroXpFill').style.width = `${pct}%`;
      document.getElementById('heroXpNext').textContent = `${nextRank.minXp - state.xp} XP to ${nextRank.title}`;
    } else {
      document.getElementById('heroXpFill').style.width = '100%';
      document.getElementById('heroXpNext').textContent = 'Max Rank Achieved ✦';
    }

    const r7 = getRolling7History();
    document.getElementById('statTotalSessions').textContent = state.history.length;
    document.getElementById('statRolling7').textContent = r7.length;
    document.getElementById('statSmartStops').textContent = state.smartStops || 0;

    // Weekly Floor
    document.getElementById('floorTargetDisplay').textContent = state.weeklyFloor;
    const floorPct = Math.min(100, Math.round((r7.length / Math.max(1, state.weeklyFloor)) * 100));
    document.getElementById('floorMeterFill').style.width = `${floorPct}%`;
    document.getElementById('floorStatusCopy').textContent =
      r7.length >= state.weeklyFloor
        ? `Weekly Floor met (${r7.length} of ${state.weeklyFloor} sessions in the last 7 days)! Everything beyond your floor is pure bonus XP.`
        : `${state.weeklyFloor - r7.length} more micro-session${state.weeklyFloor - r7.length === 1 ? '' : 's'} (even a 3-min Rule of One!) in the rolling 7-day window to hit your Floor.`;

    // Pre-Set Station selector
    const presetSel = document.getElementById('presetStationSelect');
    presetSel.innerHTML = DATA.PRESET_STATIONS.map(
      (s) => `<option value="${escapeHtml(s)}" ${state.presetStation === s ? 'selected' : ''}>${escapeHtml(s)}</option>`
    ).join('');

    // Rolling 7-Day Armor Rings
    const bucketCounts = getBucketCounts7Days();
    const radius = 34;
    const circumference = 2 * Math.PI * radius;

    document.getElementById('armorRingsGrid').innerHTML = Object.values(DATA.BUCKETS)
      .map((b) => {
        const count = bucketCounts[b.id] || 0;
        const pct = Math.min(1, count / b.weeklyTarget);
        const offset = circumference * (1 - pct);
        return `<button class="armor-ring-card" data-roll-bucket="${b.id}" title="${escapeHtml(b.desc)}">
          <div class="ring-svg-wrap">
            <svg class="ring-svg" width="82" height="82" viewBox="0 0 82 82">
              <circle cx="41" cy="41" r="${radius}" fill="none" stroke="var(--border)" stroke-width="7"></circle>
              <circle cx="41" cy="41" r="${radius}" fill="none" stroke="${b.color}" stroke-width="7"
                stroke-linecap="round" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"></circle>
            </svg>
            <span class="ring-center">${b.icon}</span>
          </div>
          <div class="ring-name">${b.name}</div>
          <div class="ring-count">${count} / ${b.weeklyTarget} this week</div>
        </button>`;
      })
      .join('');

    // Badges
    document.getElementById('badgesCountMeta').textContent = `${state.badges.length} / ${DATA.BADGES.length} unlocked`;
    document.getElementById('badgesGrid').innerHTML = DATA.BADGES.map((b) => {
      const unlocked = state.badges.includes(b.id);
      return `<div class="badge-card ${unlocked ? 'unlocked' : ''}">
        <span class="badge-icon">${b.icon}</span>
        <div>
          <div class="badge-name">${escapeHtml(b.name)}</div>
          <div class="badge-desc">${escapeHtml(b.desc)}</div>
        </div>
      </div>`;
    }).join('');

    // History list
    const histEl = document.getElementById('historyList');
    if (!state.history.length) {
      histEl.innerHTML = `<p class="muted-text">No sessions logged yet — complete your first 3-minute Rule of One to light up your Armor Rings!</p>`;
    } else {
      histEl.innerHTML = state.history
        .slice(0, 14)
        .map((h) => {
          const dt = new Date(h.timestamp).toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric'
          });
          const icons = (h.buckets || []).map((b) => DATA.BUCKETS[b]?.icon || '').join(' ');
          return `<div class="history-item">
            <div>
              <strong>${escapeHtml(h.title)}</strong>
              <div class="muted-inline">${dt} · ${DATA.SPACES[h.space]?.shortLabel || h.space} · ${h.moveCount} card${h.moveCount === 1 ? '' : 's'}${h.earlyStop ? ' · 🧠 Smart Stop' : ''}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span>${icons}</span>
              <span class="pill" style="background:var(--accent-soft);color:var(--accent)">+${h.xp} XP</span>
            </div>
          </div>`;
        })
        .join('');
    }
  }

  function renderCodexView() {
    const query = (document.getElementById('codexSearch').value || '').trim().toLowerCase();

    document.querySelectorAll('#codexFilters .chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.codexFilter === activeCodexFilter);
    });

    const filtered = getAllExercises().filter((ex) => {
      if (activeCodexFilter === 'favorites' && !state.favorites.includes(ex.id)) return false;
      if (activeCodexFilter === 'snoozed' && !state.snoozed.includes(ex.id)) return false;
      if (
        !['all', 'favorites', 'snoozed'].includes(activeCodexFilter) &&
        ex.bucket !== activeCodexFilter
      ) {
        return false;
      }
      if (query) {
        const hay = [
          ex.name,
          ex.cues,
          ex.breathCue,
          ex.source,
          ...(ex.equipment || []).map((eq) => DATA.EQUIPMENT_LABELS[eq] || eq)
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const grid = document.getElementById('codexGrid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="panel" style="grid-column:1/-1;text-align:center;"><p class="muted-text">No moves match that filter.</p></div>`;
    } else {
      grid.innerHTML = filtered
        .map((ex) => {
          const b = DATA.BUCKETS[ex.bucket];
          const isFav = state.favorites.includes(ex.id);
          const isSnoozed = state.snoozed.includes(ex.id);
          return `<article class="move-card">
            <div class="card-ribbon" style="background:${b.color}"></div>
            <div class="card-body">
              <div class="card-top-badges">
                <span class="pill" style="background:${b.color}20;color:${b.color}">${b.icon} ${b.name}</span>
                <span class="pill pill-chain">${DATA.CHAIN_LABELS[ex.chainType] || ex.chainType}</span>
              </div>
              <h3 class="card-title">${escapeHtml(ex.name)}</h3>
              <p class="card-cue">${escapeHtml(ex.cues)}</p>
              <div class="card-equip-row">
                ${(ex.equipment || []).map((eq) => `<span class="equip-tag">${DATA.EQUIPMENT_LABELS[eq] || eq}</span>`).join('')}
              </div>
            </div>
            <div class="card-footer">
              <button class="card-action-btn" data-codex-add="${ex.id}">＋ Deck</button>
              <button class="card-action-btn ${isFav ? 'active-lock' : ''}" data-codex-fav="${ex.id}">${isFav ? '★ Fav' : '☆ Fav'}</button>
              <button class="card-action-btn" data-codex-snooze="${ex.id}">${isSnoozed ? '👁️ Restore' : '🙈 Snooze'}</button>
            </div>
          </article>`;
        })
        .join('');
    }

    // Field guide
    document.getElementById('fieldGuideGrid').innerHTML = DATA.HYPERMOBILITY_GUIDE.map(
      (g) => `<div class="guide-card">
        <h3>${escapeHtml(g.title)}</h3>
        <ul>${g.items.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>
      </div>`
    ).join('');
  }

  /* ------------------------------------------------------------------------
     SWAP / ADD MOVE PICKER MODAL
     ------------------------------------------------------------------------ */
  function openPicker(context) {
    pickerContext = context;
    document.getElementById('pickerTitle').textContent =
      context.mode === 'swap' ? 'Choose Replacement Card' : 'Add a Card to Your Deck';
    document.getElementById('pickerSearch').value = '';
    document.getElementById('pickerShowAll').checked = false;
    document.getElementById('pickerModal').classList.remove('hidden');
    renderPickerList();
  }

  function renderPickerList() {
    const query = (document.getElementById('pickerSearch').value || '').trim().toLowerCase();
    const showAll = document.getElementById('pickerShowAll').checked;
    const inDeck = new Set(state.deck.map((c) => c.exerciseId));

    const pool = getCompatiblePool({
      ignoreSpace: showAll,
      ignoreEnergy: showAll,
      ignoreJoints: false
    }).filter((ex) => {
      if (!query) return true;
      return (
        ex.name.toLowerCase().includes(query) ||
        ex.cues.toLowerCase().includes(query) ||
        DATA.BUCKETS[ex.bucket].name.toLowerCase().includes(query) ||
        (ex.equipment || []).some((eq) => (DATA.EQUIPMENT_LABELS[eq] || eq).toLowerCase().includes(query))
      );
    });

    const listEl = document.getElementById('pickerList');
    if (!pool.length) {
      listEl.innerHTML = `<p class="muted-text" style="text-align:center;padding:18px;">No Joint-Guard-safe matches found. Try checking "Show all rooms" or adjusting your Joint Guard.</p>`;
      return;
    }

    listEl.innerHTML = pool
      .map((ex) => {
        const b = DATA.BUCKETS[ex.bucket];
        const already = inDeck.has(ex.id);
        return `<button class="picker-item" data-pick-ex="${ex.id}" ${already ? 'disabled' : ''}>
          <div>
            <div class="picker-item-title">${b.icon} ${escapeHtml(ex.name)} ${already ? '<span class="muted-inline">(already in deck)</span>' : ''}</div>
            <div class="picker-item-sub">${b.name} · ${capitalize(ex.posture || 'standing')} · ${(ex.equipment || []).map((eq) => DATA.EQUIPMENT_LABELS[eq] || eq).join(', ')}</div>
          </div>
          <span class="pill pill-chain">${already ? 'In Deck' : pickerContext?.mode === 'swap' ? 'Swap' : 'Add'}</span>
        </button>`;
      })
      .join('');
  }

  function closePicker() {
    document.getElementById('pickerModal').classList.add('hidden');
    pickerContext = null;
  }

  /* ------------------------------------------------------------------------
     NAVIGATION & EVENT WIRING
     ------------------------------------------------------------------------ */
  function switchTab(tabId) {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${tabId}`);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function capitalize(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  function bindEvents() {
    // Nav tabs
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Header toggles
    document.getElementById('btnThemeToggle').addEventListener('click', () => {
      state.theme = state.theme === 'hearth' ? 'studio' : 'hearth';
      saveState();
      applyThemeAndAudio();
    });
    document.getElementById('btnSoundToggle').addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      applyThemeAndAudio();
      if (state.soundEnabled) AUDIO.cardSwap();
    });

    // Pre-set banner clear
    document.getElementById('btnClearPreset').addEventListener('click', () => {
      state.presetStation = '';
      saveState();
      renderAll();
      showToast('Nice! Open invitation accepted.');
    });

    // Space selector
    document.getElementById('spaceSelector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-space]');
      if (!btn) return;
      state.space = btn.dataset.space;
      dealFreshDeck({ keepLocked: false, silent: true });
      AUDIO.cardSwap();
      showToast(`Switched to ${DATA.SPACES[state.space].label}`);
    });

    // Energy selector
    document.getElementById('energySelector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-energy]');
      if (!btn) return;
      state.energy = btn.dataset.energy;
      dealFreshDeck({ keepLocked: false, silent: true });
      AUDIO.cardSwap();
      showToast(
        state.energy === 'low'
          ? '🌿 Low / Floor-First mode active — easy on BP & fatigue.'
          : `Energy set to ${capitalize(state.energy)}`
      );
    });

    // Duration selector
    document.getElementById('durationSelector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-duration]');
      if (!btn) return;
      state.duration = Number(btn.dataset.duration);
      dealFreshDeck({ keepLocked: true, silent: true });
      AUDIO.cardSwap();
    });

    // Focus bucket select
    document.getElementById('focusBucketSelect').addEventListener('change', (e) => {
      state.focusBucket = e.target.value;
      dealFreshDeck({ keepLocked: false });
    });

    // Joint check-in chips (auto-protects active deck immediately!)
    document.getElementById('jointChips').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-joint]');
      if (!chip) return;
      const j = chip.dataset.joint;
      const adding = !state.flaggedJoints.includes(j);
      if (adding) {
        state.flaggedJoints.push(j);
        autoProtectDeckForJoints(j);
      } else {
        state.flaggedJoints = state.flaggedJoints.filter((x) => x !== j);
      }
      saveState();
      AUDIO.cardSwap();
      renderQuestView();
    });

    document.getElementById('btnClearJoints').addEventListener('click', () => {
      state.flaggedJoints = [];
      saveState();
      renderQuestView();
    });

    // Primary Deck actions & collapsible drawers
    const toggleDrawer = (drawerId, btnId, otherDrawerId, otherBtnId, labelOpen, labelClosed) => {
      const drawer = document.getElementById(drawerId);
      const btn = document.getElementById(btnId);
      const otherDrawer = document.getElementById(otherDrawerId);
      const otherBtn = document.getElementById(otherBtnId);
      const willOpen = drawer.classList.contains('hidden');
      drawer.classList.toggle('hidden', !willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
      btn.textContent = willOpen ? labelOpen : labelClosed;
      if (willOpen && otherDrawer && !otherDrawer.classList.contains('hidden')) {
        otherDrawer.classList.add('hidden');
        otherBtn.setAttribute('aria-expanded', 'false');
        otherBtn.textContent = otherBtn.id === 'btnToggleCustomize' ? '⚙ Customize ▾' : '📋 Presets ▾';
      }
    };

    document.getElementById('btnToggleCustomize').addEventListener('click', () => {
      toggleDrawer('customizeDrawer', 'btnToggleCustomize', 'presetsDrawer', 'btnTogglePresets', '⚙ Customize ▴', '⚙ Customize ▾');
    });
    document.getElementById('btnTogglePresets').addEventListener('click', () => {
      toggleDrawer('presetsDrawer', 'btnTogglePresets', 'customizeDrawer', 'btnToggleCustomize', '📋 Presets ▴', '📋 Presets ▾');
    });

    const openJointGuardPanel = () => {
      const drawer = document.getElementById('customizeDrawer');
      const btn = document.getElementById('btnToggleCustomize');
      const otherDrawer = document.getElementById('presetsDrawer');
      const otherBtn = document.getElementById('btnTogglePresets');
      if (drawer.classList.contains('hidden')) {
        drawer.classList.remove('hidden');
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = '⚙ Customize ▴';
      }
      if (otherDrawer && !otherDrawer.classList.contains('hidden')) {
        otherDrawer.classList.add('hidden');
        otherBtn.setAttribute('aria-expanded', 'false');
        otherBtn.textContent = '📋 Presets ▾';
      }
      const jc = document.querySelector('.joint-checkin');
      if (jc) {
        jc.classList.remove('jg-highlight');
        void jc.offsetWidth;
        jc.classList.add('jg-highlight');
        window.scrollTo({
          top: Math.max(0, jc.getBoundingClientRect().top + window.scrollY - 24),
          behavior: 'smooth'
        });
      }
    };

    const btnQuickJg = document.getElementById('btnQuickJointGuard');
    if (btnQuickJg) btnQuickJg.addEventListener('click', openJointGuardPanel);
    document.getElementById('settingsSummaryPills').addEventListener('click', (e) => {
      if (e.target.closest('[data-open-joint-guard]')) openJointGuardPanel();
    });

    const openBasicsModal = () => {
      const m = document.getElementById('basicsModal');
      if (m) m.classList.remove('hidden');
    };
    const closeBasicsModal = () => {
      const m = document.getElementById('basicsModal');
      if (m) m.classList.add('hidden');
    };
    const btnOpenBasics = document.getElementById('btnOpenBasics');
    const btnHeroBasics = document.getElementById('btnHeroBasics');
    const btnBasicsClose = document.getElementById('btnBasicsClose');
    const btnBasicsDone = document.getElementById('btnBasicsDone');
    if (btnOpenBasics) btnOpenBasics.addEventListener('click', openBasicsModal);
    if (btnHeroBasics) btnHeroBasics.addEventListener('click', openBasicsModal);
    if (btnBasicsClose) btnBasicsClose.addEventListener('click', closeBasicsModal);
    if (btnBasicsDone) btnBasicsDone.addEventListener('click', closeBasicsModal);

    document.getElementById('btnRollDeck').addEventListener('click', () => dealFreshDeck({ keepLocked: true }));
    document.getElementById('btnRollDeckDrawer').addEventListener('click', () => {
      dealFreshDeck({ keepLocked: true });
      document.getElementById('customizeDrawer').classList.add('hidden');
      const btn = document.getElementById('btnToggleCustomize');
      btn.textContent = '⚙ Customize ▾';
      btn.setAttribute('aria-expanded', 'false');
    });
    document.getElementById('btnAddCard').addEventListener('click', () => openPicker({ mode: 'add' }));
    document.getElementById('btnQuickComplete').addEventListener('click', () => completeCurrentDeck({ earlyStop: false }));
    document.getElementById('btnStartSession').addEventListener('click', openRunner);

    // 1-Tap Doorway Menus
    document.getElementById('quickMenusStrip').addEventListener('click', (e) => {
      const tile = e.target.closest('[data-menu-id]');
      if (!tile) return;
      loadQuickMenu(tile.dataset.menuId);
      document.getElementById('presetsDrawer').classList.add('hidden');
      const btn = document.getElementById('btnTogglePresets');
      btn.textContent = '📋 Presets ▾';
      btn.setAttribute('aria-expanded', 'false');
    });

    // Active Deck Card Actions
    document.getElementById('activeDeckGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const cardUid = btn.dataset.uid;
      const card = state.deck.find((c) => c.uid === cardUid);
      if (!card) return;

      if (action === 'swap') {
        swapSingleCard(cardUid);
      } else if (action === 'pick') {
        openPicker({ mode: 'swap', cardUid });
      } else if (action === 'lock') {
        card.locked = !card.locked;
        saveState();
        AUDIO.tick(true);
        renderQuestView();
      } else if (action === 'remove') {
        state.deck = state.deck.filter((c) => c.uid !== cardUid);
        state.activeMenuId = null;
        saveState();
        renderQuestView();
      } else if (action === 'dose-plus') {
        card.sets = Math.min(5, (card.sets || 2) + 1);
        saveState();
        renderQuestView();
      } else if (action === 'dose-minus') {
        card.sets = Math.max(1, (card.sets || 2) - 1);
        saveState();
        renderQuestView();
      }
    });

    // Runner Modal Events
    document.getElementById('btnRunnerClose').addEventListener('click', closeRunner);
    document.getElementById('btnPacerPlay').addEventListener('click', togglePacer);
    document.getElementById('btnPacerReset').addEventListener('click', resetPacerVisual);
    document.getElementById('btnPacerSound').addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      applyThemeAndAudio();
      document.getElementById('btnPacerSound').textContent = state.soundEnabled ? '🔔 Chimes On' : '🔕 Muted';
    });
    document.getElementById('btnRunnerNext').addEventListener('click', advanceRunner);
    document.getElementById('btnRunnerPrev').addEventListener('click', retreatRunner);
    document.getElementById('btnBankEarly').addEventListener('click', () => completeCurrentDeck({ earlyStop: true }));
    document.getElementById('btnRunnerSwap').addEventListener('click', () => {
      const card = state.deck[runner.cardIndex];
      if (card) swapSingleCard(card.uid);
    });

    // Picker Modal Events
    document.getElementById('btnPickerClose').addEventListener('click', closePicker);
    document.getElementById('pickerSearch').addEventListener('input', renderPickerList);
    document.getElementById('pickerShowAll').addEventListener('change', renderPickerList);
    document.getElementById('pickerList').addEventListener('click', (e) => {
      const item = e.target.closest('[data-pick-ex]');
      if (!item || item.disabled || !pickerContext) return;
      const ex = getExerciseById(item.dataset.pickEx);
      if (!ex) return;
      if (state.deck.some((c) => c.exerciseId === ex.id)) {
        showToast('That move is already in your deck.');
        return;
      }

      if (pickerContext.mode === 'swap') {
        const idx = state.deck.findIndex((c) => c.uid === pickerContext.cardUid);
        if (idx !== -1) {
          const locked = state.deck[idx].locked;
          state.deck[idx] = createDeckCard(ex);
          state.deck[idx].locked = locked;
          state.swapsMade = (state.swapsMade || 0) + 1;
          unlockBadge('card_alchemist');
        }
      } else {
        state.deck.push(createDeckCard(ex));
      }
      state.activeMenuId = null;
      saveState();
      AUDIO.cardSwap();
      closePicker();
      renderAll();
      showToast(`Card ready: ${ex.name}`);
    });

    // Complete Modal Events
    document.getElementById('btnCloseComplete').addEventListener('click', () => {
      const preset = document.getElementById('completePresetSelect').value;
      if (preset) {
        state.presetStation = preset;
        state.xp += 10;
        unlockBadge('preset_pro');
        saveState();
        renderAll();
        showToast('🚪 Station pre-set saved (+10 XP for Future You!)');
      }
      document.getElementById('completeModal').classList.add('hidden');
    });

    // Joint Armor View Events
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
    document.getElementById('btnSavePreset').addEventListener('click', () => {
      state.presetStation = document.getElementById('presetStationSelect').value;
      unlockBadge('preset_pro');
      saveState();
      renderAll();
      showToast('🚪 Open Invitation saved to Quest Deck!');
    });
    document.getElementById('armorRingsGrid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-roll-bucket]');
      if (!card) return;
      const b = card.dataset.rollBucket;
      state.focusBucket = b;
      if (b === 'recovery') state.energy = 'low';
      dealFreshDeck({ keepLocked: false });
      switchTab('quest');
    });

    // Backup / Restore JSON
    document.getElementById('btnExportData').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tensegrity-quest-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup JSON downloaded!');
    });

    document.getElementById('inputImportData').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          const clean = sanitizeState(parsed);
          if (!clean) throw new Error('Invalid backup structure');
          state = clean;
          saveState();
          renderAll();
          showToast('Backup restored!');
        } catch (err) {
          showToast('Could not read backup file.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Move Codex Events
    document.getElementById('codexSearch').addEventListener('input', renderCodexView);
    document.getElementById('codexFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-codex-filter]');
      if (!btn) return;
      activeCodexFilter = btn.dataset.codexFilter;
      renderCodexView();
    });
    document.getElementById('codexGrid').addEventListener('click', (e) => {
      const addBtn = e.target.closest('[data-codex-add]');
      if (addBtn) {
        const ex = getExerciseById(addBtn.dataset.codexAdd);
        if (ex) {
          if (state.deck.some((c) => c.exerciseId === ex.id)) {
            showToast(`"${ex.name}" is already in your Quest Deck`);
            return;
          }
          state.deck.push(createDeckCard(ex));
          state.activeMenuId = null;
          saveState();
          AUDIO.cardSwap();
          renderAll();
          showToast(`＋ Added "${ex.name}" to Quest Deck`);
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
        renderCodexView();
        return;
      }
      const snzBtn = e.target.closest('[data-codex-snooze]');
      if (snzBtn) {
        const id = snzBtn.dataset.codexSnooze;
        state.snoozed = state.snoozed.includes(id)
          ? state.snoozed.filter((x) => x !== id)
          : [...state.snoozed, id];
        saveState();
        renderCodexView();
      }
    });

    // Custom Move Modal
    document.getElementById('btnOpenCustomMove').addEventListener('click', () => {
      document.getElementById('customMoveModal').classList.remove('hidden');
    });
    document.getElementById('btnCustomClose').addEventListener('click', () => {
      document.getElementById('customMoveModal').classList.add('hidden');
    });
    document.getElementById('customMoveForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('cmName').value.trim();
      if (!name) return;
      const pacer = document.getElementById('cmPacer').value;
      const energyChoice = document.getElementById('cmEnergy').value;
      const doseRaw = (document.getElementById('cmDose').value || '').trim();
      const spaces = [];
      if (document.getElementById('cmUpstairs').checked) spaces.push('upstairs');
      if (document.getElementById('cmDownstairs').checked) spaces.push('downstairs');
      if (document.getElementById('cmTravel').checked) spaces.push('travel');
      const finalSpaces = spaces.length ? spaces : ['upstairs', 'downstairs', 'travel'];

      // Parse user's Dose Label (e.g. "2 × 8 slow reps", "3 x 20s per side", "1 × 6 breaths")
      const doseMatch = doseRaw.match(/(\d+)\s*[x×]\s*(\d+)\s*(s|sec)?/i);
      const parsedSets = doseMatch ? Math.max(1, Math.min(5, Number(doseMatch[1]))) : 2;
      const parsedVal = doseMatch ? Math.max(1, Math.min(180, Number(doseMatch[2]))) : null;
      const parsedPerSide = /per\s*side|each\s*(side|way|leg|arm)/i.test(doseRaw);

      const energyList =
        energyChoice === 'low'
          ? ['low', 'steady', 'playful']
          : energyChoice === 'steady'
            ? ['steady', 'playful']
            : ['playful'];

      const posture =
        energyChoice === 'low'
          ? finalSpaces.includes('upstairs') && !finalSpaces.includes('downstairs')
            ? 'seated'
            : 'floor'
          : 'standing';

      const newEx = {
        id: 'custom_' + Date.now().toString(36),
        name,
        bucket: document.getElementById('cmBucket').value,
        chainType: 'ckc',
        spaces: finalSpaces,
        equipment: ['none'],
        energy: energyList,
        posture,
        jointLoad: [],
        dose: doseRaw || undefined,
        sets: parsedSets,
        reps: pacer === 'hold' || pacer === 'flow' ? null : (parsedVal || (pacer === 'breath' ? 6 : 8)),
        holdSec: pacer === 'hold' || pacer === 'flow' ? (parsedVal || (pacer === 'flow' ? 60 : 25)) : null,
        perSide: parsedPerSide,
        pacerMode: pacer,
        tempo:
          pacer === 'breath'
            ? { inhale: 4, hold: 1, exhale: 7, labels: ['360° Inhale', 'Pause', 'Vagal Exhale'] }
            : { up: 2, hold: 1, down: 3, labels: ['Move Smooth', 'Control', '3s Lower'] },
        cues: document.getElementById('cmCues').value.trim() || 'Soft joints, slow controlled tempo, stop before shaking.',
        breathCue: document.getElementById('cmBreath').value.trim() || '360° rib breath — exhale from pelvic floor upward.',
        tensegrityTip: 'Custom studio card.',
        source: 'Custom Move'
      };
      state.customExercises.push(newEx);
      state.deck.push(createDeckCard(newEx));
      state.activeMenuId = null;
      saveState();
      e.target.reset();
      document.getElementById('customMoveModal').classList.add('hidden');
      renderAll();
      showToast(`✨ Saved "${name}" & added to your Quest Deck!`);
    });

    // Backdrop clicks & Escape key
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target !== bd) return;
        if (bd.id === 'runnerModal') closeRunner();
        else if (bd.id === 'pickerModal') closePicker();
        else bd.classList.add('hidden');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (runner.open) closeRunner();
        closePicker();
        document.getElementById('completeModal').classList.add('hidden');
        document.getElementById('customMoveModal').classList.add('hidden');
        const bm = document.getElementById('basicsModal');
        if (bm) bm.classList.add('hidden');
      }
    });

    function stopAllMediaAndTimers() {
      stopPacer(false);
      if (AUDIO && typeof AUDIO.stopAll === 'function') {
        AUDIO.stopAll();
      }
    }
    window.addEventListener('pagehide', stopAllMediaAndTimers);
    window.addEventListener('beforeunload', stopAllMediaAndTimers);
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'fddStopAudio') {
        stopAllMediaAndTimers();
      }
    });
  }

  /* ------------------------------------------------------------------------
     BOOT
     ------------------------------------------------------------------------ */
  function init() {
    bindEvents();
    if (!state.deck || !state.deck.length) {
      dealFreshDeck({ keepLocked: false, silent: true });
    } else {
      renderAll();
    }
  }

  init();
})();
