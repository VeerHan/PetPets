'use strict';

const ANIMALS = {
  'animal-dog': {
    name: '金毛犬', habitat: 'lodge', mood: '晒着太阳睡着了',
    span: .88, height: .85, level: .53, faceEnd: .30, hand: [.56, .42], breath: .011, tempo: 1.64
  },
  'animal-rabbit': {
    name: '垂耳兔', habitat: 'garden', mood: '蜷成一小团',
    span: .42, height: .54, level: .56, faceEnd: .48, hand: [.58, .38], breath: .008, tempo: 2.9
  },
  'animal-tiger': {
    name: '孟加拉虎', habitat: 'forest', mood: '在树荫下熟睡',
    span: 1.20, height: 1.09, level: .53, faceEnd: .26, hand: [.53, .41], breath: .008, tempo: 1.37
  },
  'animal-tiger-white': {
    species: 'animal-tiger', name: '白孟加拉虎', habitat: 'forest', mood: '伸着前爪打盹',
    span: 1.16, height: 1.05, level: .52, faceEnd: .31, hand: [.54, .39], breath: .008, tempo: 1.37
  },
  'animal-tiger-belly': {
    species: 'animal-tiger', name: '孟加拉虎', habitat: 'forest', mood: '翻出肚皮睡着了',
    span: 1.17, height: 1.07, level: .52, faceEnd: .32, hand: [.52, .47], breath: .010, tempo: 1.37
  },
  'animal-lion': {
    name: '非洲狮', habitat: 'field', mood: '趴在暖暖的草地上',
    span: 1.18, height: 1.10, level: .53, faceEnd: .33, hand: [.47, .41], breath: .009, tempo: 1.24
  },
  'animal-panda': {
    name: '大熊猫', habitat: 'forest', mood: '侧身抱着爪子休息',
    span: .91, height: .98, level: .53, faceEnd: .36, hand: [.54, .38], breath: .013, tempo: 1.3
  },
  'animal-panda-belly': {
    species: 'animal-panda', name: '大熊猫', habitat: 'forest', mood: '懒洋洋地露着肚皮',
    span: .91, height: .98, level: .53, faceEnd: .37, hand: [.54, .45], breath: .014, tempo: 1.3
  },
  'animal-otter': {
    name: '亚洲小爪水獭', habitat: 'forest', mood: '把爪子拢在脸旁',
    span: .70, height: .82, level: .53, faceEnd: .34, hand: [.52, .44], breath: .011, tempo: 1.75
  },
  'animal-red-panda': {
    name: '小熊猫', habitat: 'forest', mood: '在林地打个盹',
    span: .79, height: .95, level: .52, faceEnd: .36, hand: [.50, .32], breath: .012, tempo: 1.55
  },
  'animal-raccoon': {
    name: '浣熊', habitat: 'lodge', mood: '蜷着爪子休息',
    span: .73, height: .91, level: .53, faceEnd: .29, hand: [.49, .37], breath: .010, tempo: 1.9
  }
};

const CAT_NAMES = {
  black: '黑猫', orange: '橘猫', calico: '三花猫', white: '白猫',
  'silver-tabby': '银虎斑', tuxedo: '奶牛猫', tortie: '玳瑁猫',
  blue: '蓝灰猫', brown: '狸花猫', siamese: '暹罗猫', ragdoll: '布偶猫',
  siberian: '西伯利亚猫', forest: '森林长毛猫'
};

const TORSO_ZONES = {
  'animal-dog': [.51, .37, .26, .23],
  'animal-lion': [.55, .34, .24, .22],
  'animal-otter': [.54, .45, .25, .19],
  'animal-panda': [.57, .37, .22, .23],
  'animal-panda-belly': [.53, .49, .22, .20],
  'animal-rabbit': [.66, .48, .23, .32],
  'animal-raccoon': [.55, .38, .19, .20],
  'animal-red-panda': [.55, .34, .19, .20],
  'animal-tiger': [.55, .32, .26, .23],
  'animal-tiger-white': [.55, .38, .23, .21],
  'animal-tiger-belly': [.47, .50, .19, .16],
  'black-belly': [.50, .49, .23, .19],
  'calico-belly': [.49, .47, .22, .18],
  'forest-belly': [.50, .47, .22, .21],
  'orange-belly': [.52, .48, .22, .19]
};

const LOAF_TORSO = [.51, .49, .30, .37];

function torsoZone(key) {
  return TORSO_ZONES[key] ?? LOAF_TORSO;
}

function softTorso(zone, x, y) {
  const [cx, cy, rx, ry] = zone;
  const radius = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  return 1 - smooth(.52, 1, radius);
}

const PAW_EXTENSIONS = {
  'animal-tiger': {
    pivotX: .37, pivotY: .66, minX: .19, maxX: .46, startY: .67, angle: .13
  },
  'animal-panda-belly': {
    pivotX: .625, pivotY: .65, minX: .53, maxX: .97, startY: .67, angle: -.21
  }
};

const HABITATS = {
  lodge: { name: '阳光木屋', file: 'habitats/lodge.webp' },
  forest: { name: '林间苔地', file: 'habitats/forest.webp' },
  field: { name: '金色草原', file: 'habitats/field.webp' },
  garden: { name: '花房长椅', file: 'habitats/garden.webp' },
  cushion: { name: '午后窗台', file: 'window-seat.webp' },
  bamboo: { name: '日光竹庭', file: 'habitats/bamboo.webp', position: 'center top' },
  seaside: { name: '浅浪海湾', file: 'habitats/seaside.webp', position: 'right top' },
  picnic: { name: '草地野餐', file: 'habitats/picnic.webp', position: 'center top' }
};

const SKIN_TONES = [
  { name: '浅色', color: '#f3cbb0' },
  { name: '暖肤色', color: '#dca37e' },
  { name: '小麦色', color: '#ba7d58' },
  { name: '棕色', color: '#925735' },
  { name: '深棕色', color: '#603a27' }
];

const SLEEVES = [
  { name: '奶油白', color: '#ebe1c6' },
  { name: '苔绿', color: '#627453' },
  { name: '南瓜', color: '#ba734e' },
  { name: '靛蓝', color: '#556479' }
];

function outfitFile(base, tone, sleeve) {
  return tone === 1 && sleeve === 0 ? base : 'outfits/' + base.replace('.webp', '-' + tone + '-' + sleeve + '.webp');
}
