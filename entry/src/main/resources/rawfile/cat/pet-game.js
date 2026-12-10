'use strict';

(() => {
  const element = (id) => document.getElementById(id);
  const shade = element('shade');
  const panelView = shade.querySelector('.panel');
  const panelBody = element('panel-body');
  const medalInspect = element('medal-inspect');
  const inspectView = medalInspect.querySelector('.panel');
  const catSpecies = 'cat';
  const catKeys = Object.keys(CAT_TAILS);
  const otherAnimalKeys = Object.keys(ANIMALS);
  const animalKeys = [...catKeys, ...otherAnimalKeys];
  const coatName = (key) => ANIMALS[key]?.species ?? key.replace(/-belly$/, '');
  const bondKeys = [...new Set(animalKeys.map(coatName))];
  const animalName = (key) => ANIMALS[key]?.name ?? CAT_NAMES[coatName(key)];
  const speciesOf = (key) => ANIMALS[key] ? coatName(key) : catSpecies;
  const species = [catSpecies, ...new Set(otherAnimalKeys.map(speciesOf))];
  const homeOf = (key) => ANIMALS[key]?.habitat ?? 'cushion';
  const random = (list) => list[Math.floor(Math.random() * list.length)];

  function pickEncounter(nearby) {
    const excluded = nearby.slice(0, 2).map(speciesOf);
    const kind = random(species.filter((id) => !excluded.includes(id)));
    const belly = Math.random() < .24;
    if (kind !== catSpecies) {
      const poses = otherAnimalKeys.filter((id) => speciesOf(id) === kind);
      const pool = poses.filter((id) => id.endsWith('-belly') === belly);
      return random(pool.length ? pool : poses);
    }
    const recentCats = nearby.filter((id) => !!CAT_TAILS[id]).map(coatName);
    const pool = catKeys.filter((id) => id.endsWith('-belly') === belly && !recentCats.includes(coatName(id)));
    return random(pool.length ? pool : catKeys);
  }

  const playMedals = [...new Set([...PET_MEDALS, ...JOURNEY_MEDALS])];
  const achievements = [...playMedals, ...VISIT_MEDALS];
  const medalsById = new Map(achievements.map((item) => [item.id, item]));
  const panels = {
    dress: ['装扮', 'shirt'],
    places: ['场景', 'map'],
    medals: ['勋章墙', 'medal'],
    about: ['关于', 'info']
  };
  const storeKey = 'petGameProgressV1';
  const habitatLoads = new Map();
  const bounded = (value, max, fallback) => Number.isInteger(value) && value >= 0 && value <= max ? value : fallback;
  const validList = (list, allowed) => Array.isArray(list) ? [...new Set(list.filter((id) => allowed.includes(id)))] : [];
  const soundPlayer = new PetSounds();
  const award = element('award');
  const ribbons = new AwardRibbons(element('ribbons'));
  let state, opener, awardFocus, inspectedTile;
  let active = true, started = false, panel = '', manifestVersion = '', manifestBuild = 0;
  let unlocked = new Set();
  let awards = [];
  let lastEffect = -Infinity;

  function restore(serialized) {
    let data;
    try { data = JSON.parse(serialized); } catch {}
    data = data && typeof data === 'object' ? data : {};
    const animal = animalKeys.includes(data.animal) ? data.animal : pickEncounter([]);
    const place = Object.hasOwn(HABITATS, data.place) ? data.place : homeOf(animal);
    const bonds = restoreBonds(data.bonds, bondKeys);
    const medals = validList(data.medals, achievements.map((item) => item.id));
    const restored = {
      animal,
      place,
      skin: bounded(data.skin, SKIN_TONES.length - 1, 1),
      sleeve: bounded(data.sleeve, SLEEVES.length - 1, 0),
      sound: data.sound !== false,
      sceneStrokes: Object.fromEntries(Object.keys(HABITATS).map((place) =>
        [place, bounded(data.sceneStrokes?.[place], SCENE_STROKES, 0)])),
      strokes: bounded(data.strokes, 1000000, 0),
      bonds,
      calendar: restoreDays(data.calendar),
      visits: restoreVisits(data.visits),
      medals,
      medalsUnread: medals.length > 0 && data.medalsUnread === true,
      bellyStrokes: bounded(data.bellyStrokes, BELLY_STROKES, 0)
    };
    const summary = dailySummary(restored.calendar);
    for (const medal of achievements) {
      if (!medals.includes(medal.id) && medal.progress(restored, summary) >= medal.max) {
        medals.push(medal.id);
        restored.medalsUnread = true;
      }
    }
    return restored;
  }

  function save() {
    if (!started) return;
    const serialized = JSON.stringify(state);
    if (window.petGameBridge) {
      window.petGameBridge.saveProgress(serialized);
    } else {
      try { localStorage.setItem(storeKey, serialized); } catch {}
    }
  }

  function sound(kind) {
    if (state?.sound && active) soundPlayer.play(kind, speciesOf(state.animal));
  }

  function updateSoundButton() {
    const button = element('sound');
    button.setAttribute('aria-pressed', String(state.sound));
    button.setAttribute('aria-label', state.sound ? '关闭音效' : '开启音效');
    button.replaceChildren(gameIcon(state.sound ? 'sound' : 'mute'));
  }

  function emblem(medal, earned = true) {
    const badge = new Image();
    badge.className = earned ? 'emblem' : 'emblem is-locked';
    badge.alt = '';
    badge.src = 'medal-art/' + medal.id + '.webp';
    return badge;
  }

  function showAward(earned) {
    if (award.hidden || award.classList.contains('is-closing')) {
      awardFocus = document.activeElement;
      awards = [];
    }
    awards.push(...earned);
    const first = awards[0];
    element('award-medals').replaceChildren(...awards.slice(0, 3).map((medal) => emblem(medal)));
    element('award-title').textContent = awards.length === 1 ? first.name : '获得 ' + awards.length + ' 枚勋章';
    element('award-detail').textContent = awards.length === 1 ? first.task : awards.map((item) => item.name).join(' · ');
    award.classList.remove('is-closing');
    award.hidden = false;
    syncModal();
    ribbons.start(reducedMotion.matches);
    element('award-close').focus();
    sound('medal');
  }

  function updateMedalDot() {
    const dot = element('medal-dot');
    const unread = state.medalsUnread;
    dot.hidden = !unread;
    dot.parentElement.setAttribute('aria-label', unread ? '勋章，有新勋章' : '勋章');
  }

  function updateAchievements(candidates, summary = dailySummary(state.calendar)) {
    const latest = candidates.filter((item) => !unlocked.has(item.id) && item.progress(state, summary) >= item.max);
    if (!latest.length) return 0;
    latest.forEach((item) => unlocked.add(item.id));
    state.medals = [...unlocked];
    state.medalsUnread = true;
    updateMedalDot();
    save();
    showAward(latest);
    return latest.length;
  }

  function recordVisit() {
    if (countVisit(state.visits) && !updateAchievements(VISIT_MEDALS)) save();
  }

  function recordStroke(x, y) {
    if (!award.hidden || panel) return;
    const key = coatName(state.animal);
    const today = dayNumber();
    window.petScene.petted();
    countBond(state.bonds, key, today);
    state.sceneStrokes[state.place] = Math.min(SCENE_STROKES, state.sceneStrokes[state.place] + 1);
    if (CAT_TAILS[state.animal] && state.animal.endsWith('-belly')) state.bellyStrokes = Math.min(BELLY_STROKES, state.bellyStrokes + 1);
    state.strokes = Math.min(1000000, state.strokes + 1);
    const now = performance.now();
    if (now - lastEffect > 260) {
      lastEffect = now;
      petBurst(element('stage'), x, y, reducedMotion.matches);
    }
    sound('pet');
    const summary = countToday(state.calendar, today);
    if (!updateAchievements(playMedals, summary)) save();
  }

  const habitatAlternatives = {
    cat: ['picnic'], 'animal-dog': ['picnic', 'seaside'], 'animal-rabbit': ['picnic'],
    'animal-panda': ['bamboo'], 'animal-red-panda': ['bamboo'],
    'animal-otter': ['seaside'], 'animal-raccoon': ['bamboo']
  };

  function loadHabitat(file) {
    if (!habitatLoads.has(file)) {
      const image = new Image();
      image.src = file;
      habitatLoads.set(file, image.decode().catch((error) => {
        habitatLoads.delete(file);
        throw error;
      }));
    }
    return habitatLoads.get(file);
  }

  function paintHabitat(page) {
    const habitat = HABITATS[state.place];
    const css = 'url("' + habitat.file + '")';
    if (page.style.backgroundImage === css) return;
    page.style.backgroundImage = css;
    page.style.backgroundPosition = habitat.position ?? 'center';
  }

  function didEncounter(key, reason, place = state.place) {
    if (state.animal !== key) element('stage').querySelectorAll('.pet-burst').forEach((heart) => heart.remove());
    state.animal = key;
    state.place = place;
    paintHabitat(element('habitat'));
    const stage = element('stage');
    const pose = key.endsWith('-belly') ? '，仰躺' : '';
    stage.setAttribute('aria-label', animalName(key) + pose + '，' + HABITATS[state.place].name + '。单指抚摸，双指缩放。空格也可以抚摸。');
    stage.setAttribute('aria-keyshortcuts', 'Space T');
    if (reason === 'turn' || reason === 'dice' || reason === 'place') sound('turn');
    save();
  }

  function applyOutfit() {
    window.petScene.dress(state.skin, state.sleeve);
    const preview = panelBody.querySelector('.preview .hand img');
    if (preview) preview.src = outfitFile('hand-open.webp', state.skin, state.sleeve);
  }

  function renderDress() {
    const swatches = SKIN_TONES.map((tone, i) =>
      '<button title="' + tone.name + '" aria-label="' + tone.name + '" aria-pressed="' + (i === state.skin) +
      '" class="sample" data-skin="' + i + '"></button>').join('');
    const clothes = SLEEVES.map((sleeve, i) => '<button aria-pressed="' + (i === state.sleeve) +
      '" class="material" data-sleeve="' + i + '"><i></i>' + sleeve.name + '</button>').join('');
    panelBody.innerHTML = '<div class="custom-grid"><div class="preview"><div class="preview-art"></div>' +
      '<div class="hand"><img alt=""></div></div>' +
      '<div class="dress-options"><section class="group"><h3>手部肤色</h3><div class="samples">' + swatches +
      '</div></section><section class="group"><h3>衣袖</h3><div class="sleeves">' + clothes + '</div></section></div></div>';
    const preview = panelBody.querySelector('.preview-art');
    const habitat = HABITATS[state.place];
    preview.style.backgroundImage = 'url("' + habitat.file + '")';
    preview.style.backgroundPosition = habitat.position ?? 'center';
    panelBody.querySelectorAll('[data-skin]').forEach((button, index) => {
      button.style.setProperty('--swatch', SKIN_TONES[index].color);
    });
    panelBody.querySelectorAll('[data-sleeve]').forEach((button, index) => {
      button.style.setProperty('--swatch', SLEEVES[index].color);
    });
    applyOutfit();
  }

  function renderHabitats() {
    panelBody.innerHTML = '<div class="place-grid" aria-label="场景列表"></div>';
    const grid = panelBody.firstElementChild;
    for (const [id, habitat] of Object.entries(HABITATS)) {
      const button = document.createElement('button');
      button.className = 'place';
      button.dataset.habitat = id;
      button.setAttribute('aria-pressed', String(id === state.place));
      button.style.backgroundImage = 'url("' + habitat.file + '")';
      button.style.backgroundPosition = habitat.position ?? 'center';
      const label = document.createElement('span');
      label.textContent = habitat.name;
      button.append(label);
      grid.append(button);
    }

  }

  function renderMedals() {
    const acquired = [...state.medals].reverse().map((id) => medalsById.get(id));
    panelBody.innerHTML = '<p class="medal-count">已获得 ' + acquired.length + ' / ' +
      achievements.length + '</p><div class="medals"></div>';
    const grid = panelBody.lastElementChild;
    const medals = [...acquired, ...achievements.filter((medal) => !unlocked.has(medal.id))];
    for (const medal of medals) {
      const earned = unlocked.has(medal.id);
      const tile = document.createElement('button');
      tile.className = 'medal-card' + (earned ? '' : ' locked');
      tile.dataset.medal = medal.id;
      tile.setAttribute('aria-label', medal.name + (earned ? '，已获得' : '，待解锁'));
      const name = document.createElement('span');
      name.textContent = medal.name;
      tile.append(emblem(medal, earned), name);
      grid.append(tile);
    }
  }

  function renderMedalInspect() {
    const medal = medalsById.get(inspectedTile.dataset.medal);
    const earned = unlocked.has(medal.id);
    const progress = earned ? medal.max : Math.min(medal.max, medal.progress(state, dailySummary(state.calendar)));
    element('inspect-emblem').replaceChildren(emblem(medal, earned));
    element('inspect-title').textContent = medal.name;
    element('inspect-condition').textContent = medal.task;
    element('inspect-progress-label').textContent = earned ? '已获得' : progress + ' / ' + medal.max;
    element('inspect-progress').max = medal.max;
    element('inspect-progress').value = progress;
  }

  function openMedalInspect(button) {
    if (!medalInspect.hidden) return;
    inspectedTile = button;
    renderMedalInspect();
    panelView.inert = true;
    medalInspect.hidden = false;
    inspectView.focus({ preventScroll: true });
    sound('button');
  }

  function closeMedalInspect() {
    if (medalInspect.hidden) return false;
    dismiss(medalInspect, () => {
      panelView.inert = false;
      if (award.hidden) inspectedTile?.focus({ preventScroll: true });
      inspectedTile = null;
    });
    return true;
  }

  function dismissTopPanel() {
    if (award.hidden && closeMedalInspect()) return true;
    return closePanel();
  }

  function renderAbout() {
    panelBody.innerHTML = `
      <div class="about-card"><img src="game-art/launcher.webp" alt=""><div><h3>摸摸小动物</h3><dl><dt>版本</dt><dd id="about-version"></dd></dl></div></div>`;
    element('about-version').textContent = manifestVersion ? manifestVersion + (manifestBuild > 0 ? '（' + manifestBuild + '）' : '') : '开发预览';
  }

  function renderPanel() {
    const [title, icon] = panels[panel];
    panelView.dataset.kind = panel;
    element('panel-title').textContent = title;
    element('panel-icon').replaceChildren(gameIcon(icon, 29));
    if (panel === 'dress') renderDress();
    else if (panel === 'places') renderHabitats();
    else if (panel === 'medals') renderMedals();
    else if (panel === 'about') renderAbout();
  }

  function openPanel(kind, button) {
    if (!started || panel || !award.hidden || !element('loading').hidden) return;
    opener = button;
    panel = kind;
    renderPanel();
    shade.hidden = false;
    syncModal();
    panelBody.scrollTop = 0;
    if (kind === 'places') {
      panelBody.querySelector('.place[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    panelView.focus({ preventScroll: true });
    sound('button');
  }

  function syncModal() {
    const open = !shade.hidden || !award.hidden;
    window.petScene.modal(open);
    window.petGameBridge?.setMenuOpen(open);
  }

  function dismiss(overlay, dismissed) {
    if (overlay.classList.contains('is-closing')) return;
    const card = overlay.querySelector('.panel, .award-card');
    const style = getComputedStyle(card);
    overlay.style.setProperty('--closing-card-opacity', style.opacity);
    overlay.style.setProperty('--closing-card-transform', style.transform);
    overlay.style.setProperty('--closing-shade-opacity', getComputedStyle(overlay).opacity);
    overlay.classList.add('is-closing');
    const finish = () => {
      if (!overlay.classList.contains('is-closing')) return;
      overlay.hidden = true;
      overlay.classList.remove('is-closing');
      dismissed();
    };
    const animation = reducedMotion.matches ? null :
      overlay.getAnimations().find((item) => item.animationName === 'overlay-out');
    if (animation) animation.finished.then(finish, finish);
    else finish();
  }

  function closePanel() {
    if (!award.hidden) {
      ribbons.stop();
      dismiss(award, () => {
        awards = [];
        syncModal();
        if (!medalInspect.hidden) renderMedalInspect();
        else if (panel === 'medals') renderMedals();
        if (awardFocus?.isConnected) awardFocus.focus({ preventScroll: true });
        else if (!medalInspect.hidden) inspectView.focus({ preventScroll: true });
        else if (panel) element('close').focus();
        else element('stage').focus({ preventScroll: true });
      });
      return true;
    }
    if (!panel) return false;
    dismiss(shade, () => {
      if (panel === 'medals' && state.medalsUnread) {
        state.medalsUnread = false;
        updateMedalDot();
        save();
      }
      panel = '';
      syncModal();
      if (award.hidden) opener?.focus({ preventScroll: true });
    });
    return true;
  }

  panelBody.addEventListener('click', (event) => {
    if (shade.classList.contains('is-closing')) return;
    const button = event.target.closest('button');
    if (!button) return;
    for (const key of ['skin', 'sleeve']) {
      if (button.dataset[key] === undefined) continue;
      state[key] = Number(button.dataset[key]);
      panelBody.querySelectorAll('[data-' + key + ']').forEach((option) => option.setAttribute('aria-pressed', String(option === button)));
      applyOutfit();
      save();
      sound('button');
      return;
    }
    if (button.dataset.habitat) {
      const place = button.dataset.habitat;
      if (place === state.place) return;
      didEncounter(state.animal, 'place', place);
      for (const option of panelBody.querySelectorAll('.place')) {
        option.setAttribute('aria-pressed', String(option === button));
      }
    } else if (button.dataset.medal) {
      openMedalInspect(button);
    }
  });

  document.querySelectorAll('[data-icon]').forEach((node) => {
    node.append(gameIcon(node.dataset.icon));
  });
  document.querySelectorAll('[data-panel]').forEach((button) => {
    button.addEventListener('click', () => openPanel(button.dataset.panel, button));
  });
  element('close').addEventListener('click', closePanel);
  element('award-close').addEventListener('click', closePanel);
  element('inspect-close').addEventListener('click', closeMedalInspect);
  medalInspect.addEventListener('click', (event) => { if (event.target === medalInspect) closeMedalInspect(); });
  shade.addEventListener('click', (event) => { if (event.target === shade) closePanel(); });
  element('meet').addEventListener('pointerdown', () => element('meet').setAttribute('data-pointer-focus', ''));
  element('meet').addEventListener('click', () => {
    if (!started || !state) return;
    if (window.petScene.meet() && !reducedMotion.matches) {
      element('meet').querySelector('.icon').animate([
        { transform: 'rotate(-16deg) scale(.9)' },
        { transform: 'rotate(22deg) scale(1.12)', offset: .5 },
        { transform: 'rotate(0) scale(1)' }
      ], { duration: 360, easing: 'ease-out' });
    }
  });
  element('sound').addEventListener('click', () => {
    if (!state) return;
    state.sound = !state.sound;
    if (state.sound) sound('button');
    else soundPlayer.silence();
    updateSoundButton();
    save();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') element('meet').removeAttribute('data-pointer-focus');
    if (!panel && award.hidden) return;
    if (event.key === 'Escape') {
      dismissTopPanel();
      event.preventDefault();
    } else if (event.key === 'Tab') {
      const layers = [award, medalInspect, shade];
      const holder = layers.find((layer) => !layer.hidden);
      const dialog = holder.querySelector('.panel');
      const items = Array.from(holder.querySelectorAll('button:not(:disabled), input, summary'))
        .filter((item) => item.getClientRects().length && getComputedStyle(item).visibility === 'visible');
      if (event.shiftKey && (document.activeElement === items[0] || document.activeElement === dialog)) {
        items.at(-1).focus();
        event.preventDefault();
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        items[0].focus();
        event.preventDefault();
      }
    }
  });

  function setForeground(visible) {
    active = visible;
    window.petScene.foreground(visible);
    if (!active) {
      soundPlayer.silence();
      ribbons.stop();
    } else if (started) {
      recordVisit();
      if (panel === 'medals' && award.hidden) {
        if (!medalInspect.hidden) renderMedalInspect();
        else {
          const scroll = panelBody.scrollTop;
          renderMedals();
          panelBody.scrollTop = scroll;
        }
      }
    }
  }

  window.petGame = Object.freeze({
    start(visible, serialized, _legacySize, _legacyThickness, version = '', build = 0) {
      setForeground(visible);
      if (started) return true;
      state = restore(serialized);
      unlocked = new Set(state.medals);
      manifestVersion = version;
      manifestBuild = build;
      started = true;
      updateSoundButton();
      updateMedalDot();
      applyOutfit();
      window.petScene.open(state.animal, loadHabitat(HABITATS[state.place].file));
      for (const habitat of Object.values(HABITATS)) loadHabitat(habitat.file).catch(() => {});
      if (active) recordVisit();
      return true;
    },
    foreground: setForeground,
    closePanel: dismissTopPanel,
    pickEncounter,
    recordStroke,
    didEncounter,
    async prepareHabitat(key) {
      const choices = [homeOf(key), ...(habitatAlternatives[speciesOf(key)] ?? [])]
        .filter((id) => HABITATS[id]);
      const different = choices.filter((id) => id !== state.place);
      const place = random(different.length ? different : choices);
      await loadHabitat(HABITATS[place].file);
      return place;
    }
  });

  if (location.protocol !== 'resource:' && !window.petGameBridge) {
    let saved = '';
    try { saved = localStorage.getItem(storeKey) ?? ''; } catch {}
    window.petGame.start(true, saved);
  }
})();
