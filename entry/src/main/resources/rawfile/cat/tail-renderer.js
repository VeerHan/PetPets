'use strict';

const TailRenderer = (() => {
  const backPose = [[.749,.453],[.76530,.45795],[.78160,.46290],[.79790,.46784],
    [.81431,.47151],[.83081,.47418],[.84731,.47684],[.86381,.47951],[.87977,.48565],
    [.89504,.49615],[.91030,.50665],[.92413,.52026],[.93458,.54115],[.94502,.56204],
    [.95238,.58491],[.95353,.61175],[.95468,.63859],[.95168,.66472],[.94709,.69057],
    [.94039,.71453],[.92931,.73455],[.91824,.75457],[.90343,.76658],[.88854,.77842],
    [.87318,.78812],[.857,.794]];
  const limit = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
  const ease = x => { const t = limit(x); return t * t * (3 - 2 * t); };
  const mix = (a, b, k) => a + (b - a) * k;
  const decay = (a, b, dt, time) => mix(a, b, -Math.expm1(-dt / time));
  const softPad = (distance, width) => Math.exp(-((distance / width) ** 2));
  const yawLimit = Math.PI / 12;

  function section(reference, at) {
    const e = reference.edges;
    if (!e) return { middle: 0, radius: reference.radius * .5 };
    const pos = limit(at) * (e.length - 1), i = Math.min(e.length - 2, Math.floor(pos));
    const upper = mix(e[i][0], e[i + 1][0], pos - i) * reference.radius;
    const lower = mix(e[i][1], e[i + 1][1], pos - i) * reference.radius;
    return { middle: (lower + upper) / 2, radius: (lower - upper) / 2 };
  }

  function originalPath(reference, aspect) {
    const last = (reference.tip ?? 1) * (reference.path.length - 1);
    const path = [];
    for (let i = 0; i < Math.ceil(last); i++) {
      path.push([reference.path[i][0], reference.path[i][1] * aspect]);
    }
    const i = Math.min(reference.path.length - 2, Math.floor(last));
    const a = reference.path[i], b = reference.path[i + 1];
    path.push([mix(a[0], b[0], last - i), mix(a[1], b[1], last - i) * aspect]);
    return path;
  }

  function tailPose(reference, aspect, view) {
    if (!view?.rig || view.belly || view.animal) return originalPath(reference, aspect);
    const { rig, w, h, cx, cy } = view;
    return alignedPose(reference).map(([u, v]) => [(rig.x + u * rig.w - cx + w / 2) / w,
      (rig.y + v * rig.h - cy + h / 2) / w]);
  }

  function alignedPose(reference) {
    return reference.restEnd ? [...backPose.slice(0, -3), ...reference.restEnd] : backPose;
  }

  function triangle(context, image, s0, s1, a, b, c, bottom) {
    const width = s1 - s0, height = image.height;
    if (width <= .001) return;
    const tx = (b.x - a.x) / width, ty = (b.y - a.y) / width;
    const vx = bottom ? (c.x - b.x) / height : (a.x - c.x) / height;
    const vy = bottom ? (c.y - b.y) / height : (a.y - c.y) / height;
    const topLeft = bottom ? a : c;
    const ox = topLeft.x - tx * s0, oy = topLeft.y - ty * s0;
    const pts = [a, b, c];
    const winding = Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    if (!winding) return;
    const normals = pts.map((p, i) => {
      const next = pts[(i + 1) % 3], dx = next.x - p.x, dy = next.y - p.y;
      const length = Math.hypot(dx, dy) || 1;
      return { x: dy / length * winding, y: -dx / length * winding };
    });
    context.save();
    context.beginPath();
    for (let i = 0; i < 3; i++) {
      const p = pts[i], n = normals[i], previous = normals[(i + 2) % 3];
      const width = .78 / Math.max(.001, 1 + n.x * previous.x + n.y * previous.y);
      const x = p.x + (n.x + previous.x) * width, y = p.y + (n.y + previous.y) * width;
      if (i) context.lineTo(x, y); else context.moveTo(x, y);
    }
    context.closePath();
    context.clip();
    context.transform(tx, ty, vx, vy, ox, oy);
    const extra = 1 + 1 / Math.max(.01, Math.hypot(tx, ty));
    const start = Math.max(0, s0 - extra), end = Math.min(image.width, s1 + extra);
    context.drawImage(image, start, 0, end - start, height, start, 0, end - start, height);
    context.restore();
  }

  function drawBand(g, image, a, b) {
    const sw = b.s - a.s;
    if (sw < .001) return;
    const ax = (a.top.x + a.bottom.x) / 2, ay = (a.top.y + a.bottom.y) / 2;
    const bx = (b.top.x + b.bottom.x) / 2, by = (b.top.y + b.bottom.y) / 2;
    const dx = bx - ax, dy = by - ay, span = Math.hypot(dx, dy);
    if (span < .001) return;
    const ux = dx / span, uy = dy / span;
    const nx = (a.bottom.x - a.top.x) / 2, ny = (a.bottom.y - a.top.y) / 2;
    const dnX = (b.bottom.x - b.top.x) / 2 - nx, dnY = (b.bottom.y - b.top.y) / 2 - ny;
    const slices = Math.min(8, Math.max(1, Math.ceil(Math.hypot(dnX, dnY) / 2)));
    const pad = Math.min(.72 * span / slices, .66 + .5 * Math.abs(dnX * ux + dnY * uy) / slices);
    for (let i = 0; i < slices; i++) {
      const t = i / slices, mid = (i + .5) / slices;
      const s0 = a.s + t * sw, s1 = s0 + sw / slices;
      const start = Math.max(0, Math.floor(s0 - pad * sw / span));
      const end = Math.min(image.width, Math.ceil(s1 + pad * sw / span));
      const vx = nx + mid * dnX, vy = ny + mid * dnY;
      const radius = Math.hypot(vx, vy) || 1;
      g.save();
      g.transform(ux, uy, vx / radius, vy / radius, ax + dx * t, ay + dy * t);
      g.drawImage(image, start, 0, end - start, image.height,
        (start - s0) * span / sw, -radius, (end - start) * span / sw, 2 * radius);
      g.restore();
    }
  }

  return class TailRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.context = canvas.getContext('2d');
      this.direct = typeof location !== 'undefined' && (location.protocol === 'resource:' ||
        /ArkWeb|OpenHarmony/i.test(navigator.userAgent));
      this.nodes = [];
      this.phase = 'rest';
      this.held = false;
      this.releaseAt = null;
    }

    static alignedRigWidth(width, reference) {
      if (!reference.restEnd) return width * .831;
      const path = alignedPose(reference);
      let length = 0;
      for (let i = 1; i < path.length; i++) {
        length += Math.hypot(path[i][0] - path[i - 1][0], (path[i][1] - path[i - 1][1]) * 935 / 1517);
      }
      return Math.min(width * .831, width * .968 / (path[0][0] + length + .02));
    }

    static fitLayout(view, reference) {
      if ((view.rig && !view.animal) || !reference) return view;
      const aspect = view.h / view.w, path = originalPath(reference, aspect);
      let length = 0, reach = 1;
      for (let i = 1; i < path.length; i++) {
        length += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
        reach = Math.max(reach, path[0][0] + length + section(reference, i / (path.length - 1)).radius);
      }
      const factor = view.animal ? .964 : .945;
      const w = Math.min(view.w, view.width * factor / (reach + .012));
      const cx = limit(view.cx, .012 * view.width + w / 2, .988 * view.width - w * (reach - .5));
      return { ...view, w, h: w * aspect, cx, homeW: w, homeH: w * aspect, homeX: cx };
    }

    reset(reference, aspect, view) {
      this.reference = reference;
      this.aspect = aspect;
      this.naturalPose = !!view?.animal;
      this.aligned = !!view?.rig && !view.belly && !this.naturalPose;
      this.metrics = this.aligned ? view.rig.w / view.w : 1;
      const path = tailPose(reference, aspect, view);
      let distance = 0;
      this.nodes = path.map(([x, y], i) => {
        if (i) distance += Math.hypot(x - path[i - 1][0], y - path[i - 1][1]);
        return { x, y, arc: distance, length: 0, rest: 0, angle: 0, speed: 0, scale: 1, nap: 0 };
      });
      this.length = distance;
      if (this.naturalPose) this.metrics = Math.max(.28, Math.min(1, distance / .31));
      const inkEnd = reference.tip ?? 1;
      const capLength = (reference.tipCap ?? (reference.restEnd ? 24 : 10)) / 1517 * this.metrics;
      this.textureEnd = this.aligned ? inkEnd * distance / (distance + capLength) : inkEnd;
      this.nodes.forEach((n, i, nodes) => {
        const next = nodes[i + 1];
        n.k = n.arc / distance;
        if (next) {
          n.length = next.arc - n.arc;
          n.rest = Math.atan2(next.y - n.y, next.x - n.x);
          if (i) n.rest += 2 * Math.PI * Math.round((nodes[i - 1].rest - n.rest) / (2 * Math.PI));
        } else n.rest = nodes[i - 1].rest;
        let measured = this.aligned && reference.sections?.[i];
        if (this.aligned && reference.restEnd && reference.sections) {
          const at = n.k * (reference.sections.length - 1);
          const index = Math.min(reference.sections.length - 2, Math.floor(at));
          measured = reference.sections[index].map((value, column) =>
            mix(value, reference.sections[index + 1][column], at - index));
        }
        if (measured) {
          const unit = this.metrics / 1517;
          n.upper = measured[0] * unit;
          n.lower = measured[1] * unit;
          n.grasp = measured[2] * unit / 2;
        }
        n.angle = n.rest;
        const fixedRoot = reference.fixedRoot ?? 0;
        n.flex = ease((n.arc - distance * fixedRoot) / (.084 * this.metrics));
        n.flipped = n.rest * (1 - 1.96 * ease((n.k - .065) / .32));
      });
      if (this.aligned) {
        const photo = reference.path, nativeAspect = reference.aspect || aspect;
        for (const n of this.nodes) {
          const arc = n.arc / this.metrics;
          if (arc > .15) break;
          const sample = n.k * (reference.tip ?? 1) * (photo.length - 1);
          const i = Math.min(photo.length - 2, Math.floor(sample)), f = sample - i;
          const a = photo[i], b = photo[i + 1];
          const dx = b[0] - a[0], dy = (b[1] - a[1]) * nativeAspect, len = Math.hypot(dx, dy);
          n.seat = { x: mix(a[0], b[0], f), y: mix(a[1], b[1], f) * aspect,
            nx: -dy / len, ny: dx / len * aspect / nativeAspect, free: ease((arc - .017) / .118) };
        }
      }
      this.root = this.nodes[0];
      this.baseAt = reference.base ?? (this.aligned ? .14 : .10);
      this.baseX = this.point(this.baseAt).x;
      this.elapsed = 0;
      this.at = .2;
      this.amount = 0;
      this.slide = 0;
      this.closure = 0;
      this.held = this.slipped = this.flipped = false;
      this.phase = 'rest';
      this.gesture = this.recovery = this.releaseAt = this.releasedGrip = null;
      this.wag = 0;
      this.cssWidth = view ? view.w / (view.density || 1) : 600;
      this.drawn = null;
      this.frame = 0;
    }

    segment(at) {
      const s = limit(at) * this.length;
      let i = 0;
      while (i < this.nodes.length - 2 && this.nodes[i + 1].arc < s) i++;
      const n = this.nodes[i];
      return { i, f: limit((s - n.arc) / n.length) };
    }

    point(at) {
      at = limit(at);
      if (!this.nodes.length) return null;
      const { i, f } = this.segment(at), a = this.nodes[i], b = this.nodes[i + 1];
      const before = this.nodes[Math.max(i - 1, 0)], after = this.nodes[Math.min(i + 2, this.nodes.length - 1)];
      const ax = b.x - before.x, ay = b.y - before.y, bx = after.x - a.x, by = after.y - a.y;
      const wa = (1 - f) / (Math.hypot(ax, ay) || 1), wb = f / (Math.hypot(bx, by) || 1);
      const dx = ax * wa + bx * wb, dy = ay * wa + by * wb, d = Math.hypot(dx, dy) || 1;
      const width = section(this.reference, at), scale = mix(a.scale, b.scale, f);
      const radius = a.grasp != null ? mix(a.grasp, b.grasp, f) : width.radius;
      const upper = a.upper != null ? mix(a.upper, b.upper, f) : width.radius - width.middle;
      return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f) / this.aspect,
        tx: dx / d, ty: dy / d, at, radius, feltRadius: radius * scale, upperFur: upper * scale };
    }

    gripPoint() {
      if (!this.held && this.releasedGrip) return this.releasedGrip;
      const p = this.point(this.at);
      if (this.held && this.at > .999) {
        const g = this.gesture;
        const beyond = limit((g.x - p.x) * p.tx + (g.y - p.y * this.aspect) * p.ty, 0, .024 * this.metrics);
        p.x += beyond * p.tx;
        p.y += beyond * p.ty / this.aspect;
      }
      return p;
    }

    closest(raw, start = 0, end = 1) {
      const py = raw.y * this.aspect;
      let best = Infinity, at = start;
      for (let i = 0; i < this.nodes.length - 1; i++) {
        const a = this.nodes[i], b = this.nodes[i + 1];
        if (b.k < start || a.k > end) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const f = limit(((raw.x - a.x) * dx + (py - a.y) * dy) / (a.length * a.length),
          Math.max(0, (start - a.k) / (b.k - a.k)), Math.min(1, (end - a.k) / (b.k - a.k)));
        const distance = Math.hypot(raw.x - a.x - f * dx, py - a.y - f * dy);
        if (distance < best) { best = distance; at = mix(a.k, b.k, f); }
      }
      const p = this.point(at);
      return { ...p, distance: best, index: this.segment(at).i };
    }

    pick(raw, fromBody = false, onBody = false) {
      if (!this.nodes.length || raw.x < this.baseX) return null;
      const unit = this.metrics;
      if (fromBody && !this.naturalPose && raw.x < this.point(.54).x + .018 * unit) {
        const p = this.closest(raw, this.baseAt, .54);
        const above = ease((p.y - raw.y) * this.aspect / Math.max(.001, p.distance));
        if (p.distance <= p.radius + mix(.10, .17, above) * unit) return { ...p, fromBody };
      }
      const p = this.closest(raw);
      if (this.slipped && (this.elapsed - this.releaseAt < .18 || p.distance >= p.radius)) return null;
      const reach = fromBody ? Math.min(.087 * unit, 72 / this.cssWidth) : Math.min(.035 * unit, 31 / this.cssWidth);
      if (p.at < .075 || p.distance > p.radius + reach) return null;
      if (onBody && !(p.at < .27 && p.distance < p.radius + .002 * unit)) return null;
      return { ...p, fromBody };
    }

    grab(raw, hit, pressure = .6) {
      if (!hit || !this.nodes.length) return false;
      const p = this.point(hit.at), y = p.y * this.aspect, dy = raw.y * this.aspect - y;
      this.gesture = { downX: raw.x, downY: raw.y * this.aspect, dx: raw.x - p.x, dy,
        keepY: hit.fromBody ? dy - limit(dy, -p.radius, p.radius) : 0,
        startX: p.x, startY: y, startAt: hit.at, highX: p.x, highAt: hit.at,
        x: p.x, y, handX: p.x, handY: y, yaw: 0, opened: 0, wanted: hit.at,
        angles: this.nodes.map(n => n.angle), past: false, pressure };
      this.recovery = this.releasedGrip = null;
      this.wag = 0;
      this.held = true;
      this.slipped = false;
      this.phase = 'held';
      this.at = hit.at;
      this.slide = 0;
      this.drag(raw, pressure);
      return true;
    }

    drag(raw, pressure = .6) {
      if (!this.held) return;
      const g = this.gesture, py = raw.y * this.aspect, u = this.metrics;
      const offset = 1 - ease(Math.hypot(raw.x - g.downX, py - g.downY) / (.042 * u));
      g.x = raw.x - offset * g.dx;
      g.y = py - g.keepY - offset * (g.dy - g.keepY);
      g.pressure = limit(pressure);
      g.yaw = limit(Math.atan2(g.y - this.root.y, Math.max(.001, g.x - this.root.x)), -yawLimit, yawLimit);
      const horizontalLength = this.length * Math.cos(g.yaw);
      if (g.x < g.highX && g.highX > g.startX + .0001 * u) {
        g.wanted = limit(g.highAt + (g.x - g.highX) / horizontalLength);
        g.past = false;
        return;
      }
      const start = this.segment(g.startAt);
      const reach = open => {
        let x = this.root.x;
        for (let i = 0; i <= start.i; i++) {
          const n = this.nodes[i], a = mix(g.angles[i], g.yaw, n.flex * open);
          x += n.length * Math.cos(a) * (i === start.i ? start.f : 1);
        }
        return x;
      };
      const pull = g.x - g.startX;
      const tipX = reach(1) + horizontalLength * (1 - g.startAt);
      g.past = g.x > tipX + .028 * u;
      g.opened = ease(pull / ((.048 + .074 * (1 - g.startAt)) * u));
      if (pull < 0) g.wanted = limit(g.startAt + pull / this.length);
      else {
        if (g.x < reach(g.opened) - .0001 * u && g.x < reach(1) - .0001 * u) {
          let low = 0, high = g.opened;
          for (let i = 0; i < 10; i++) {
            const mid = (low + high) / 2;
            if (reach(mid) < g.x) low = mid; else high = mid;
          }
          g.opened = (low + high) / 2;
        }
        g.wanted = limit(Math.max(g.highAt, g.startAt + Math.max(0, g.x - reach(g.opened)) / horizontalLength));
      }
      if (g.past) { g.wanted = 1; g.opened = 1; }
      if (g.x >= g.highX) { g.highX = Math.min(g.x, tipX); g.highAt = g.wanted; }
    }

    release() {
      if (!this.held) return;
      this.releasedGrip = this.gripPoint();
      this.releaseAt = this.elapsed;
      this.held = false;
      this.gesture = null;
      this.recovery = { angles: this.nodes.map(n => n.angle), age: 0,
        delay: Math.random() < .10 ? 0 : 1.05 + Math.random() * .55 };
      this.phase = 'wait';
    }

    beginRecovery(quiet) {
      const r = this.recovery, fast = r.delay === 0 && !quiet && !this.naturalPose;
      this.phase = fast ? 'swish' : 'curl';
      r.age = 0;
      if (fast) {
        r.duration = 1.3;
        r.beats = [];
        let start = 0;
        const count = Math.random() < .24 ? 3 : 2;
        for (let i = 0; i < count; i++) {
          const length = (i ? .85 : 1.08) + .30 * Math.random();
          r.beats.push({ start, length, peak: [ .90, .76, .52 ][i] + .10 * Math.random(),
            crest: .40 + .14 * Math.random() });
          start += length;
        }
        r.waveLag = .12 + .07 * Math.random();
        r.end = start + r.waveLag;
      } else {
        const roll = Math.random(), direction = Math.random() < .32 ? -.43 : 1;
        this.flipped = !this.naturalPose && Math.random() < .5;
        r.duration = 1.44 + .88 * roll;
        r.waveLag = .33;
        const sway = this.naturalPose ? .35 : 1;
        r.turn = direction * (.19 + .1 * roll) * sway;
        r.ripple = -direction * (.036 + .048 * roll) * sway;
        r.end = r.duration + r.waveLag;
      }
    }

    recover(dt, quiet) {
      const r = this.recovery;
      r.age += dt;
      if (this.phase === 'wait') {
        if (r.age + 1e-8 < r.delay) return;
        this.beginRecovery(quiet);
        r.age = dt;
      }
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i], home = this.flipped ? n.flipped : n.rest;
        const order = .22 * (1 - n.k);
        n.angle = mix(r.angles[i], home, ease((r.age / r.duration - order) / .78));
        const age = r.age - r.waveLag * n.k;
        if (age <= 0 || quiet) continue;
        if (r.beats) {
          const beat = r.beats.find(b => age >= b.start && age < b.start + b.length);
          if (!beat) continue;
          const f = (age - beat.start) / beat.length;
          const turn = beat.peak * (f < beat.crest ? ease(f / beat.crest) : 1 - ease((f - beat.crest) / (1 - beat.crest)));
          const end = (this.flipped ? 1 : -1) * (.24 + (.61 + .15 * n.k) * n.rest);
          n.angle = mix(n.angle, end, turn * ease((n.k - .025) / .315));
        } else if (age < r.duration) {
          const f = age / r.duration, wave = Math.sin(Math.PI * f) ** 2;
          n.angle += (this.flipped ? -1 : 1) * wave * (r.turn + r.ripple * Math.sin(2 * Math.PI * f)) * ease((n.k - .015) / .93);
        }
      }
      if (r.age >= r.end) { this.recovery = null; this.phase = 'rest'; }
    }

    pull(dt) {
      const g = this.gesture, unit = this.metrics, oldAt = this.at;
      this.at = decay(this.at, g.wanted, dt, .029 + .017 * (1 - this.amount));
      const speed = (this.at - oldAt) * this.length / dt;
      this.slide = decay(this.slide, limit(speed, -.85 * unit, .95 * unit), dt, .057);
      const follow = -Math.expm1(-dt / .061);
      const dx = (g.x - g.handX) * follow, dy = (g.y - g.handY) * follow;
      g.handX += dx; g.handY += dy;
      const vx = limit(dx / (dt * unit), -1.5, 1.5), vy = limit(dy / (dt * unit), -1.5, 1.5);
      const side = .24 * Math.tanh((g.handY - g.startY) / (.042 * unit)) - .048 * this.amount;
      const moving = Math.tanh(4.4 * this.slide / unit), grip = this.segment(this.at);
      let y = this.root.y, mobility = 0;
      this.nodes.forEach((n, i) => {
        const dist = (n.arc - this.at * this.length) / unit;
        const cross = vy * Math.cos(n.angle) - vx * Math.sin(n.angle);
        const give = n.flex * this.amount * (side * (softPad(dist + .037, .061) - .78 * softPad(dist - .05, .071)) -
          .31 * ease(dist / .155) * Math.tanh(2.7 * cross));
        const weight = g.opened * (1 - .94 * ease((n.k - g.highAt) / .44)) * n.flex;
        n.goal = mix(g.angles[i] + give, limit(g.yaw + give, -yawLimit, yawLimit), weight);
        const horizontal = Math.max(0, Math.cos(n.goal));
        n.compliance = (1 - weight) * n.flex * horizontal ** 2 * (1 - ease(dist / .105));
        if (i <= grip.i) {
          const span = n.length * (i === grip.i ? grip.f : 1);
          y += Math.sin(n.goal) * span;
          mobility += horizontal * n.compliance * span;
        }
        const pressed = softPad(dist + .007 * moving, .044), bank = softPad(Math.abs(dist) - .065, .025);
        const tipPressure = 1 - ease((n.k - .76) / .22);
        const width = 1 + tipPressure * this.amount * (.065 * bank - (.14 + .10 * g.pressure) * pressed);
        n.scale = decay(n.scale, width, dt, width < n.scale ? .043 : .13);
        n.nap = decay(n.nap, .0048 * unit * moving * this.amount * tipPressure * (pressed + .45 * bank), dt, .065);
      });
      const tilt = .36 * Math.tanh((g.handY - y) / (.36 * (.035 * unit + mobility)));
      for (const n of this.nodes) {
        const d = (n.arc - this.at * this.length) / unit;
        const rate = 67 - 47 * ease((d + .008) / .20) - 17 * ease((-d - .067) / .16);
        const angle = n.goal + tilt * n.compliance;
        const error = n.angle - angle, v = n.speed + rate * error, atten = Math.exp(-rate * dt);
        n.angle = angle + (error + dt * v) * atten;
        n.speed = (n.speed - rate * dt * v) * atten;
      }
    }

    acknowledge() {
      if (this.nodes.length && !this.held && !this.recovery && !this.wag) this.wag = .001;
    }

    update(dt, quiet = false) {
      if (!this.nodes.length || !Number.isFinite(dt) || dt <= 0) return;
      if (this.held && this.gesture.past && this.at > .994 && this.point(1).x - this.root.x > .91 * this.length) {
        this.release();
        this.slipped = true;
      }
      this.elapsed += dt;
      this.closure = decay(this.closure, this.held ? 1 : 0, dt, this.held ? .047 : .055);
      this.amount = decay(this.amount, this.closure, dt, this.held ? .061 : .073);
      if (!this.held && !this.recovery && !this.wag && this.amount < .0001) { this.amount = 0; return; }
      if (this.held) this.pull(dt);
      else {
        if (this.recovery) this.recover(dt, quiet);
        else if (this.wag) {
          const f = quiet ? 1 : limit(this.wag / .7);
          const turn = .14 * Math.sin(2 * Math.PI * f) * Math.sin(Math.PI * f);
          for (const n of this.nodes) n.angle = (this.flipped ? n.flipped : n.rest) + turn * n.flex;
          this.wag = f === 1 ? 0 : this.wag + dt;
        }
        this.slide = decay(this.slide, 0, dt, .14);
        for (const n of this.nodes) {
          n.speed = 0;
          n.scale = decay(n.scale, 1, dt, .106);
          n.nap = decay(n.nap, 0, dt, .11);
        }
      }
      for (let i = 1; i < this.nodes.length; i++) {
        const a = this.nodes[i - 1], b = this.nodes[i];
        b.x = a.x + Math.cos(a.angle) * a.length;
        b.y = a.y + Math.sin(a.angle) * a.length;
      }
      this.frame++;
    }

    draw(view, image, restingImage) {
      if (!this.reference || !image || !this.nodes.length) return;
      this.cssWidth = view.w / (view.density || 1);
      const c = this.canvas, g = this.context;
      if (c.width !== view.width || c.height !== view.height) { c.width = view.width; c.height = view.height; }
      const still = restingImage && this.phase === 'rest' && !this.wag;
      const old = this.drawn;
      if (old && old.image === image && old.still === still && old.frame === this.frame && old.w === view.w && old.h === view.h &&
          old.cx === view.cx && old.cy === view.cy && old.width === c.width && old.height === c.height && old.angle === view.angle) return;
      this.drawn = { frame: this.frame, image, still, width: c.width, height: c.height, w: view.w, h: view.h,
        cx: view.cx, cy: view.cy, angle: view.angle };
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.translate(view.cx, view.cy);
      g.rotate(view.angle || 0);
      g.translate(-view.w / 2, -view.h / 2);
      if (still) {
        g.drawImage(restingImage, 0, 0, view.w, view.h);
        g.setTransform(1, 0, 0, 1, 0, 0);
        return;
      }
      const bounds = [], tip = this.reference.tip ?? 1;
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i], a = this.nodes[Math.max(0, i - 1)], b = this.nodes[Math.min(this.nodes.length - 1, i + 1)];
        const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
        const nx = -dy / length, ny = dx / length;
        const local = section(this.reference, n.k * this.textureEnd / tip);
        const match = n.upper != null ? ease(n.k / .13) : 0;
        const width = match ? mix(1, limit((n.upper + n.lower) / (2 * Math.max(.004, local.radius)), .5, 2.1 - .9 * ease((n.k - .88) / .12)), match) : 1;
        const offset = match ? ((n.lower - n.upper) / 2 - local.middle * width) * match : 0;
        const above = (offset - this.reference.radius * width) * n.scale;
        const below = (offset + this.reference.radius * width) * n.scale;
        const u = this.aligned ? n.k * this.textureEnd : i / (this.reference.path.length - 1);
        const edge = (across, original) => {
          let x = n.x + across * nx, y = n.y + across * ny;
          if (n.seat) {
            x = mix(n.seat.x + original * n.seat.nx, x, n.seat.free);
            y = mix(n.seat.y + original * n.seat.ny, y, n.seat.free);
          }
          const overlap = this.naturalPose ? 0 : .016 * (1 - ease(n.k / .22));
          return { x: (x - overlap) * view.w, y: y * view.w };
        };
        bounds.push({ top: edge(above, -this.reference.radius), bottom: edge(below, this.reference.radius),
          s: (i === this.nodes.length - 1 ? this.textureEnd : limit(u - n.nap / this.length * this.textureEnd)) * image.width });
      }
      if (this.textureEnd < .999) {
        const last = bounds[bounds.length - 1], p = this.point(1), extra = (1 - this.textureEnd) * this.length / this.textureEnd * view.w;
        bounds.push({ top: { x: last.top.x + p.tx * extra, y: last.top.y + p.ty * extra },
          bottom: { x: last.bottom.x + p.tx * extra, y: last.bottom.y + p.ty * extra }, s: image.width });
      }
      for (let i = 1; i < bounds.length; i++) {
        const a = bounds[i - 1], b = bounds[i];
        if (this.direct) drawBand(g, image, a, b);
        else {
          triangle(g, image, a.s, b.s, a.top, b.top, b.bottom, true);
          triangle(g, image, a.s, b.s, a.bottom, b.bottom, a.top, false);
        }
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
  };
})();
