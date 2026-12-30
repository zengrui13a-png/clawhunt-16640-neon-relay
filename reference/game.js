/*
 * Neon Relay reference — complete playable flow.
 *
 * Rendering and HUD read sim snapshots only; all rules live in sim.js
 * (frozen API v1, see SIM-API.md). No build step, no external requests:
 * the only assets are ../vendor/playcanvas.min.js (PlayCanvas v2.25.0,
 * MIT) and sim.js, both local. If the vendor engine file is missing the
 * sim still ticks headlessly, the HUD keeps updating, touch/keyboard
 * input still works, and #engine-error explains what is missing.
 *
 * Test hooks (do not change gameplay rules):
 *   window.__GAME_STATE__() -> frozen {implemented, engineVersion, ...snapshot}
 *   window.__NEON_RELAY_TEST__ = {state, sim, stepOnce, setHeld}
 *     state()               same as __GAME_STATE__()
 *     sim                   the NeonRelaySim module
 *     stepOnce(inputs?)     advance exactly one 60 Hz tick and refresh
 *                           HUD/scene. inputs is an array indexed by player
 *                           id of {pressed:boolean} (bare booleans also
 *                           accepted); missing seats count as not pressed.
 *                           With no argument, current held keys/zones and
 *                           bot inputs are used. The first stepOnce call
 *                           suspends wall-clock auto-stepping so a test can
 *                           drive ticks deterministically (rendering and
 *                           HUD still refresh); restart (R / button) or
 *                           resuming from pause re-enables auto-stepping.
 *                           While paused or settled, stepOnce is a no-op,
 *                           matching sim.step semantics.
 *     setHeld(id, pressed)  set a seat's held input, as if its key/zone
 *                           were held. Bot seats still follow botInput in
 *                           auto-stepping; stepOnce(inputs) overrides all.
 */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  function intParam(name) {
    var v = params.get(name);
    return v !== null && /^-?\d+$/.test(v) ? parseInt(v, 10) : undefined;
  }
  var botsOff = params.get('bots') === '0'; // ?bots=0 pure human input
  var state = NeonRelaySim.createGame({
    seed: intParam('seed'),
    durationSec: intParam('duration'),
    players: intParam('players'),
    humans: botsOff ? undefined : intParam('humans'),
    botsFill: !botsOff
  });
  NeonRelaySim.start(state);

  var PLAYER_COLORS = [
    [1, 0.35, 0.45], [0.3, 0.85, 1], [0.55, 1, 0.45], [1, 0.8, 0.3]
  ];
  var PLAYER_CSS = ['#ff596f', '#4dd8ff', '#8cff73', '#ffcc4d'];
  var KEYS = ['KeyA', 'KeyL', 'KeyV', 'KeyN'];
  var KEY_LABELS = ['A', 'L', 'V', 'N'];

  /* ---------------- input ---------------- */
  var held = [false, false, false, false];
  var zonePointers = [];
  var testDrive = false; // latched by stepOnce; cleared on restart/resume

  function clearHeld() {
    held = [false, false, false, false];
    zonePointers.forEach(function (set) { if (set) set.clear(); });
  }

  addEventListener('keydown', function (e) {
    if (e.repeat) return; // holding a key never retriggers
    var i = KEYS.indexOf(e.code);
    if (i >= 0) { held[i] = true; return; }
    if (e.code === 'KeyR' && state.phase === 'settlement') restartGame();
    else if (e.code === 'KeyP') togglePause();
  });
  addEventListener('keyup', function (e) {
    var i = KEYS.indexOf(e.code);
    if (i >= 0) held[i] = false;
  });
  addEventListener('blur', clearHeld);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearHeld();
  });

  var zoneEls = [];
  document.querySelectorAll('.zone').forEach(function (zone) {
    var id = Number(zone.dataset.player);
    zoneEls[id] = zone;
    if (id >= state.players.length) { zone.style.display = 'none'; return; }
    if (state.players[id].bot) {
      zone.classList.add('bot-zone');
      var hint = zone.querySelector('.zone-hint');
      if (hint) hint.textContent = 'bot';
    }
    var pointers = new Set();
    zonePointers[id] = pointers;
    zone.addEventListener('pointerdown', function (e) {
      pointers.add(e.pointerId);
      held[id] = true;
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    });
    function release(e) {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) held[id] = false;
    }
    zone.addEventListener('pointerup', release);
    zone.addEventListener('pointercancel', release);
    zone.addEventListener('lostpointercapture', release);
  });
  var zonesEl = document.getElementById('zones');
  zonesEl.style.gridTemplateColumns = 'repeat(' + state.players.length + ',1fr)';

  document.getElementById('restart').addEventListener('click', restartGame);

  // 1-click player mode switcher (preserves seed/duration query params).
  var allHumans = state.players.every(function (p) { return !p.bot; });
  var activeMode = allHumans
    ? (state.players.length + 'p')
    : (state.config.humans === 1 && state.players.length === 4 ? '1p-bots' : null);
  document.querySelectorAll('#mode-switch .mode-btn').forEach(function (btn) {
    var m = btn.dataset.mode;
    if (m === activeMode) btn.classList.add('active');
    btn.addEventListener('click', function () {
      var next = new URLSearchParams();
      if (params.has('seed')) next.set('seed', params.get('seed'));
      if (params.has('duration')) next.set('duration', params.get('duration'));
      if (m === '1p-bots') {
        next.set('players', '4');
        next.set('humans', '1');
      } else {
        next.set('players', m[0]);
        next.set('bots', '0');
      }
      location.search = next.toString();
    });
  });

  function restartGame() {
    NeonRelaySim.restart(state);
    clearHeld();
    testDrive = false;
    accumulator = 0;
    resetFeedbackTrackers();
    refresh();
  }
  function togglePause() {
    if (state.phase === 'playing') {
      NeonRelaySim.pause(state);
      accumulator = 0; // clear catch-up so resume never jumps
    } else if (state.phase === 'paused') {
      NeonRelaySim.resume(state);
      testDrive = false;
      accumulator = 0;
    }
    refresh();
  }

  /* ---------------- HUD ---------------- */
  function el(id) { return document.getElementById(id); }
  var timerEl = el('timer'), phaseEl = el('phase'), holderEl = el('holder'),
      ringInfoEl = el('ring-info'), scoresEl = el('scores'),
      chargeLabelEl = el('charge-label'), chargeFillEl = el('charge-fill'),
      judgementEl = el('judgement'), bannerEl = el('event-banner'),
      pausedEl = el('paused'), settlementEl = el('settlement'),
      winnerEl = el('winner'), rankingEl = el('ranking');

  var cardRefs = state.players.map(function (p) {
    var card = document.createElement('div');
    card.className = 'player-card';
    card.dataset.player = String(p.id);
    var name = document.createElement('div');
    name.className = 'pname';
    name.textContent = 'Player ' + (p.id + 1) + ' · ' + KEY_LABELS[p.id];
    if (p.bot) {
      var bot = document.createElement('span');
      bot.className = 'bot-tag';
      bot.textContent = ' (bot)';
      name.appendChild(bot);
    }
    var score = document.createElement('div');
    score.className = 'pscore';
    var scoreNum = document.createElement('b');
    scoreNum.textContent = '0';
    score.appendChild(scoreNum);
    var meta = document.createElement('div');
    meta.className = 'pmeta';
    var combo = document.createElement('span');
    combo.className = 'combo';
    var status = document.createElement('span');
    status.className = 'status';
    var badge = document.createElement('span');
    badge.className = 'holder-badge';
    badge.textContent = '● BALL';
    meta.appendChild(combo);
    meta.appendChild(status);
    meta.appendChild(badge);
    card.appendChild(name);
    card.appendChild(score);
    card.appendChild(meta);
    scoresEl.appendChild(card);
    return { card: card, score: scoreNum, combo: combo, status: status };
  });

  var JUDGEMENT_TEXT = {
    catch: function (n) { return '✅ Player ' + n + ' catches it!'; },
    perfect: function (n) { return '✨ PERFECT catch — Player ' + n + '!'; },
    intercept: function (n) { return '🛡 Intercept! Player ' + n + ' steals it!'; },
    rescue: function (n) { return '🆘 Rescue! Player ' + n + ' saves the overload throw!'; },
    miss: function (n) { return '💨 Player ' + n + ' missed…'; }
  };
  var lastJudgementKey = null;
  var lastEventKey = null;
  var bannerUntilTick = -1;
  var lastTick = -1;
  var rankingSignature = null;

  function resetFeedbackTrackers() {
    lastJudgementKey = null;
    lastEventKey = null;
    bannerUntilTick = -1;
    lastTick = -1;
    rankingSignature = null;
    judgementEl.className = '';
    judgementEl.textContent = '';
    delete judgementEl.dataset.kind;
    delete judgementEl.dataset.player;
    bannerEl.className = '';
    bannerEl.textContent = '';
    delete bannerEl.dataset.eventType;
  }

  function eventText(ev, snap) {
    switch (ev.type) {
      case 'pulse':
        return '⚡ Pulse fired — watch the glowing sector!';
      case 'pulse-hit':
        return '⚡ Pulse hit Player ' + (ev.player + 1) + ' — combo cleared!';
      case 'speed':
        return '🌀 Ring speed changed to ' +
          Math.round(ev.discSpeed * snap.tickRate / 1000) + '°/s';
      case 'shrink':
        return '⭕ Ring shrinks to radius ' + ev.ringRadius + '!';
      case 'eliminate':
        return '⭕ Ring shrinks to radius ' + ev.ringRadius +
          ' — Player ' + (ev.player + 1) + ' eliminated (lowest score)!';
      case 'drop':
        return '⬇ Ball dropped — Player ' + (ev.holder + 1) + ' takes over';
      case 'throw':
        return ev.overload
          ? '🔥 Overload throw (power ' + ev.power + ') — anyone can rescue it!'
          : null;
      default:
        return null;
    }
  }

  function updateHud(snap) {
    if (snap.tick < lastTick) resetFeedbackTrackers(); // restarted
    lastTick = snap.tick;

    var secs = Math.ceil(snap.timeLeftSec);
    timerEl.textContent = String(secs);
    timerEl.classList.toggle('urgent', snap.phase === 'playing' && secs <= 10);
    phaseEl.textContent = snap.phase;
    ringInfoEl.textContent = 'Ring r=' + snap.ringRadius +
      ' · ' + Math.round(snap.discSpeed * snap.tickRate / 1000) + '°/s';

    if (snap.ball.holder !== null) {
      holderEl.textContent = '● Player ' + (snap.ball.holder + 1) + ' has the ball';
      holderEl.style.color = PLAYER_CSS[snap.ball.holder];
    } else if (snap.ball.flying) {
      holderEl.textContent = snap.ball.overload
        ? '🔥 Overload ball — rescue it!'
        : 'Ball in flight → Player ' + (snap.ball.target + 1);
      holderEl.style.color = snap.ball.overload ? '#ff596f' : '#e8ecff';
    } else {
      holderEl.textContent = '';
    }

    var charging = null;
    snap.players.forEach(function (p) {
      var ref = cardRefs[p.id];
      if (!ref) return;
      ref.score.textContent = String(p.score);
      ref.combo.textContent = 'Combo ×' + p.combo;
      ref.combo.classList.toggle('hot', p.combo >= 3);
      ref.status.textContent = p.alive ? 'Alive' : 'Eliminated';
      ref.card.classList.toggle('has-ball', snap.ball.holder === p.id);
      ref.card.classList.toggle('charging', p.alive && p.charging);
      ref.card.classList.toggle('eliminated', !p.alive);
      ref.card.dataset.score = String(p.score);
      ref.card.dataset.combo = String(p.combo);
      ref.card.dataset.alive = String(p.alive);
      ref.card.dataset.holder = String(snap.ball.holder === p.id);
      if (p.alive && p.charging) charging = p;
      var zone = zoneEls[p.id];
      if (zone) zone.classList.toggle('held', !!held[p.id]);
    });

    var chargePower = 0;
    if (charging) {
      chargePower = charging.chargePower;
      chargeLabelEl.textContent = 'P' + (charging.id + 1) + ' charging… ' + chargePower +
        (chargePower >= 90 ? ' OVERLOAD!' : '');
    } else if (snap.ball.flying) {
      chargePower = snap.ball.power;
      chargeLabelEl.textContent = 'Ball power ' + chargePower +
        (snap.ball.overload ? ' (overload)' : '');
    } else {
      chargeLabelEl.textContent = 'Hold to charge';
    }
    chargeFillEl.style.width = chargePower + '%';
    chargeFillEl.classList.toggle('overload', chargePower >= 90);

    // Judgement feedback: show the newest judgement for ~2.5 s of sim time.
    var j = snap.lastJudgement;
    if (j) {
      var jKey = j.tick + ':' + j.player + ':' + j.kind;
      if (jKey !== lastJudgementKey) {
        lastJudgementKey = jKey;
        var text = JUDGEMENT_TEXT[j.kind]
          ? JUDGEMENT_TEXT[j.kind](j.player + 1) : '';
        if (j.tiedPlayers && j.tiedPlayers.length > 1) {
          text += ' (tied: ' + j.tiedPlayers.map(function (id) {
            return 'P' + (id + 1);
          }).join(' & ') + ')';
        }
        judgementEl.textContent = text;
        judgementEl.dataset.kind = j.kind;
        judgementEl.dataset.player = String(j.player + 1);
      }
      judgementEl.classList.toggle('show', snap.tick - j.tick <= 150);
    } else {
      judgementEl.classList.remove('show');
    }

    // Event banner: newest banner-worthy event, shown ~3 s of sim time.
    for (var i = snap.events.length - 1; i >= 0; i--) {
      var ev = snap.events[i];
      var evKey = ev.tick + ':' + ev.type + ':' +
        (ev.player !== undefined ? ev.player : '');
      if (evKey === lastEventKey) break;
      var text2 = eventText(ev, snap);
      if (text2 && ev.type === 'pulse') {
        // pulse-hit is pushed just before pulse on the same tick;
        // the hit message is the more useful banner.
        for (var k = i - 1; k >= 0 && snap.events[k].tick === ev.tick; k--) {
          if (snap.events[k].type === 'pulse-hit') {
            ev = snap.events[k];
            evKey = ev.tick + ':' + ev.type + ':' + ev.player;
            text2 = eventText(ev, snap);
            break;
          }
        }
      }
      if (text2) {
        lastEventKey = evKey;
        bannerEl.textContent = text2;
        bannerEl.dataset.eventType = ev.type;
        bannerUntilTick = ev.tick + 180;
        break;
      }
      // Non-banner event: keep scanning older ones only if never seen;
      // stop at the first event we have already accounted for.
      if (ev.tick < snap.tick - 180) break;
    }
    bannerEl.classList.toggle('show', snap.tick <= bannerUntilTick);

    pausedEl.style.display = snap.phase === 'paused' ? 'flex' : 'none';

    if (snap.phase === 'settlement') {
      settlementEl.style.display = 'flex';
      winnerEl.textContent = snap.winner === null
        ? 'Tie game!' : 'Player ' + (snap.winner + 1) + ' wins!';
      var ranked = snap.players.slice().sort(function (a, b) {
        return (b.score - a.score) || (a.id - b.id);
      });
      var sig = ranked.map(function (p) {
        return p.id + ':' + p.score + ':' + p.bestCombo + ':' + p.alive;
      }).join('|');
      if (sig !== rankingSignature) {
        rankingSignature = sig;
        rankingEl.textContent = '';
        ranked.forEach(function (p, rank) {
          var li = document.createElement('li');
          li.dataset.player = String(p.id + 1);
          li.dataset.score = String(p.score);
          var left = document.createElement('span');
          left.textContent = (rank + 1) + '. Player ' + (p.id + 1) +
            (p.bot ? ' (bot)' : '') + (p.alive ? '' : ' — eliminated');
          var right = document.createElement('span');
          right.textContent = p.score + ' pts ';
          var meta = document.createElement('span');
          meta.className = 'rmeta';
          meta.textContent = '(best combo ×' + p.bestCombo + ', catches ' +
            p.catches + ', intercepts ' + p.intercepts +
            ', rescues ' + p.rescues + ')';
          right.appendChild(meta);
          li.appendChild(left);
          li.appendChild(right);
          rankingEl.appendChild(li);
        });
      }
    } else {
      settlementEl.style.display = 'none';
      rankingSignature = null;
    }
  }

  /* ---------------- state / test hooks ---------------- */
  function gameState() {
    var snap = NeonRelaySim.snapshot(state);
    return Object.freeze(Object.assign({}, snap, {
      implemented: true,
      engineVersion: (window.pc && pc.version) || null
    }));
  }
  window.__GAME_STATE__ = gameState;

  function currentInputs() {
    return state.players.map(function (p) {
      return p.bot ? NeonRelaySim.botInput(state, p.id)
                   : { pressed: !!held[p.id] };
    });
  }

  window.__NEON_RELAY_TEST__ = Object.freeze({
    state: gameState,
    sim: NeonRelaySim,
    stepOnce: function (inputs) {
      testDrive = true;
      var normalized;
      if (inputs === undefined || inputs === null) {
        normalized = currentInputs();
      } else {
        normalized = state.players.map(function (p) {
          var v = inputs[p.id];
          return { pressed: !!(v && typeof v === 'object' ? v.pressed : v) };
        });
      }
      NeonRelaySim.step(state, normalized);
      refresh();
      return gameState();
    },
    setHeld: function (id, pressed) {
      if (Number.isInteger(id) && id >= 0 && id < held.length) {
        held[id] = !!pressed;
      }
      return gameState();
    }
  });

  /* ---------------- stepping ---------------- */
  var accumulator = 0;
  var scene = null; // filled in when PlayCanvas is available

  function refresh() {
    var snap = NeonRelaySim.snapshot(state);
    updateHud(snap);
    if (scene) scene.sync(snap);
    return snap;
  }

  // Advance by real elapsed seconds, stepping whole 60 Hz ticks only.
  function advance(dtSec) {
    if (testDrive || state.phase !== 'playing') {
      accumulator = 0;
      return;
    }
    var tickDt = 1 / NeonRelaySim.TICK_RATE;
    accumulator = Math.min(accumulator + dtSec, 0.25); // cap catch-up
    while (accumulator >= tickDt - 1e-9) {
      accumulator -= tickDt;
      NeonRelaySim.step(state, currentInputs());
      if (state.phase !== 'playing') { accumulator = 0; break; }
    }
  }

  /* ---------------- PlayCanvas scene (read-only snapshot) ---------------- */
  function buildScene() {
    var canvas = el('game-canvas');
    var app = new pc.Application(canvas);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    app.scene.ambientLight = new pc.Color(0.35, 0.38, 0.55);

    var camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.03, 0.04, 0.1) });
    camera.setPosition(0, 25, 21);
    camera.lookAt(0, 0, 0.5);
    app.root.addChild(camera);

    var light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', intensity: 1.25 });
    light.setEulerAngles(45, 30, 0);
    app.root.addChild(light);

    function material(r, g, b, opts) {
      opts = opts || {};
      var m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(r, g, b);
      m.emissive = new pc.Color(r, g, b);
      m.emissiveIntensity = opts.emissive !== undefined ? opts.emissive : 0.25;
      if (opts.opacity !== undefined && opts.opacity < 1) {
        m.opacity = opts.opacity;
        m.blendType = pc.BLEND_NORMAL;
        m.depthWrite = false;
      }
      m.update();
      return m;
    }
    function addEntity(parent, name, type, mat, x, y, z, sx, sy, sz) {
      var e = new pc.Entity(name);
      e.addComponent('render', { type: type });
      e.render.material = mat;
      e.setPosition(x, y, z);
      e.setLocalScale(sx, sy, sz);
      parent.addChild(e);
      return e;
    }

    // Ground far below the arena for depth.
    addEntity(app.root, 'ground', 'plane', material(0.04, 0.05, 0.12, { emissive: 0.05 }),
      0, -1.2, 0, 90, 1, 90);

    // Rotating multi-layer disc: outer deck, raised inner deck, hub.
    var discGroup = new pc.Entity('disc-group');
    app.root.addChild(discGroup);
    addEntity(discGroup, 'disc-outer', 'cylinder',
      material(0.1, 0.14, 0.35, { emissive: 0.12 }), 0, -0.3, 0, 23, 0.6, 23);
    addEntity(discGroup, 'disc-inner', 'cylinder',
      material(0.16, 0.2, 0.48, { emissive: 0.18 }), 0, 0.12, 0, 10.4, 0.55, 10.4);
    addEntity(discGroup, 'disc-hub', 'cylinder',
      material(0.25, 0.3, 0.65, { emissive: 0.3 }), 0, 0.55, 0, 4.4, 0.7, 4.4);
    addEntity(discGroup, 'disc-core', 'sphere',
      material(0.5, 0.85, 1, { emissive: 0.9 }), 0, 1.25, 0, 1.1, 1.1, 1.1);
    // Radial spokes + rim markers so disc rotation is visible.
    var spokeMat = material(0.35, 0.5, 1, { emissive: 0.55 });
    for (var s = 0; s < 8; s++) {
      var spoke = addEntity(discGroup, 'spoke' + s, 'box', spokeMat,
        0, 0.04, 0, 21.6, 0.07, 0.22);
      spoke.setEulerAngles(0, s * 22.5, 0);
    }
    PLAYER_COLORS.forEach(function (c, i) {
      var a = i * Math.PI / 2;
      addEntity(discGroup, 'rim-marker' + i, 'box',
        material(c[0], c[1], c[2], { emissive: 0.7 }),
        Math.cos(a) * 11, 0.12, Math.sin(a) * 11, 1.5, 0.24, 0.5)
        .setEulerAngles(0, -i * 90, 0);
    });

    // Ring track: alternating segments at radius 10 in a group whose
    // x/z scale follows ringRadius, so shrinking is directly visible.
    var trackGroup = new pc.Entity('ring-track');
    discGroup.addChild(trackGroup);
    var trackMats = [material(0.2, 0.75, 1, { emissive: 0.65 }),
                     material(0.12, 0.3, 0.7, { emissive: 0.4 })];
    for (var t = 0; t < 48; t++) {
      var ta = t / 48 * Math.PI * 2;
      var seg = addEntity(trackGroup, 'track' + t, 'box', trackMats[t % 2],
        Math.cos(ta) * 10, 0.07, Math.sin(ta) * 10, 0.55, 0.14, 1.24);
      seg.setEulerAngles(0, -ta * 180 / Math.PI, 0);
    }
    // Translucent shrink boundary wall at the current ring radius.
    var boundary = addEntity(app.root, 'shrink-boundary', 'cylinder',
      material(1, 0.45, 0.55, { emissive: 0.5, opacity: 0.13 }),
      0, 1.1, 0, 21.8, 2.2, 21.8);

    // Pulse sector: fan of translucent slices spanning +/-30 degrees
    // (the sim's pulse-hit window). Telegraph = next sector (dim),
    // flash = sector that just fired (bright, while pulse.active).
    function buildSector(name, mat) {
      var group = new pc.Entity(name);
      for (var o = -30; o <= 30; o += 6) {
        var rad = o * Math.PI / 180;
        var slice = addEntity(group, name + '-slice', 'box', mat,
          Math.cos(rad) * 5, 0, Math.sin(rad) * 5, 10, 0.09, 1.15);
        slice.setEulerAngles(0, -o, 0);
      }
      group.setPosition(0, 0.16, 0);
      app.root.addChild(group);
      return group;
    }
    var telegraphMat = material(1, 0.55, 0.2, { emissive: 0.8, opacity: 0.16 });
    var flashMat = material(1, 0.3, 0.25, { emissive: 1.2, opacity: 0.5 });
    var telegraph = buildSector('pulse-telegraph', telegraphMat);
    var flash = buildSector('pulse-flash', flashMat);
    flash.enabled = false;

    // Players: coloured sphere + base disc + holder halo.
    var playerMats = PLAYER_COLORS.map(function (c) {
      return material(c[0], c[1], c[2], { emissive: 0.45 });
    });
    var deadMat = material(0.32, 0.32, 0.38, { emissive: 0.05 });
    var haloMat = material(1, 0.91, 0.37, { emissive: 1, opacity: 0.55 });
    var playerEntities = state.players.map(function (p, i) {
      var root = new pc.Entity('player' + i);
      app.root.addChild(root);
      var body = addEntity(root, 'body', 'sphere', playerMats[i], 0, 0, 0, 1.4, 1.4, 1.4);
      addEntity(root, 'base', 'cylinder',
        material(PLAYER_COLORS[i][0], PLAYER_COLORS[i][1], PLAYER_COLORS[i][2],
          { emissive: 0.6, opacity: 0.65 }),
        0, -0.82, 0, 1.9, 0.12, 1.9);
      var halo = addEntity(root, 'halo', 'cylinder', haloMat, 0, -0.7, 0, 2.7, 0.1, 2.7);
      halo.enabled = false;
      return { root: root, body: body, halo: halo };
    });
    // Target marker under the receiver while the ball flies.
    var targetMarker = addEntity(app.root, 'target-marker', 'cylinder',
      material(1, 1, 1, { emissive: 1, opacity: 0.6 }), 0, 0.18, 0, 2.4, 0.1, 2.4);
    targetMarker.enabled = false;

    // Ball + short render-only trail.
    var ballMat = material(1, 1, 1, { emissive: 0.85 });
    var ballOverloadMat = material(1, 0.25, 0.3, { emissive: 1.1 });
    var ballEntity = addEntity(app.root, 'ball', 'sphere', ballMat, 0, 1.4, 0, 0.8, 0.8, 0.8);
    var trailMat = material(0.7, 0.9, 1, { emissive: 0.9, opacity: 0.4 });
    var trail = [];
    for (var tr = 0; tr < 8; tr++) {
      var dot = addEntity(app.root, 'trail' + tr, 'sphere', trailMat,
        0, -10, 0, 0.5 - tr * 0.045, 0.5 - tr * 0.045, 0.5 - tr * 0.045);
      dot.enabled = false;
      trail.push(dot);
    }
    var trailHistory = [];

    // Visualised judgement ray from the attempter toward (and past) the
    // ball, coloured by judgement kind, for ~0.5 s after the attempt.
    var rayMats = {
      catch: material(0.55, 1, 0.45, { emissive: 1 }),
      perfect: material(1, 0.91, 0.37, { emissive: 1.2 }),
      intercept: material(0.3, 0.85, 1, { emissive: 1 }),
      rescue: material(1, 0.62, 0.89, { emissive: 1 }),
      miss: material(1, 0.4, 0.45, { emissive: 0.7 })
    };
    var ray = addEntity(app.root, 'judgement-ray', 'box', rayMats.catch,
      0, -10, 0, 0.07, 0.07, 1);
    ray.enabled = false;
    var rayOrigin = addEntity(app.root, 'ray-origin', 'sphere', rayMats.perfect,
      0, -10, 0, 0.45, 0.45, 0.45);
    rayOrigin.enabled = false;

    function sync(snap) {
      discGroup.setEulerAngles(0, -snap.discAngle / 1000, 0);
      var ringScale = snap.ringRadius / 10;
      trackGroup.setLocalScale(ringScale, 1, ringScale);
      var boundaryD = (snap.ringRadius + 0.9) * 2;
      boundary.setLocalScale(boundaryD, 2.2, boundaryD);
      boundary.enabled = snap.shrinkStage > 0;

      telegraph.setEulerAngles(0, -snap.pulse.angle / 1000, 0);
      telegraph.setLocalScale(ringScale, 1, ringScale);
      var fired = null;
      for (var i = snap.events.length - 1; i >= 0; i--) {
        if (snap.events[i].type === 'pulse') { fired = snap.events[i]; break; }
      }
      if (snap.pulse.active && fired) {
        flash.enabled = true;
        flash.setEulerAngles(0, -fired.angle / 1000, 0);
        flash.setLocalScale(ringScale, 1, ringScale);
      } else {
        flash.enabled = false;
      }

      snap.players.forEach(function (p, idx) {
        var pe = playerEntities[idx];
        pe.root.setPosition(p.x, p.y, p.z);
        pe.body.render.material = p.alive ? playerMats[idx] : deadMat;
        var scale = p.alive
          ? 1.4 + (p.charging ? p.chargePower / 100 * 0.55 : 0)
          : 1.1;
        pe.body.setLocalScale(scale, p.alive ? scale : 0.55, scale);
        pe.halo.enabled = p.alive && snap.ball.holder === p.id;
        if (pe.halo.enabled) {
          var pulseScale = 2.7 + Math.sin(snap.tick / 6) * 0.3;
          pe.halo.setLocalScale(pulseScale, 0.1, pulseScale);
        }
      });

      if (snap.ball.flying && snap.ball.target !== null &&
          snap.players[snap.ball.target]) {
        var tp = snap.players[snap.ball.target];
        targetMarker.enabled = true;
        targetMarker.setPosition(tp.x, 0.18, tp.z);
      } else {
        targetMarker.enabled = false;
      }

      ballEntity.setPosition(snap.ball.x, snap.ball.y, snap.ball.z);
      ballEntity.render.material =
        snap.ball.flying && snap.ball.overload ? ballOverloadMat : ballMat;
      if (snap.ball.flying) {
        trailHistory.unshift({ x: snap.ball.x, y: snap.ball.y, z: snap.ball.z });
        if (trailHistory.length > trail.length * 2) {
          trailHistory.length = trail.length * 2;
        }
      } else {
        trailHistory = [];
      }
      trail.forEach(function (dot, idx) {
        var h = trailHistory[idx * 2 + 1];
        dot.enabled = !!h;
        if (h) dot.setPosition(h.x, h.y, h.z);
      });

      var j = snap.lastJudgement;
      if (j && snap.tick - j.tick < 30 && j.rayOrigin && j.rayEnd) {
        // Same origin/end the sim judgement used (shared data, no re-aim).
        var from = j.rayOrigin, end = j.rayEnd;
        var dx = end.x - from.x, dy = end.y - from.y, dz = end.z - from.z;
        var len = Math.hypot(dx, dy, dz) || 0.1;
        ray.enabled = true;
        ray.render.material = rayMats[j.kind] || rayMats.miss;
        ray.setPosition(from.x + dx / 2, from.y + dy / 2, from.z + dz / 2);
        ray.lookAt(end.x, end.y, end.z);
        ray.setLocalScale(0.07, 0.07, Math.max(0.1, len));
        rayOrigin.enabled = true;
        rayOrigin.render.material = rayMats[j.kind] || rayMats.miss;
        rayOrigin.setPosition(from.x, from.y, from.z);
      } else {
        ray.enabled = false;
        rayOrigin.enabled = false;
      }
    }

    app.on('update', function (dt) {
      advance(dt);
      refresh();
    });
    app.start();
    return { sync: sync };
  }

  /* ---------------- boot: engine or headless fallback ---------------- */
  function showEngineError(message) {
    var err = el('engine-error');
    err.style.display = 'flex';
    err.textContent = message;
    document.documentElement.classList.add('engine-missing');
  }

  function startHeadless() {
    // Simulation, HUD and input keep working without the engine so the
    // state hooks stay testable; only 3D rendering is unavailable.
    var last = Date.now();
    setInterval(function () {
      var now = Date.now();
      advance((now - last) / 1000);
      last = now;
      refresh();
    }, 1000 / 60);
  }

  refresh(); // populate HUD before the first tick

  if (!window.pc) {
    showEngineError('PlayCanvas engine missing: copy vendor/playcanvas.min.js ' +
      'v2.25.0 (MIT) from vendor/. Simulation still runs ' +
      'headlessly — HUD, input and state hooks work, 3D rendering is off.');
    startHeadless();
  } else {
    try {
      scene = buildScene();
      refresh();
    } catch (err) {
      scene = null;
      showEngineError('PlayCanvas failed to start (' +
        (err && err.message ? err.message : err) +
        '). Simulation still runs headlessly — HUD, input and state ' +
        'hooks work, 3D rendering is off.');
      startHeadless();
    }
  }
})();
