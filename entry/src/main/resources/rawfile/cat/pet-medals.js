'use strict';

const DAILY_STROKES = 24;
const ACTIVE_DAY_STROKES = 6;
const SCENE_STROKES = 6;
const BELLY_STROKES = 12;
const BOND_STROKES = 3;
const BOND_MAX_DAYS = 30;
const dayNumber = (now = new Date()) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;

function restoreVisits(data) {
  if (!Number.isInteger(data?.last) || !Number.isInteger(data.run) || !Number.isInteger(data.best) ||
      data.last < 0 || data.last >= 100000 || data.run < 1 || data.run > data.best || data.best > 100000) {
    return { last: -1, run: 0, best: 0 };
  }
  return { last: data.last, run: data.run, best: data.best };
}

function countVisit(visits, today = dayNumber()) {
  if (today <= visits.last) return false;
  visits.run = visits.last === today - 1 ? visits.run + 1 : 1;
  visits.last = today;
  visits.best = Math.max(visits.best, visits.run);
  return true;
}

function restoreBonds(data, animalKeys) {
  const bonds = {};
  for (const key of animalKeys) {
    const item = data?.[key];
    if (!item || !Number.isInteger(item.days) || item.days < 0 || item.days > BOND_MAX_DAYS ||
        !Number.isInteger(item.lastDay) || item.lastDay < 0 || item.lastDay >= 100000 ||
        !Number.isInteger(item.touches) || item.touches < 1 || item.touches > BOND_STROKES ||
        (item.touches === BOND_STROKES && item.days === 0)) continue;
    bonds[key] = { days: item.days, lastDay: item.lastDay, touches: item.touches };
  }
  return bonds;
}

function countBond(bonds, key, today) {
  const bond = bonds[key] ?? (bonds[key] = { days: 0, lastDay: today, touches: 0 });
  if (today < bond.lastDay || bond.days === BOND_MAX_DAYS) return;
  if (bond.lastDay !== today) {
    bond.lastDay = today;
    bond.touches = 0;
  }
  if (bond.touches === BOND_STROKES) return;
  bond.touches++;
  if (bond.touches === BOND_STROKES) bond.days++;
}

function restoreDays(data) {
  const stored = new Map();
  for (const entry of Array.isArray(data?.days) ? data.days : []) {
    if (!Array.isArray(entry)) continue;
    const [day, count] = entry;
    if (Number.isInteger(day) && day >= 0 && day < 100000 && Number.isInteger(count) && count > 0 && count <= 50) {
      stored.set(day, Math.max(stored.get(day) ?? 0, count));
    }
  }
  const count = (value) => Number.isInteger(value) ? Math.max(0, Math.min(value, 100000)) : 0;
  const calendar = { days: [...stored].sort((a, b) => a[0] - b[0]),
    earlierDays: count(data?.earlierDays), earlierGoals: count(data?.earlierGoals), best: count(data?.best) };
  trimDays(calendar);
  return calendar;
}

function trimDays(calendar) {
  if (calendar.days.length <= 366) return;
  const archived = calendar.days.splice(0, calendar.days.length - 366);
  calendar.earlierDays += archived.filter((row) => row[1] >= ACTIVE_DAY_STROKES).length;
  calendar.earlierGoals += archived.filter((row) => row[1] >= DAILY_STROKES).length;
}

function dailySummary(calendar, today = dayNumber()) {
  const dates = new Map(calendar.days);
  const played = (day) => (dates.get(day) ?? 0) >= ACTIVE_DAY_STROKES;
  let streak = 0, week = 0;
  let day = played(today) ? today : today - 1;
  while (played(day--)) streak++;
  for (let ago = 0; ago < 7; ago++) if (played(today - ago)) week++;
  return {
    today: dates.get(today) ?? 0, streak, week,
    best: Math.max(calendar.best, streak),
    days: calendar.earlierDays + calendar.days.filter((row) => row[1] >= ACTIVE_DAY_STROKES).length,
    goals: calendar.earlierGoals + calendar.days.filter((row) => row[1] >= DAILY_STROKES).length
  };
}

function countToday(calendar, today = dayNumber()) {
  const previous = calendar.days.find((row) => row[0] === today);
  if (previous) previous[1] = Math.min(50, previous[1] + 1);
  else {
    calendar.days.push([today, 1]);
    calendar.days.sort((a, b) => a[0] - b[0]);
    trimDays(calendar);
  }
  const summary = dailySummary(calendar, today);
  calendar.best = summary.best;
  return summary;
}

const PET_MEDALS = [
  ['daily-start', 'daily', '常来陪伴', '累计 2 天，每天抚摸满 6 次', 'paw', 2, (_s, d) => d.days],
  ['daily-goal', 'daily', '首次打卡', '任意一天抚摸满 24 次', 'spark', 1, (_s, d) => d.goals],
  ['daily-3', 'daily', '三日相伴', '累计抚摸 3 天', 'heart', 3, (_s, d) => d.days],
  ['daily-7', 'daily', '一周之约', '累计抚摸 7 天', 'heart', 7, (_s, d) => d.days],
  ['daily-14', 'daily', '两周伙伴', '累计抚摸 14 天', 'paw', 14, (_s, d) => d.days],
  ['daily-30', 'daily', '一个月的陪伴', '累计抚摸 30 天', 'medal', 30, (_s, d) => d.days],
  ['streak-3', 'daily', '天天来看看', '连续抚摸 3 天', 'spark', 3, (_s, d) => d.best],
  ['streak-7', 'daily', '七日不断', '连续抚摸 7 天', 'spark', 7, (_s, d) => d.best],
  ['streak-14', 'daily', '半月不缺席', '连续抚摸 14 天', 'medal', 14, (_s, d) => d.best],
  ['goal-7', 'daily', '一周打卡册', '累计 7 天完成每日目标', 'map', 7, (_s, d) => d.goals],
  ['goal-30', 'daily', '满满打卡册', '累计 30 天完成每日目标', 'medal', 30, (_s, d) => d.goals],
  ['seen-3', 'explore', '毛茸茸朋友', '分别陪伴 3 种动物满 1 天', 'friends', 3, (s) => companionKinds(s.bonds, 1)],
  ['seen-5', 'explore', '动物见面会', '分别陪伴 5 种动物满 1 天', 'friends', 5, (s) => companionKinds(s.bonds, 1)],
  ['places-3', 'explore', '四处走走', '在 3 个场景各抚摸满 6 次', 'map', 3, (s) => completedScenes(s.sceneStrokes)],
  ['places-5', 'explore', '走遍五景', '在全部 5 个场景各抚摸满 6 次', 'map', 5, (s) => completedScenes(s.sceneStrokes)],
  ['big-cats', 'explore', '大猫朋友', '分别陪伴狮子和老虎满 2 天', 'claw', 2, (s) => ['animal-lion', 'animal-tiger'].filter((id) => (s.bonds[id]?.days ?? 0) >= 2).length],
  ['belly', 'explore', '遇见小肚皮', '累计抚摸仰躺的猫满 12 次', 'paw', BELLY_STROKES, (s) => s.bellyStrokes],
  ['all-petted', 'explore', '毛绒朋友圈', '分别陪伴 5 种动物满 2 天', 'spark', 5, (s) => companionKinds(s.bonds, 2)],
  ['first-touch', 'bond', '初次伸手', '累计抚摸 12 次', 'paw', 12, (s) => s.strokes],
  ['bond-week', 'bond', '熟悉的爪印', '累计陪伴同一只动物 7 天', 'paw', 7, (s) => Math.max(0, ...Object.values(s.bonds).map((bond) => bond.days))],
  ['full-trust', 'bond', '它喜欢你', '累计陪伴同一只动物 30 天', 'heart', BOND_MAX_DAYS, (s) => Math.max(0, ...Object.values(s.bonds).map((bond) => bond.days))],
  ['touch-20', 'bond', '熟练的手', '累计抚摸 20 次', 'paw', 20, (s) => s.strokes],
  ['touch-80', 'bond', '毛茸茸日常', '累计抚摸 80 次', 'heart', 80, (s) => s.strokes],
  ['touch-250', 'bond', '抚摸大师', '累计抚摸 250 次', 'medal', 250, (s) => s.strokes],
  ['bond-3', 'bond', '三位亲密伙伴', '与 3 种动物成为亲密伙伴', 'friends', 3, (s) => companionKinds(s.bonds, BOND_MAX_DAYS)],
  ['bond-5', 'bond', '五位亲密伙伴', '与 5 种动物成为亲密伙伴', 'medal', 5, (s) => companionKinds(s.bonds, BOND_MAX_DAYS)]
].map(([id, group, name, task, icon, max, progress]) => ({
  id, group, name, task, icon, max, progress
}));

const VISIT_MEDALS = [
  [3, '三天有约', 'paw'],
  [7, '一周相见', 'spark'],
  [14, '两周见面礼', 'map'],
  [30, '整月相伴', 'heart'],
  [60, '老朋友', 'medal']
].map(([max, name, icon]) => ({
  id: 'visit-' + max, group: 'daily', name, task: '连续打开 App ' + max + ' 天', icon, max,
  progress: (state) => state.visits.best
}));

const JOURNEY_MEDALS = [
  ...['bond-week', 'full-trust'].map((id) => PET_MEDALS.find((medal) => medal.id === id)),
  { id: 'journey-4', group: 'explore', name: '四位小伙伴', task: '分别陪伴 4 种动物满 3 天',
    icon: 'friends', max: 4, progress: (state) => companionKinds(state.bonds, 3) },
  { id: 'journey-all', group: 'explore', name: '毛绒大家庭', task: '分别陪伴 8 种动物满 3 天',
    icon: 'spark', max: 8, progress: (state) => companionKinds(state.bonds, 3) }
];

function companionKinds(bonds, days) {
  return new Set(Object.keys(bonds).filter((id) => bonds[id].days >= days)
    .map((id) => ANIMALS[id] ? id : 'cat')).size;
}

function completedScenes(strokes) {
  return Object.values(strokes).filter((count) => count >= SCENE_STROKES).length;
}
