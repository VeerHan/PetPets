'use strict';

const effectColors = ['#ff8d93', '#ffd47a', '#41c8a4', '#77baf8', '#c4a3ed'];

function petBurst(stageElement, x, y, reduced) {
  const center = document.createElement('span');
  center.className = 'pet-burst';
  center.setAttribute('aria-hidden', 'true');
  center.style.left = x * 100 + '%';
  center.style.top = y * 100 + '%';
  const count = reduced ? 1 : 6;
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i - 2) * .59;
    const distance = 22 + Math.random() * 24;
    const piece = document.createElement('i');
    const large = i < 3;
    piece.className = large ? 'floating-heart' : 'contact-spark';
    piece.append(gameIcon(large ? 'effect-heart' : 'effect-spark', large ? 14 + (3 - i) * 3 : 8));
    piece.style.setProperty('--dx', Math.cos(angle) * distance + 'px');
    piece.style.setProperty('--dy', Math.sin(angle) * distance - 15 + 'px');
    piece.style.setProperty('--tilt', (i - 2) * 17 + 'deg');
    center.append(piece);
  }
  stageElement.append(center);
  setTimeout(() => center.remove(), reduced ? 280 : 760);
}

class AwardRibbons {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.frame = 0;
    this.pieces = [];
  }

  start(reduced) {
    this.stop();
    if (reduced) return;
    const canvas = this.canvas;
    this.width = canvas.width = canvas.clientWidth;
    this.height = canvas.height = canvas.clientHeight;
    for (let i = 0; i < 102; ++i) {
      const side = i % 2 ? 1 : -1, spin = (Math.random() - .5) * 12;
      this.pieces.push({
        x: this.width * (side > 0 ? .15 : .85),
        y: this.height * (.69 + .23 * Math.random()),
        vx: side * this.width * (.06 + .49 * Math.random()),
        vy: -this.height * (.52 + 1.2 * Math.random()),
        angle: 2 * Math.PI * Math.random(), spin, turn: 7 + Math.random() * 10,
        size: 5 + Math.random() * 7, color: effectColors[i % effectColors.length],
        life: 1.2 + Math.random() * .96, delay: Math.random() * .28
      });
    }
    let last = performance.now();
    const draw = (now) => {
      const dt = Math.min(.045, (now - last) / 1000);
      last = now;
      const g = this.context;
      g.clearRect(0, 0, this.width, this.height);
      this.pieces = this.pieces.filter((p) => p.life > 0);
      for (const p of this.pieces) {
        p.delay -= dt;
        if (p.delay > 0) continue;
        p.life -= dt;
        p.vx *= Math.exp(-.82 * dt);
        p.vy += this.height * 1.08 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.angle);
        g.globalAlpha = Math.max(0, Math.min(1, p.life * 2.6));
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -2, p.size, (Math.cos(p.life * p.turn) + 1.3) * 2.1);
        g.restore();
      }
      this.frame = this.pieces.length ? requestAnimationFrame(draw) : 0;
    };
    this.frame = requestAnimationFrame(draw);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pieces.length = 0;
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
