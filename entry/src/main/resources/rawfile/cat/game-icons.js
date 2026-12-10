'use strict';

const GAME_PROPS = new Set(['shirt', 'map', 'medal', 'dice', 'sound', 'mute', 'info']);
const GAME_GLYPHS = [
  {key:'paw',d:'M7 16c0-2.2 2.8-2.8 3.8-4.3.7-1.1 1.8-1.1 2.5 0C14.2 13.2 17 13.8 17 16c0 2-2.3 2.5-3.7 1.7-.8-.4-1.8-.4-2.6 0C9.3 18.5 7 18 7 16ZM4 9c-.4-1.6.1-3 1.2-3.2 1.1-.3 2.4.8 2.8 2.4.4 1.5-.2 3-1.3 3.2C5.6 11.6 4.4 10.5 4 9Zm4.5-3.5c-.1-1.6.7-3 1.8-3.1s2.1 1.1 2.2 2.7c.1 1.6-.7 3-1.8 3.1-1.1.1-2.1-1.1-2.2-2.7Zm5.1.4c.3-1.6 1.5-2.7 2.6-2.4 1.1.2 1.7 1.7 1.4 3.3-.4 1.6-1.5 2.6-2.6 2.4-1.1-.2-1.8-1.7-1.4-3.3Zm4.4 4c.7-1.5 2-2.3 3-1.7 1 .5 1.2 2 .5 3.4-.7 1.4-2 2.1-3 1.6-1-.5-1.2-2-.5-3.3Z',fill:true},
  {key:'close',d:'M6 6l12 12m0-12L6 18'},
  {key:'effect-heart',d:'M12 21 4.5 14C-.6 9 6.3 2 12 7.5 17.7 2 24.6 9 19.5 14Z',fill:true},
  {key:'effect-spark',d:'M12 0q2 9 12 12-10 2-12 12Q10 14 0 12 10 9 12 0Z',fill:true}
];

function gameIcon(name, size = 22) {
  if (GAME_PROPS.has(name)) {
    const isSound = name === 'sound' || name === 'mute';
    const prop = document.createElement('span');
    prop.className = 'icon prop-icon' + (isSound ? ' sound-icon' : '') + (name === 'mute' ? ' muted' : '');
    const art = new Image();
    art.src = 'game-art/' + (isSound ? 'speaker' : name) + '.webp';
    art.alt = '';
    prop.append(art);
    if (isSound) {
      const indicator = document.createElement('canvas');
      indicator.width = 36;
      indicator.height = 70;
      indicator.className = 'sound-state';
      const brush = indicator.getContext('2d');
      const muted = name === 'mute';
      brush.strokeStyle = muted ? '#984f47' : '#305d4c';
      brush.lineWidth = 7;
      brush.lineCap = 'round';
      brush.stroke(new Path2D(muted ? 'M8 24L29 46M29 24L8 46' : 'M6 23Q18 35 6 47M18 11Q38 35 18 59'));
      prop.append(indicator);
    }
    prop.style.width = prop.style.height = size + 'px';
    prop.setAttribute('aria-hidden', 'true');
    return prop;
  }
  const drawing = GAME_GLYPHS.find((glyph) => glyph.key === name);
  const canvas = document.createElement('canvas');
  canvas.className = 'icon';
  canvas.width = canvas.height = 60;
  canvas.style.width = canvas.style.height = size + 'px';
  canvas.setAttribute('aria-hidden', 'true');
  const brush = canvas.getContext('2d');
  brush.scale(2.5, 2.5);
  brush.fillStyle = brush.strokeStyle =
    name === 'effect-heart' ? '#ff788a' : name === 'effect-spark' ? '#fff0a1' :
      name === 'paw' ? '#714627' : '#28665b';
  brush.lineCap = brush.lineJoin = 'round';
  brush.lineWidth = 1.9;
  const path = new Path2D(drawing.d);
  if (drawing.fill) brush.fill(path);
  else brush.stroke(path);
  return canvas;
}
