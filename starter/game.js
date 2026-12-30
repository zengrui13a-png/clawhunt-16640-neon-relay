/*
 * Neon Relay starter — scene skeleton. Both starter/sim.js (frozen-API
 * stub with no reference gameplay logic) and the scene/HUD/input wiring
 * below are TODO for the solver; see ../SIM-API.md and ../requirements.md.
 * Preserve the DOM contract in index.html and the __GAME_STATE__ shape.
 */
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  function intParam(name) {
    var v = params.get(name);
    return v !== null && /^-?\d+$/.test(v) ? parseInt(v, 10) : undefined;
  }
  var botsOff = params.get('bots') === '0';
  var state = NeonRelaySim.createGame({
    seed: intParam('seed'),
    durationSec: intParam('duration'),
    players: intParam('players'),
    humans: botsOff ? (intParam('players') || 4) : intParam('humans'),
    botsFill: !botsOff
  });

  window.__GAME_STATE__ = function () {
    var snap = NeonRelaySim.snapshot(state);
    return Object.freeze(Object.assign({}, snap, {
      implemented: false, // TODO: flip when gameplay wiring is complete
      engineVersion: (window.pc && pc.version) || null
    }));
  };

  if (!window.pc) {
    var err = document.getElementById('engine-error');
    err.style.display = 'flex';
    err.textContent = 'PlayCanvas engine missing: copy vendor/playcanvas.min.js ' +
      'v2.25.0 (MIT) from vendor/.';
    return;
  }

  // TODO: create pc.Application, disc/player/ball entities, input wiring
  // (keys A/L/V/N via e.code + 4 touch zones), bot inputs via
  // NeonRelaySim.botInput, HUD updates, settlement/restart.
  var canvas = document.getElementById('game-canvas');
  var app = new pc.Application(canvas, {});
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  var camera = new pc.Entity('camera');
  camera.addComponent('camera', { clearColor: new pc.Color(0.03, 0.04, 0.1) });
  camera.setPosition(0, 22, 22);
  camera.lookAt(0, 0, 0);
  app.root.addChild(camera);
  app.start();
})();
