'use strict';

const PET_VOICE_SECONDS = {
  cat: .76,
  'animal-dog': .63,
  'animal-rabbit': .46,
  'animal-lion': .98,
  'animal-tiger': .74,
  'animal-panda': .79,
  'animal-otter': .52,
  'animal-red-panda': .68,
  'animal-raccoon': .61
};

class PetSounds {
  constructor() {
    this.last = null;
    this.lastAt = -Infinity;
    this.browserSounds = new Set();
  }

  play(kind, animal) {
    let name = kind;
    if (kind === 'pet') {
      name = Object.hasOwn(PET_VOICE_SECONDS, animal) ? animal : 'cat';
      const now = performance.now() / 1000;
      if (this.last === name && now - this.lastAt < PET_VOICE_SECONDS[name] * .82) return;
      this.last = name;
      this.lastAt = now;
    }
    if (window.petGameBridge) {
      window.petGameBridge.playSound(name);
    } else if (location.protocol !== 'resource:') {
      const clip = new Audio('sounds/' + name + '.wav');
      this.browserSounds.add(clip);
      clip.addEventListener('ended', () => this.browserSounds.delete(clip), { once: true });
      void clip.play().catch(() => this.browserSounds.delete(clip));
    }
  }

  silence() {
    if (window.petGameBridge) {
      window.petGameBridge.stopSound();
    }
    for (const clip of this.browserSounds) clip.pause();
    this.browserSounds.clear();
  }
}
