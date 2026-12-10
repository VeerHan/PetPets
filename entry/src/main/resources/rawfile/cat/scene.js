'use strict';

const stage = document.querySelector('#stage');
const handCanvas = document.querySelector('#hand');
const handContext = handCanvas.getContext('2d');
const loading = document.querySelector('#loading');
const loadError = document.querySelector('#load-error');
const sceneSurface = document.querySelector('#scene');
const habitatSurface = document.querySelector('#habitat');
const encounterButton = document.querySelector('#meet');
const renderer = new CatRenderer(document.querySelector('#cat'));
const tailRenderer = new TailRenderer(document.querySelector('#tail'));
const handRenderer = new HandRenderer();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const coats = new Map();
const loadingCoats = new Map();
const outlines = new Map();
const tails = { ...CAT_TAILS, ...ANIMAL_TAILS };
const strokes = [];
const motion = { breath: 0, ear: 0, earFlick: 0, pawAngle: 0, stretch: 0, root: 0.78, clock: 0, strokes, contact: null };
const reaction = { strokes: 0, lastTouch: -Infinity, headAt: -Infinity, nextStretch: 3, stretchStart: -Infinity, rollAt: Infinity };
const hand = {
  mode: 'away',
  x: 0,
  y: 0,
  opacity: 0,
  altitude: 1,
  grip: 0,
  gripAngle: 0,
  gripRadius: 0,
  gripSlide: 0,
  pressure: 0,
  load: 0,
  lift: 0,
  sweep: 0,
  forward: 0,
  tuck: 0,
  turned: 0,
  onBody: false,
  vx: 0,
  vy: 0
};
const touches = new Map();
const recentAnimals = [];
const camera = { scale: 1, x: 0, y: 0 };
const MIN_ZOOM = .55;
const MAX_ZOOM = 2.2;
let cat, tailPicture, restingTail, baseView, view, pendingCoat, nextAnimal;
let encounterInProgress = false;
let pinch = null, consumedTouch = false, zoomTimer = 0;
let coat = 'forest';
let foreground = true,
  modalOpen = false,
  frameId = 0,
  clock = 0,
  lastTime = 0;
let pawOrigin = null;
let pointer = null,
  keyboard = null,
  point = null,
  previousInput = null;
let retreat = null,
  openAge = 0,
  passedTip = false,
  returning = false;
let gripChange = { start: 0, end: 0, age: 0 };
let lastGrip = null,
  lastPose = null,
  lastStamp = 0;
let paintedHand = null;
let stroke = null;

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
function smooth(low, high, value) {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
}
function follow(value, target, dt, seconds) {
  return value + (target - value) * -Math.expm1(-dt / seconds);
}

function hits(x, y, mask = COAT_MASKS[coat]) {
  const i = Math.floor(x * 128),
    j = Math.floor(y * 64);
  if (i < 0 || i >= 128 || j < 0 || j >= 64) return false;
  const bit = j * 128 + i;
  return !!(mask.charCodeAt(bit >> 3) & (1 << (bit & 7)));
}

function outlineOf(key) {
  if (outlines.has(key)) return outlines.get(key);
  const edges = [],
    mask = COAT_MASKS[key];
  const upper = new Float32Array(128).fill(1),
    lower = new Float32Array(128);
  let top = 1,
    bottom = 0,
    left = 1;
  for (let j = 0; j < 64; ++j) {
    for (let i = 0; i < 128; ++i) {
      const x = (i + 0.5) / 128,
        y = (j + 0.5) / 64;
      if (!hits(x, y, mask)) continue;
      upper[i] = Math.min(upper[i], y);
      lower[i] = Math.max(lower[i], y);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      if (
        !hits(x - 1 / 128, y, mask) ||
        !hits(x + 1 / 128, y, mask) ||
        !hits(x, y - 1 / 64, mask) ||
        !hits(x, y + 1 / 64, mask)
      )
        edges.push({ x, y });
    }
  }
  const outline = { left, top, bottom, edges, upper, lower };
  outlines.set(key, outline);
  return outline;
}

const LONG_BACK = [
  [0.475, 0.617],
  [0.286, 0.632],
  [0.331, 0.689],
  [0.333, 0.721],
  [0.314, 0.736],
  [0.306, 0.742],
  [0.291, 0.746],
  [0.291, 0.742],
  [0.294, 0.741],
  [0.294, 0.736],
  [0.288, 0.731],
  [0.278, 0.732],
  [0.268, 0.729],
  [0.269, 0.722],
  [0.286, 0.711],
  [0.321, 0.687],
  [0.383, 0.627]
];
const SHORT_BACK = [
  [0.477, 0.622],
  [0.288, 0.629],
  [0.334, 0.681],
  [0.355, 0.712],
  [0.348, 0.726],
  [0.321, 0.731],
  [0.303, 0.736],
  [0.299, 0.736],
  [0.301, 0.737],
  [0.303, 0.734],
  [0.296, 0.727],
  [0.283, 0.729],
  [0.271, 0.729],
  [0.271, 0.724],
  [0.288, 0.716],
  [0.324, 0.689],
  [0.383, 0.627]
];

function registerBack(v, key, edge) {
  const measured = /^(forest|ragdoll|siberian)/.test(key) ? LONG_BACK : SHORT_BACK;
  const stretches = new Float32Array(129),
    shifts = new Float32Array(129);
  let hipScale = 1,
    hipOffset = 0;
  for (let i = 0; i <= 128; i++) {
    const x = i / 128,
      u = (v.cx + (x - 0.5) * v.w - v.rig.x) / v.rig.w;
    let scale = 1,
      offset = 0;
    if (!v.belly && u > 0.1 && u < 0.735) {
      const t = (u - 0.1) / 0.042,
        j = Math.min(15, Math.floor(t)),
        f = t - j;
      const upper = measured[j][0] + (measured[j + 1][0] - measured[j][0]) * f;
      const lower = measured[j][1] + (measured[j + 1][1] - measured[j][1]) * f;
      const a = Math.max(0, Math.min(126, i) - 1),
        b = Math.min(127, a + 3);
      let lo = 0,
        hi = 0;
      for (let c = a; c <= b; c++) {
        lo += edge.upper[c];
        hi += edge.lower[c];
      }
      lo /= b - a + 1;
      hi /= b - a + 1;
      if (hi - lo > 0.15) {
        const k = smooth(0.1, 0.212, u);
        const stretch = clamp(((lower - upper) * v.rig.h) / ((hi - lo) * v.h), 0.72, 1.43);
        const targetMid = 0.5 + (v.rig.y + ((lower + upper) * v.rig.h) / 2 - v.cy) / v.h;
        scale += (stretch - 1) * k;
        offset = k * (targetMid - (stretch * (lo + hi)) / 2);
        hipOffset = offset;
        hipScale = scale;
      }
    } else if (!v.belly && u >= 0.735) {
      scale = hipScale;
      offset = hipOffset;
    }
    const body = smooth(v.faceEnd, v.faceEnd + .085, x);
    stretches[i] = 1 + (scale - 1) * body;
    shifts[i] = offset * body;
  }
  function lookup(values, x) {
    const t = clamp(x * 128, 0, 128),
      i = Math.min(127, Math.floor(t));
    return values[i] + (values[i + 1] - values[i]) * (t - i);
  }
  v.restY = (x, y) => lookup(shifts, x) + lookup(stretches, x) * y;
  v.unrestY = (x, y) => (y - lookup(shifts, x)) / lookup(stretches, x);
  return v;
}

function geometry(image, key) {
  const longest = Math.max(1, stage.clientWidth, stage.clientHeight);
  const density = Math.min(devicePixelRatio || 1, 1.7, 2350 / longest);
  const width = Math.max(1, Math.round(stage.clientWidth * density));
  const height = Math.max(1, Math.round(stage.clientHeight * density));
  const animal = ANIMALS[key];
  if (animal) {
    const w = Math.min(width * animal.span, height * animal.height * image.width / image.height);
    const h = w * image.height / image.width;
    const cx = width * 0.51, cy = height * animal.level;
    const fitted = TailRenderer.fitLayout({
      width, height, density, w, h, cx, cy, baseW: Math.min(width * .83, height * 1.85) * .86,
      animal, belly: key.endsWith('-belly'), faceEnd: animal.faceEnd, angle: 0, cos: 1, sin: 0,
      restY: (_x, y) => y,
      unrestY: (_x, y) => y
    }, tails[key]);
    fitted.rig = { x: fitted.cx - fitted.w / 2, y: fitted.cy - fitted.h / 2, w: fitted.w, h: fitted.h };
    return fitted;
  }
  const framedHeight = height / 0.9;
  const roomW = Math.max(width, (framedHeight * 1517) / 935),
    roomH = (roomW * 935) / 1517;
  const subjectW = Math.min(width, roomW);
  const reference = CAT_TAILS[key];
  const baseW = TailRenderer.alignedRigWidth(subjectW, reference),
    baseH = (baseW * 935) / 1517;
  const rig = {
    w: baseW,
    h: baseH,
    x: (width - subjectW) / 2 + 0.006 * subjectW,
    y: (framedHeight - roomH) / 2 - (framedHeight - height) + 0.49 * (roomH - baseH)
  };
  const root = reference.path[0],
    edge = outlineOf(key);
  const belly = key.endsWith('-belly');
  const w = ((0.749 - 0.083) * rig.w) / (root[0] - edge.left);
  const h = belly
    ? (w * image.height) / image.width
    : (0.481 * rig.h) / Math.max(0.4, edge.bottom - edge.top);
  const v = {
    width,
    height,
    density,
    w,
    h,
    baseW,
    rig,
    belly,
    faceEnd: .25,
    angle: 0,
    cos: 1,
    sin: 0,
    cx: rig.x + rig.w * 0.749 + (0.5 - root[0]) * w,
    cy: rig.y + rig.h * 0.453 + (0.5 - root[1]) * h
  };
  return registerBack(TailRenderer.fitLayout(v, reference), key, edge);
}

function toScreen(x, y) {
  return { x: view.cx + (x - 0.5) * view.w, y: view.cy + (y - 0.5) * view.h };
}
function toCat(x, y) {
  return { x: 0.5 + (x - view.cx) / view.w, y: 0.5 + (y - view.cy) / view.h };
}
function onSilhouette(p) {
  return hits(p.x, view.unrestY(p.x, p.y));
}

function furContact(p) {
  return p.x > view.faceEnd && onSilhouette(p) &&
    softTorso(view.torso, p.x, view.unrestY(p.x, p.y)) > .08;
}

function bodyContact(p, holding) {
  if (onSilhouette(p)) return p;
  const tolerance = (holding ? 10 : 6) * view.density;
  let nearest = null,
    distance2 = tolerance * tolerance;
  for (const edge of outlineOf(coat).edges) {
    const y = view.restY(edge.x, edge.y);
    const dx = (edge.x - p.x) * view.w,
      dy = (y - p.y) * view.h;
    const d2 = dx * dx + dy * dy;
    if (d2 < distance2) {
      nearest = { x: edge.x, y };
      distance2 = d2;
    }
  }
  return nearest;
}

function loadCoat(key) {
  if (coats.has(key)) return Promise.resolve(coats.get(key));
  if (loadingCoats.has(key)) return loadingCoats.get(key);
  const load = (url) =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
  const result = Promise.all([load('coats/' + key + '.webp'),
    tails[key] ? load('tails/' + key + '.webp') : null,
    tails[key]?.fixedRoot ? load('tails/' + key + '-rest.webp') : null])
    .then((images) => {
      coats.set(key, images);
      if (coats.size > 7) coats.delete(coats.keys().next().value);
      return images;
    })
    .finally(() => loadingCoats.delete(key));
  loadingCoats.set(key, result);
  return result;
}

function applyCamera(show = true) {
  if (!baseView) return;
  const { scale, x, y } = camera;
  const dx = baseView.width * ((1 - scale) / 2 + x);
  const dy = baseView.height * ((1 - scale) / 2 + y);
  view.w = baseView.w * scale;
  view.h = baseView.h * scale;
  view.cx = baseView.cx * scale + dx;
  view.cy = baseView.cy * scale + dy;
  view.baseW = baseView.baseW * scale;
  view.rig.x = baseView.rig.x * scale + dx;
  view.rig.y = baseView.rig.y * scale + dy;
  view.rig.w = baseView.rig.w * scale;
  view.rig.h = baseView.rig.h * scale;
  const backgroundScale = Math.max(1, scale);
  const edge = (backgroundScale - 1) / 2;
  habitatSurface.style.transform = 'translate(' + clamp(x, -edge, edge) * 100 + '%, ' +
    clamp(y, -edge, edge) * 100 + '%) scale(' + backgroundScale + ')';
  paintedHand = null;
  if (show) {
    const zoomLabel = document.querySelector('#zoom-level');
    zoomLabel.textContent = Math.round(scale * 100) + '%';
    zoomLabel.hidden = false;
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(() => { zoomLabel.hidden = true; }, 1350);
  }
}

function clearGesture() {
  touches.clear();
  pinch = null;
  consumedTouch = false;
  finishTouch();
}

function changeZoom(scale, x, y) {
  const boundary = Math.abs(scale - 1) * .5 + .045;
  camera.scale = scale;
  camera.x = clamp(x, -boundary, boundary);
  camera.y = clamp(y, -boundary, boundary);
  applyCamera();
}

function preloadEncounter() {
  nextAnimal = window.petGame.pickEncounter(recentAnimals);
  loadCoat(nextAnimal).then(([body]) => {
    if (renderer.gl) return;
    const material = renderer.material(body);
    renderer.requestPixels(material.key, material);
  }).catch(() => {});
}

function resetPointer() {
  if (tailRenderer.held) tailRenderer.release();
  tailRenderer.slipped = false;
  pointer = null;
  point = null;
  keyboard = null;
  previousInput = null;
  stroke = null;
  pawOrigin = null;
  passedTip = false;
  returning = false;
}
function restHand() {
  const r = view.rig;
  const anchor = view.animal ? toScreen(view.animal.hand[0], view.animal.hand[1]) : {
    x: r.x + 0.4 * r.w, y: r.y + 0.555 * r.h
  };
  Object.assign(hand, {
    x: anchor.x,
    y: anchor.y,
    pressure: 0.9,
    altitude: 0,
    grip: 0,
    gripSlide: 0,
    tuck: 0,
    sweep: 0,
    forward: 0,
    vx: 0,
    vy: 0,
    onBody: true,
    mode: 'rest',
    opacity: 1,
    load: 0.9,
    lift: 0,
    turned: 0
  });
  retreat = null;
  lastGrip = null;
  lastPose = null;
  paintedHand = null;
  hand.wristVX = hand.wristVY = hand.gripRate = 0;
  hand.gripFromWrist = null;
  gripChange = { start: 0, end: 0, age: 0 };
}
function fitScene(force = false) {
  if (!cat) return false;
  const next = geometry(cat, coat);
  if (!force && view && next.width === view.width && next.height === view.height && next.density === view.density) {
    return false;
  }
  clearGesture();
  next.torso = torsoZone(coat);
  next.pawJoint = PAW_EXTENSIONS[coat];
  baseView = next;
  view = { ...next, rig: { ...next.rig } };
  applyCamera(false);
  if (handCanvas.width !== view.width || handCanvas.height !== view.height) {
    handCanvas.width = view.width;
    handCanvas.height = view.height;
  }
  if (tails[coat]) tailRenderer.reset(tails[coat], view.h / view.w, view);
  else tailRenderer.context.clearRect(0, 0, tailRenderer.canvas.width, tailRenderer.canvas.height);
  strokes.length = 0;
  motion.contact = null;
  restHand();
  return true;
}
async function switchEncounter(key, apply) {
  const [pictures, place] = await Promise.all([loadCoat(key), window.petGame.prepareHabitat(key)]);
  if (pendingCoat !== key) return;
  if (reducedMotion.matches || !cat) {
    apply(pictures, place);
    return;
  }

  const cover = document.createElement('div');
  cover.className = 'encounter-cover';
  cover.setAttribute('aria-hidden', 'true');
  const backdrop = habitatSurface.cloneNode(false);
  backdrop.removeAttribute('id');
  backdrop.className = 'encounter-habitat';
  cover.append(backdrop);
  sceneSurface.after(cover);
  try {
    const hide = cover.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: 130, easing: 'ease-in', fill: 'forwards' });
    await hide.finished;
    if (pendingCoat !== key) return;

    apply(pictures, place);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const reveal = cover.animate([{ opacity: 1 }, { opacity: 0 }],
      { duration: 170, easing: 'ease-out', fill: 'forwards' });
    await reveal.finished;
  } finally {
    cover.remove();
  }
}

function revealScene() {
  if (loading.hidden) return;
  if (reducedMotion.matches) {
    loading.hidden = true;
    return;
  }
  loading.classList.add('is-revealing');
  const fade = loading.animate([{opacity:1}, {opacity:0}], {duration:280, easing:'ease-out', fill:'forwards'});
  fade.finished.then(() => { loading.hidden = true; fade.cancel(); }, () => {});
}

function chooseCoat(key, readyImages, reason = 'load', habitatReady) {
  if (!COAT_MASKS[key] || pendingCoat === key) return;
  pendingCoat = key;
  if (cat && coat === key) return;
  const apply = ([image, looseTail, restTail], place) => {
    if (pendingCoat !== key) return;
    const rolling = reason === 'relax';
    if (rolling && (!foreground || modalOpen || pointer !== null || keyboard || pinch)) {
      pendingCoat = coat;
      reaction.rollAt = reaction.strokes;
      return;
    }
    if (!rolling) Object.assign(camera, { scale: 1, x: 0, y: 0 });
    cat = image;
    tailPicture = looseTail;
    restingTail = restTail;
    coat = key;
    motion.root = tails[key] ? tails[key].path[0][0] + 0.025 : 1.075;
    motion.ear = motion.earFlick = motion.pawAngle = motion.breath = motion.stretch = 0;
    reaction.headAt = -Infinity;
    fitScene(true);
    if (rolling) {
      hand.mode = 'away';
      hand.opacity = 0;
    } else {
      const rollAt = tails[key + '-belly'] && Math.random() < .55 ? 7 + Math.floor(Math.random() * 4) : Infinity;
      Object.assign(reaction, { strokes: 0, lastTouch: -Infinity, nextStretch: 3, stretchStart: -Infinity, rollAt });
      if (Number.isFinite(rollAt)) loadCoat(key + '-belly').catch(() => {});
      if (recentAnimals[0] !== key) recentAnimals.unshift(key);
      if (recentAnimals.length > 2) recentAnimals.pop();
      preloadEncounter();
    }
    window.petGame.didEncounter(key, reason, place);
    if (rolling && !reducedMotion.matches) {
      for (const layer of [renderer.canvas, tailRenderer.canvas]) {
        layer.animate([{ opacity: .35, transform: 'translateY(1%) scaleY(.94)' },
          { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
      }
    }
    draw(0);
    revealScene();
    updateActivity();
  };
  const fail = () => {
    if (pendingCoat !== key) return;
    pendingCoat = undefined;
    loading.hidden = true;
    loadError.hidden = false;
  };
  loadError.hidden = true;
  if (!cat) {
    loading.classList.remove('is-revealing');
    loading.hidden = false;
  }
  if (reason === 'turn' || reason === 'dice') {
    encounterInProgress = true;
    encounterButton.setAttribute('aria-busy', 'true');
    switchEncounter(key, apply).catch(fail).finally(() => {
      encounterInProgress = false;
      encounterButton.removeAttribute('aria-busy');
    });
  } else if (habitatReady) {
    Promise.all([loadCoat(key), habitatReady]).then(([pictures]) => apply(pictures)).catch(fail);
  } else if (readyImages || coats.has(key)) {
    apply(readyImages || coats.get(key));
  } else loadCoat(key).then(apply).catch(fail);
}

function withdraw() {
  if (hand.mode === 'away' || hand.mode === 'withdraw') return;
  retreat = { x: hand.x, y: hand.y, height: hand.altitude, age: 0 };
  hand.mode = 'withdraw';
}
function finishTouch() {
  resetPointer();
  withdraw();
}
function positionOf(event) {
  const bounds = stage.getBoundingClientRect();
  return toCat(
    (event.clientX - bounds.left) * view.density,
    (event.clientY - bounds.top) * view.density
  );
}
function pressureOf(event) {
  const p = event.pressure;
  const sensed =
    p > 0 && (event.pointerType === 'pen' || (event.pointerType === 'touch' && Math.abs(p - 0.5) > 0.018));
  return sensed ? clamp(p, 0, 1) : null;
}
function followContact(raw, target, force, grip) {
  const pad = toScreen(target.x, target.y);
  const head = !grip && target.x <= view.faceEnd;
  if (head && !point?.head && onSilhouette(raw) && !reducedMotion.matches && clock - reaction.headAt > 1.5) {
    reaction.headAt = clock;
    tailRenderer.acknowledge();
  }
  const joint = view.pawJoint;
  const paw = !grip && joint && onSilhouette(raw) &&
    target.x > joint.minX + .035 && target.x < joint.maxX - .065 && target.y > joint.startY + .07;
  let pawAngle = 0;
  if (paw) {
    const x = (raw.x - joint.pivotX) * view.w / view.density;
    const y = (raw.y - joint.pivotY) * view.h / view.density;
    const reach = Math.hypot(x, y);
    pawOrigin ??= reach;
    pawAngle = joint.angle * smooth(6, 25, reach - pawOrigin);
  } else pawOrigin = null;
  if (hand.mode !== 'stroke') {
    if (hand.mode !== 'rest') {
      hand.altitude = 0.77;
      hand.pressure = 0;
    }
    hand.vx = hand.vy = hand.tuck = 0;
    previousInput = null;
  }
  hand.mode = 'stroke';
  hand.x = pad.x;
  hand.y = pad.y;
  point = { raw, pad, force, contact: true, grip, head, pawAngle, fur: !grip && furContact(target) };
}
function route(raw, force) {
  const body = onSilhouette(raw);
  const fromBody = hand.mode === 'stroke' && !!point?.contact && !point.grip;
  if (!tailPicture) {
    const contact = bodyContact(raw, fromBody || hand.mode === 'rest');
    if (contact) followContact(raw, contact, force, false);
    else {
      point = null;
      pawOrigin = null;
      withdraw();
    }
    return;
  }
  const baseX = tailRenderer.baseX ?? tailRenderer.point(0).x;
  if (raw.x < baseX) {
    if (tailRenderer.held || passedTip) returning = true;
    if (tailRenderer.held) tailRenderer.release();
    passedTip = false;
    tailRenderer.slipped = false;
  }
  const recatch = passedTip && !body && tailRenderer.pick(raw, false, false);
  if (passedTip && !body && !recatch) {
    point = null;
    pawOrigin = null;
    if (hand.mode !== 'tail-open') withdraw();
    return;
  }
  if (recatch || body) passedTip = false;
  if (!tailRenderer.held && raw.x >= baseX + (returning ? (0.014 * view.rig.w) / view.w : 0)) {
    const near = recatch || tailRenderer.pick(raw, fromBody, body);
    if (near) {
      tailRenderer.grab(raw, near, force ?? 0.6);
      returning = false;
    }
  }
  if (tailRenderer.held) {
    tailRenderer.drag(raw, force ?? 0.6);
    followContact(raw, tailRenderer.gripPoint(), force, true);
    return;
  }
  const contact = bodyContact(raw, fromBody || hand.mode === 'rest');
  if (contact) {
    followContact(raw, contact, force, false);
    return;
  }
  point = null;
  pawOrigin = null;
  withdraw();
}

function touchPosition(event) {
  const bounds = stage.getBoundingClientRect();
  return { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height };
}

function pinchPose(ids) {
  const a = touches.get(ids[0]), b = touches.get(ids[1]);
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.hypot((a.x - b.x) * view.width, (a.y - b.y) * view.height)
  };
}

function beginPinch() {
  finishTouch();
  hand.mode = 'away';
  consumedTouch = true;
  const ids = Array.from(touches.keys());
  const start = pinchPose(ids);
  pinch = {
    ids, start, scale: camera.scale,
    anchorX: (start.x - .5 - camera.x) / camera.scale,
    anchorY: (start.y - .5 - camera.y) / camera.scale
  };
}

stage.addEventListener('pointerdown', (event) => {
  if (!foreground || modalOpen || encounterInProgress || !view || event.button !== 0) return;
  if (event.pointerType === 'touch') {
    touches.set(event.pointerId, touchPosition(event));
    stage.setPointerCapture(event.pointerId);
    if (touches.size === 2 && !consumedTouch) beginPinch();
    if (consumedTouch) {
      event.preventDefault();
      return;
    }
  }
  if (pointer != null) return;
  keyboard = null;
  pointer = event.pointerId;
  stage.focus({ preventScroll: true });
  if (event.pointerType !== 'touch') stage.setPointerCapture(event.pointerId);
  route(positionOf(event), pressureOf(event));
  event.preventDefault();
});

function trackPointer(event) {
  if (!foreground || modalOpen || !view || keyboard) return;
  if (touches.has(event.pointerId)) touches.set(event.pointerId, touchPosition(event));
  if (consumedTouch) {
    if (pinch?.ids.includes(event.pointerId)) {
      const pose = pinchPose(pinch.ids);
      const scale = clamp(pinch.scale * pose.distance / Math.max(12, pinch.start.distance), MIN_ZOOM, MAX_ZOOM);
      changeZoom(scale, pose.x - .5 - pinch.anchorX * scale, pose.y - .5 - pinch.anchorY * scale);
    }
    return;
  }
  if (pointer !== event.pointerId) return;
  route(positionOf(event), pressureOf(event));
}

stage.addEventListener('pointermove', trackPointer);
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  stage.addEventListener(type, (event) => {
    touches.delete(event.pointerId);
    if (consumedTouch) {
      if (pinch?.ids.includes(event.pointerId)) pinch = null;
      if (!touches.size) consumedTouch = false;
      return;
    }
    if (pointer !== event.pointerId) return;
    if (type === 'pointerup' && point?.contact && !stroke?.credited) {
      window.petGame.recordStroke(hand.x / view.width, hand.y / view.height);
    }
    finishTouch();
  });
}
function keyZone(key) {
  return key === ' ' || key === 'Enter' ? 'back' : key.toLowerCase() === 't' ? 'tail' : null;
}
stage.addEventListener('keydown', (event) => {
  if (modalOpen || encounterInProgress) return;
  const zone = keyZone(event.key);
  if (!zone || (zone === 'tail' && !tailPicture) || !view || pointer != null || consumedTouch) return;
  event.preventDefault();
  if (keyboard || event.repeat) return;
  finishTouch();
  let origin = null;
  if (zone === 'tail') {
    origin = view.animal
      ? [.24, .34, .45, .60].map(at => tailRenderer.point(at))
        .find(p => !onSilhouette(p) && tailRenderer.pick(p, false, false))
      : tailRenderer.point(.185);
    if (!origin) return;
  }
  keyboard = { zone, start: clock, origin };
  updateKeyboard();
});
stage.addEventListener('keyup', (event) => {
  if (keyboard && keyZone(event.key) === keyboard.zone) {
    finishTouch();
    event.preventDefault();
  }
});
stage.addEventListener('blur', () => {
  if (keyboard) finishTouch();
});
function updateKeyboard() {
  const age = clock - keyboard.start;
  if (keyboard.zone === 'tail') {
    if (age >= 2.68) {
      finishTouch();
      return;
    }
    const t = smooth(0, 2.55, age),
      root = tailRenderer.point(0),
      start = keyboard.origin;
    const reach = tailRenderer.length + (view.animal ? 0 : (0.034 * view.rig.w) / view.w);
    const targetX = root.x + reach * (view.animal ? .985 : .923);
    const targetY = root.y + (view.animal ? 0 : (reach * .385 * view.w) / view.h);
    route(
      {
        x: start.x + (targetX - start.x) * t,
        y: start.y + (targetY - start.y) * t
      },
      null
    );
  } else {
    const [x0, y0, rx, ry] = view.torso;
    const x = x0 - .60 * rx * Math.cos(age * 1.7);
    route({ x, y: view.restY(x, y0 + .15 * ry * Math.sin(age * 1.7)) }, null);
  }
}

function advanceHand(dt, inputGrip) {
  const held = !!(tailPicture && tailRenderer.held);
  const grip = held || point?.grip ? tailRenderer.gripPoint() : null;
  if (point?.grip && !held && tailRenderer.slipped) {
    const last = toScreen(grip.x, grip.y);
    hand.x = last.x;
    hand.y = last.y;
    passedTip = true;
    point = null;
    hand.mode = 'tail-open';
    openAge = 0;
  } else if (hand.mode === 'tail-open') openAge += dt;
  let desired = 0,
    height = 0;
  let input = null;
  if (hand.mode === 'rest') desired = 0.9;
  if (hand.mode === 'stroke' && point) {
    const pad = held && inputGrip ? toScreen(inputGrip.x, inputGrip.y) : point.pad;
    hand.x = pad.x;
    hand.y = pad.y;
    input = held ? pad : toScreen(point.raw.x, point.raw.y);
    desired = point.force == null ? 0.9 : 0.86 + 0.13 * point.force;
  }
  if (hand.mode === 'tail-open') {
    height = 0.46;
    if (openAge > 0.155) withdraw();
  } else if (hand.mode === 'withdraw') {
    retreat.age += dt;
    const end = reducedMotion.matches ? 0.18 : 0.34;
    const t = smooth(0, end, retreat.age);
    hand.x = retreat.x + 0.026 * view.rig.w * t;
    hand.y = retreat.y + (view.height + 0.36 * view.rig.h - retreat.y) * t;
    height = retreat.height + (1 - retreat.height) * t;
    if (retreat.age >= end) hand.mode = 'away';
  }
  if (hand.mode === 'away') height = 1;
  hand.opacity = hand.mode === 'away' ? 0 : 1;
  hand.pressure = follow(hand.pressure, desired, dt, desired > hand.pressure ? 0.037 : 0.06);
  hand.altitude = follow(hand.altitude, height, dt, height > hand.altitude ? 0.076 : 0.055);
  const vx =
    input && previousInput && dt ? clamp((input.x - previousInput.x) / (view.rig.w * dt), -1.5, 1.5) : 0;
  const vy =
    input && previousInput && dt ? clamp((input.y - previousInput.y) / (view.rig.h * dt), -1.6, 1.6) : 0;
  previousInput = input;
  hand.vx = follow(hand.vx, vx, dt, 0.057);
  hand.vy = follow(hand.vy, vy, dt, 0.057);
  hand.sweep = Math.tanh(4.6 * hand.vx);
  hand.forward = Math.tanh(3.9 * hand.vy);
  hand.tuck = follow(hand.tuck, input ? Math.tanh(8.3 * (0.63 * hand.vx + 0.53 * hand.vy)) : 0, dt, 0.089);
  hand.turned = 0.45 * smooth(0.75, 0.94, hand.x / view.width) + 0.17 * hand.sweep - 0.058 * hand.forward;
  if (grip && held) {
    hand.gripAngle = Math.atan2(grip.ty, grip.tx);
    hand.gripRadius = (grip.feltRadius ?? grip.radius) * view.w;
    hand.gripUpper = (grip.upperFur ?? grip.radius) * view.w;
    hand.gripAt = grip.at;
    hand.gripAmount = tailRenderer.amount;
    hand.gripSlide = tailRenderer.slide ?? (lastGrip && dt ? (grip.at - lastGrip.at) / dt : 0);
    lastGrip = { at: grip.at };
  } else {
    hand.gripSlide = 0;
    lastGrip = null;
  }
  hand.gripContact = held ? toScreen(grip.x, grip.y) : null;
  const wantGrip = held ? 1 : 0;
  if (gripChange.end !== wantGrip) {
    hand.gripFromWrist = lastPose?.wrist;
    gripChange = {
      start: hand.grip,
      end: wantGrip,
      age: 0,
      rate: hand.gripRate || 0,
      wristVX: hand.wristVX || 0,
      wristVY: hand.wristVY || 0
    };
  }
  gripChange.age += dt;
  const duration = wantGrip ? 0.29 : 0.26;
  const t = Math.min(1, gripChange.age / duration);
  const progress = smooth(0, 1, t);
  const carry = duration * t * (1 - t) * (1 - t);
  const delta = wantGrip - gripChange.start;
  hand.gripCarryX = (gripChange.wristVX || 0) * carry;
  hand.gripCarryY = (gripChange.wristVY || 0) * carry;
  hand.grip = clamp(gripChange.start + delta * progress + (gripChange.rate || 0) * carry, 0, 1);
  hand.gripRate = (delta * 6 * t * (1 - t)) / duration + (gripChange.rate || 0) * (1 - t) * (1 - 3 * t);
  hand.gripProgress = progress;
  hand.gripClosing = held;
  hand.gripAge = gripChange.age;
  hand.onBody = hand.mode === 'rest' || (hand.mode === 'stroke' && !!point && !point.grip);
}

function scoreStroke(dt) {
  if (!point?.contact || (pointer == null && !keyboard)) return;
  if (!stroke) stroke = { x: hand.x, y: hand.y, elapsed: 0, distance: 0, credited: false };
  stroke.elapsed += dt;
  stroke.distance += Math.hypot(hand.x - stroke.x, hand.y - stroke.y) / view.density;
  stroke.x = hand.x;
  stroke.y = hand.y;
  const moved = stroke.distance >= (stroke.credited ? 54 : 13);
  const firstHold = !stroke.credited && stroke.elapsed >= .24;
  if ((moved && stroke.elapsed >= .08) || firstHold) {
    stroke.credited = true;
    stroke.elapsed = stroke.distance = 0;
    window.petGame.recordStroke(hand.x / view.width, hand.y / view.height);
  }
}

function animateReaction() {
  if (reducedMotion.matches || pointer !== null || keyboard || pinch || !foreground || modalOpen || encounterInProgress) {
    reaction.stretchStart = -Infinity;
    return 0;
  }
  if (hand.mode === 'away' && clock - reaction.lastTouch >= .55 &&
      clock - reaction.lastTouch < 3.5 && pendingCoat === coat) {
    if (reaction.strokes >= reaction.rollAt) {
      reaction.rollAt = Infinity;
      chooseCoat(coat + '-belly', undefined, 'relax');
      return 0;
    }
    if (reaction.strokes >= reaction.nextStretch) {
      reaction.nextStretch = reaction.strokes + 5;
      reaction.stretchStart = clock;
    }
  }
  const age = clock - reaction.stretchStart;
  return smooth(0, .48, age) * (1 - smooth(.88, 1.75, age));
}

function draw(dt) {
  const natural = !reducedMotion.matches;
  const inputGrip = tailPicture && tailRenderer.held ? tailRenderer.gripPoint() : null;
  if (tailPicture) tailRenderer.update(dt, !natural);
  advanceHand(dt, inputGrip);
  scoreStroke(dt);
  const pose = handRenderer.pose(view, hand);
  const maxSpeed = view.baseW * 0.895 * 1.7;
  hand.wristVX = lastPose && dt ? clamp((pose.wrist.x - lastPose.wrist.x) / dt, -maxSpeed, maxSpeed) : 0;
  hand.wristVY = lastPose && dt ? clamp((pose.wrist.y - lastPose.wrist.y) / dt, -maxSpeed, maxSpeed) : 0;
  lastPose = pose;
  const load = hand.onBody ? hand.pressure * (1 - hand.altitude) : 0;
  hand.load = follow(hand.load, load, dt, 0.072);
  hand.lift = follow(hand.lift, load * Math.max(0, -hand.sweep) * 0.65, dt, 0.12);
  motion.clock = clock;
  if (load > 0.002 && (point?.fur || (hand.mode === 'rest' && furContact(toCat(hand.x, hand.y))))) {
    const pads = pose.pads.map((p) => ({ ...toCat(p.x, p.y), weight: p.weight })).filter(furContact);
    let x = 0,
      y = 0,
      total = 0;
    for (const pad of pads) {
      const weight = pad.weight ?? 1;
      x += pad.x * weight;
      y += pad.y * weight;
      total += weight;
    }
    const weighted = total ? { x: x / total, y: y / total } : null;
    const center = weighted && furContact(weighted) ? weighted : toCat(hand.x, hand.y);
    motion.contact = {
      ...center,
      pads,
      tips: pose.fingers.map((p) => toCat(p.x, p.y)),
      joints: pose.joints.map((digit) => toCat(digit.joint.x, digit.joint.y)),
      load,
      dx: hand.vx,
      dy: hand.vy
    };
    if (clock - lastStamp > 0.035 && Math.abs(hand.vx) + Math.abs(hand.vy) > 0.035) {
      strokes.push({ ...center, dx: hand.vx, dy: hand.vy, reverse: -hand.sweep, load, time: clock });
      lastStamp = clock;
    }
  } else motion.contact = null;
  while (strokes.length && (strokes.length > MAX_STROKES || clock - strokes[0].time > 1.5)) strokes.shift();
  const animal = view.animal;
  const headAge = clock - reaction.headAt;
  motion.stretch = dt ? animateReaction() : 0;
  const headBreath = .008 * smooth(0, .34, headAge) * (1 - smooth(.47, .98, headAge));
  motion.breath = natural ? (animal?.breath ?? .005) * Math.sin((animal?.tempo ?? 1.63) * clock) +
    .019 * motion.stretch + headBreath : 0;
  motion.ear = natural ? 0.009 * Math.max(0, Math.sin(clock * 1.34)) ** 30 : 0;
  motion.earFlick = natural && !animal && !view.belly ?
    .023 * smooth(.035, .13, headAge) * (1 - smooth(.15, .40, headAge)) : 0;
  const pawTarget = natural ? point?.pawAngle ?? 0 : 0;
  motion.pawAngle = follow(motion.pawAngle, pawTarget, dt, pawTarget ? .11 : .23);
  if (tailPicture) tailRenderer.draw(view, tailPicture, restingTail);
  renderer.draw(view, cat, motion);
  paintHand(pose);
}
function paintHand(pose) {
  const load = motion.contact?.load ?? 0;
  if (
    paintedHand &&
    paintedHand.visible === hand.opacity &&
    (!hand.opacity ||
      (paintedHand.body === hand.onBody &&
        Math.abs(load - paintedHand.load) < 0.012 &&
        Math.abs(hand.grip - paintedHand.grip) < 0.001 &&
        Math.abs(hand.altitude - paintedHand.height) < 0.012 &&
        pose.points.every(
          (p, i) => Math.abs(p.x - paintedHand.points[i].x) + Math.abs(p.y - paintedHand.points[i].y) < 0.16
        )))
  )
    return;
  handRenderer.draw(handContext, view, hand, cat, hand.onBody, pose);
  if (hand.onBody) renderer.drawContactFur(handContext, view, cat, motion);
  if (handRenderer.open.photo.naturalWidth && handRenderer.grip.photo.naturalWidth) {
    paintedHand = {
      points: pose.points,
      visible: hand.opacity,
      height: hand.altitude,
      body: hand.onBody,
      load,
      grip: hand.grip
    };
  }
}
function tick(now) {
  frameId = 0;
  const dt = lastTime ? clamp((now - lastTime) / 1000, 0.001, 0.065) : 1 / 60;
  lastTime = now;
  clock += dt;
  if (keyboard) updateKeyboard();
  draw(dt);
  if (foreground && !modalOpen && !document.hidden) frameId = requestAnimationFrame(tick);
}
function updateActivity() {
  if (foreground && !modalOpen && !document.hidden) {
    if (cat && !frameId) frameId = requestAnimationFrame(tick);
  } else {
    cancelAnimationFrame(frameId);
    frameId = 0;
    lastTime = 0;
    clearGesture();
  }
}

function meetAnimal(key) {
  const target = key ?? nextAnimal ?? window.petGame.pickEncounter(recentAnimals);
  if (!foreground || modalOpen || encounterInProgress || target === coat || (pendingCoat && pendingCoat !== coat)) return false;
  clearGesture();
  chooseCoat(target, undefined, key ? 'turn' : 'dice');
  return true;
}

window.petScene = Object.freeze({
  open(key, habitatReady) {
    chooseCoat(key, undefined, 'load', habitatReady);
  },
  meet: meetAnimal,
  petted() {
    if (!cat) return;
    reaction.strokes++;
    reaction.lastTouch = clock;
  },
  foreground(active) {
    foreground = active;
    updateActivity();
  },
  modal(active) {
    modalOpen = active;
    updateActivity();
  },
  dress(tone, sleeve) {
    handRenderer.setLook(tone, sleeve, () => { paintedHand = null; });
  }
});
document.addEventListener('visibilitychange', updateActivity);
new ResizeObserver(() => {
  if (!fitScene()) return;
  draw(0);
}).observe(stage);
