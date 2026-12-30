// ルールだけ（描画なし）。ブラウザと自動対戦の両方から使う
(() => {
// 縦画面。敵は上のほうにいて、高く撃ち上げる
let W = 270; // 戦場の幅。面ごとに変わる
const H = 360, WATER = 340, ROCK = 330, G = 130, VMAX = 250, DT = 1 / 60, WINDK = 6;
const FUEL = 46, EPOW = 1.3;

const KIND = {
  blast: { r: 21, R: 30, d: 40 }, two: { r: 16, R: 23, d: 20 }, hop: { r: 17, R: 24, d: 24 },
  drill: { r: 23, R: 32, d: 58 }, iron: { r: 5, R: 15, d: 60 }, roll: { r: 23, R: 32, d: 58 },
  ice: { r: 7, R: 34, d: 14 }, scat: { r: 13, R: 21, d: 24 }, kid: { r: 12, R: 20, d: 20 },
  mound: { r: 18, R: 0, d: 0 }, mirror: { r: 0, R: 0, d: 0 },
  eball: { r: 18, R: 28, d: 24 }, eroll: { r: 18, R: 26, d: 22 }, escat: { r: 8, R: 16, d: 11 }, big: { r: 34, R: 48, d: 58 },
};
// 自分の弾。cd = 使ったあと休むラウンド数。desc は Lv1〜3
const BALLS = [
  { id: 'blast', name: 'ばくだん', cd: 0, desc: ['当たると爆発。いつでも撃てる', '小さい弾が、もう1発続く', '爆発したあと、はねてもう一度'] },
  { id: 'drill', name: 'ドリル', cd: 2, desc: ['土も積み木も掘り進んで、中で爆発', '敵をつらぬいて、まだ進む', '休みが1つ短く、爆発も大きい'] },
  { id: 'iron', name: 'てっきゅう', cd: 2, desc: ['重い玉。積み木をなぎ倒し、敵を突き飛ばす', 'はねて、もう一度ぶつかる', '落ちると地ひびき。敵みんなに効く'] },
  { id: 'roll', name: 'ころころ', cd: 1, desc: ['地面をころがり、敵の足もとで爆発', '当たっても、次の敵までころがる', '当てた敵が2ラウンドもえる'] },
  { id: 'ice', name: 'こおり', cd: 3, desc: ['当てた敵は2回休む（ボスは1回）', 'こおる範囲が広い', 'こおっている敵は、傷が2倍'] },
  { id: 'scat', name: 'ちらばり', cd: 2, desc: ['タップで5つに分かれる', '7つに分かれる', '当てた敵が2ラウンドもえる'] },
  { id: 'mound', name: '砂バケツ', cd: 2, desc: ['砂の塔。盾にも、敵の自滅にも', '休みが1つ短い', '盛ると体力 +12'] },
  { id: 'mirror', name: 'サイドミラー', cd: 2, desc: ['敵の弾をはね返す', 'ひとまわり大きい', '返した弾が、もっと痛い'] },
];
const SLOTS = 4;
const splits = k => k === 'scat' || k === 'escat';
const rolls = k => k === 'roll' || k === 'eroll';

const smooth = (a, b, t) => { t = Math.max(0, Math.min(1, t)); t = t * t * (3 - 2 * t); return a + (b - a) * t; };
const bump = (x, c, w, h) => h * Math.exp(-((x - c) ** 2) / (2 * w * w));

// 体の強化。弾のカードに混ざって出る
const SKILLS = [
  { id: 'hp', name: '大きいエンジン', desc: '最大体力 +25', max: 3 },
  { id: 'heal', name: 'オイル缶', desc: '体力を半分とりもどす', max: 99 },
  { id: 'drain', name: '燃料もらい', desc: '弾を当てると体力 +5', max: 2 },
  { id: 'guard', name: '重ね鉄板', desc: '受けるダメージ −15%', max: 3 },
  { id: 'run', name: '羽つき車輪', desc: '動ける距離が1.7倍', max: 1 },
  { id: 'smash', name: '大ハンマー', desc: '積み木がよく飛び、当たると痛い', max: 2 },
];
// 負けても残る装備。お金で上げる
const GEAR = [
  { id: 'barrel', name: '砲身', desc: n => `威力 +${n * 8}%` },
  { id: 'plate', name: '装甲', desc: n => `体力 +${n * 10}` },
  { id: 'wheel', name: '車輪', desc: n => `動ける距離 +${n * 5}` },
  { id: 'charm', name: '鈴', desc: n => `お金 +${n * 12}%` },
];
const LAST = 5, gearCost = lv => 30 + lv * 25;
const newRun = (gear = {}) => { const g = { barrel: 0, plate: 0, wheel: 0, charm: 0, ...gear }, max = 100 + g.plate * 10; return { n: 1, gear: g, sk: {}, balls: { blast: 1 }, max, hp: max, coin: 0 }; };
// カードを3枚。先頭の2枚は弾（新しい弾か、持っている弾の進化）、3枚目は体の強化
const card = (run, kind, o) => kind === 'body' ? { kind, id: o.id, name: o.name, desc: o.desc, lv: (run.sk[o.id] || 0) + 1, max: o.max } : { kind, id: o.id, name: o.name, desc: o.desc[run.balls[o.id] || 0], lv: (run.balls[o.id] || 0) + 1, max: 3 };
function offer(run, rnd = Math.random) {
  const take = a => a.splice(Math.floor(rnd() * a.length), 1)[0], n = Object.keys(run.balls).length;
  if (n === 1) { const p = BALLS.filter(b => !['blast', 'mound', 'mirror'].includes(b.id)); return [0, 1, 2].map(() => card(run, 'new', take(p))); } // 出発のときは攻める弾から
  const add = n < SLOTS ? BALLS.filter(b => !run.balls[b.id]) : [], up = BALLS.filter(b => run.balls[b.id] && run.balls[b.id] < 3);
  const body = SKILLS.filter(s => (run.sk[s.id] || 0) < s.max && !(s.id === 'heal' && run.hp > run.max * .75)), out = [];
  if (add.length) out.push(card(run, 'new', take(add)));
  while (out.length < 2 && up.length) out.push(card(run, 'up', take(up)));
  while (out.length < 3 && body.length) out.push(card(run, 'body', out.length === 2 && run.hp < run.max * .45 && body.find(b => b.id === 'heal') || take(body)));
  return out;
}
function learn(run, c) {
  if (c.kind !== 'body') run.balls[c.id] = (run.balls[c.id] || 0) + 1;
  else if (c.id === 'heal') run.hp = Math.min(run.max, Math.round(run.hp + run.max * .5));
  else { run.sk[c.id] = (run.sk[c.id] || 0) + 1; if (c.id === 'hp') { run.max += 25; run.hp += 25; } }
}

// 積み木の組み方。[種類, 中心からの横, 下からの高さ]
const SET = {
  gate: [['pillar', -13, 0], ['pillar', 13, 0], ['plank', 0, 24]],
  high: [['pillar', -13, 0], ['pillar', 13, 0], ['plank', 0, 24], ['pillar', -13, 32], ['pillar', 13, 32], ['plank', 0, 56]],
  wall: [['cube', 0, 0], ['cube2', 0, 14], ['pillar', 0, 28]],
  step: [['cube', 0, 0], ['cube', 0, 14]],
  hut: [['pillar', -7, 0], ['pillar', 7, 0], ['cube', 0, 24]],
};
const put = (k, x) => SET[k].map(([t, dx, up]) => [t, x + dx, up]);
// 面 n を作る。敵の数・体力・威力・狙いの確かさが少しずつ上がる
const PAD = 64;
function makeStage(n, rnd) {
  const st = layout(n, rnd), g0 = st.ground;
  st.w = (st.w || 270) + PAD; st.player += PAD; st.ground = x => g0(x - PAD);
  for (const f of st.foes) f.x += PAD; for (const b of st.blocks) b[1] += PAD; for (const i of st.isles || []) i.x += PAD;
  // もぐらは土にいるので、その場所の積み木はどける
  st.blocks = st.blocks.filter(b => !st.foes.some(f => f.type === 'mogu' && Math.abs(b[1] - f.x) < 26));
  if (n === 3) st.hint = '鉄の屋根は爆風を防ぐ。ころがる弾か、重い玉で'; if (n === 4) st.hint = '掘削機に爆風は届きにくい。ドリルか、重い玉で';
  return st;
}
function layout(n, rnd) {
  const pick = a => a[Math.floor(rnd() * a.length)], j = (a, b) => a + rnd() * (b - a), boss = n % 5 === 0, pal = [0, 0, 1, 1, 2][n - 1] ?? 2;
  const hp = 1 + .2 * (n - 1), pw = .65 + .085 * (n - 1);
  const foe = (type, x, k = 1) => { const el = n >= 6 && type !== 'boss' && rnd() < .2 + .06 * (n - 6); return { type, x: Math.round(x), elite: el, hp: Math.round((type === 'boss' ? (n > 5 ? 110 : 105) : 48) * hp * k * (el ? 1.4 : 1)), lock0: el ? 1 : 0 }; };
  const wave = Math.round(j(9, 15)), base = { pal, pw, boss, player: 46 };
  if (n === 1) return { ...base, name: 'はじめの丘', ground: x => smooth(296, 218, (x - 92) / 92) - bump(x, 118, 15, 26) + 2 * Math.sin(x / 13), foes: [foe('maru', 223)], blocks: [...put('gate', 223), ...put('step', 186)], hint: '画面を引っぱって、はなす。積み木を崩すと敵が落ちる' };
  if (boss) { const a = j(272, 300); return { ...base, w: 600, v: 345, player: 50, name: '機関車大将', ground: x => smooth(298, 256, (x - 110) / 120) - smooth(0, 40, (x - 400) / 80) - bump(x, 104, 16, 12) + 1.5 * Math.sin(x / 11), foes: [foe(n > 5 ? 'kasa' : 'maru', a, .8), foe('boss', 536)], blocks: [...put('gate', a), ...put(n > 5 ? 'high' : 'gate', 479), ['cube', 479, n > 5 ? 64 : 32]], hint: '口が開いたら攻める。大玉はサイドミラーではね返せる' }; }
  const kind = n === 2 ? 'isle' : pick(['isle', 'vale', 'tower', 'vale']), bag = n === 3 ? ['kasa', 'maru'] : n === 4 ? ['mogu', 'koro'] : ['maru', 'koro', ...(n > 3 ? ['kasa', 'mogu', 'kasa', 'mogu'] : [])], T = () => bag.splice(Math.floor(rnd() * bag.length), 1)[0] || 'maru';
  const three = n >= 7 && rnd() < .5;
  if (kind === 'isle') { const a = j(188, 206), b = j(286, 300); return { ...base, w: 500, v: 320, name: 'とび島', isles: [{ x: a, y: j(206, 226), w: 34, h: 27 }, { x: b, y: j(240, 256), w: 28, h: 24 }],
    ground: x => x < 112 ? smooth(300, 262, (x - 48) / 58) + 1.5 * Math.sin(x / 9) - bump(x, 2, 14, 16) : x > 352 ? smooth(236, 206, (x - 354) / 50) + 1.5 * Math.sin(x / 8) : 999,
    foes: [foe(n > 2 ? pick(['maru', 'kasa']) : 'maru', a, .9), foe(T(), 436), ...(three ? [foe('koro', b, .7)] : [])], blocks: [...put(pick(['gate', 'high']), 436), ...put(pick(['wall', 'step']), 392), ...(three ? [] : put('hut', b))], hint: '足場をけずって水に落とせば、体力に関係なく倒せる' }; }
  if (kind === 'vale') { const w = Math.round(j(440, 520)), h = j(30, 70), c = w * .52, a = w * .55, b = w - 62; return { ...base, w, v: 325, name: '谷の村',
    ground: x => smooth(276, 306, (x - 70) / 60) - smooth(0, h + 40, (x - c) / 110) - bump(x, w * .36, 18, 34) + 2 * Math.sin(x / wave),
    foes: [foe(T(), a), foe(T(), b), ...(three ? [foe('koro', w * .74, .7)] : [])], blocks: [...put(pick(['gate', 'step']), a).filter(() => true), ...put(pick(['gate', 'high']), b), ...put(pick(['wall', 'hut']), b - 52)], hint: '柱を抜くと、上の敵が落ちる' }; }
  const w = Math.round(j(400, 460)), b = w - 70; return { ...base, w, v: 320, name: '見はり塔',
    ground: x => smooth(300, 268, (x - 90) / 70) - smooth(0, j2(w), (x - w * .5) / 40) + 1.5 * Math.sin(x / wave),
    foes: [foe(n > 5 ? pick(['maru', 'kasa']) : 'maru', b), foe(T(), w * .46, .9), ...(three ? [foe('koro', w - 24, .7)] : [])], blocks: [...put('high', b), ...put('wall', b - 44)], hint: '高い塔は、足もとをねらうと崩れやすい' };
}
const j2 = w => 24 + w % 30;
const FOE = {
  maru: { r: 12, k: 'eball', name: 'かえる' },
  koro: { r: 12, k: 'eroll' },
  kasa: { r: 12, k: 'escat' },
  mogu: { r: 12, k: 'eball' },
  boss: { r: 27, name: '大口のカバ', heavy: true },
};
const BOSS = ['escat', 'charge', 'big'];

// ブリキ版の撃ち口（根元の高さ h と長さ n）と、頭の当たり（高さ t、半径 tr）
const TINS = { player: { h: 34, n: 20, dx: 1 }, maru: { h: 42, n: 24, dx: 3, t: 34, tr: 12 }, koro: { h: 28, n: 30, dx: -14, t: 30, tr: 12 }, kasa: { h: 16, n: 17, dx: 15, t: 28, tr: 14 }, mogu: { h: 14, n: 18, dx: 14, t: 26, tr: 11 }, boss: { h: 26, n: 20, dx: 4, t: 56, tr: 16 } };
let TIN = TINS;

const WOOD = { cube: [14, 14], cube2: [14, 14], plank: [44, 8], pillar: [10, 24] };
// 積み木。四角い剛体どうしの押し合い（Box2D-Lite と同じ考え方）。y は下向き
class Block {
  constructor(k, x, y) { [this.w, this.h] = WOOD[k]; Object.assign(this, { k, x, y, a: 0, vx: 0, vy: 0, va: 0, hit: 0 }); this.im = 1 / (this.w * this.h); this.ii = 12 * this.im / (this.w ** 2 + this.h ** 2); }
  pt(lx, ly) { const c = Math.cos(this.a), s = Math.sin(this.a); return [this.x + lx * c - ly * s, this.y + lx * s + ly * c]; }
  has(px, py) { const c = Math.cos(this.a), s = Math.sin(this.a), dx = px - this.x, dy = py - this.y; return Math.abs(dx * c + dy * s) <= this.w / 2 && Math.abs(-dx * s + dy * c) <= this.h / 2; }
  push(ix, iy, px, py) { this.vx += ix * this.im; this.vy += iy * this.im; this.va += ((px - this.x) * iy - (py - this.y) * ix) * this.ii; }
}
// a と b の重なり。[点, a から b への向き, 深さ] を返す
function touch(a, b) {
  if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > ((a.w + a.h + b.w + b.h) / 2) ** 2) return [];
  let best = null;
  for (const [r, o, sg] of [[a, b, 1], [b, a, -1]]) for (const ax of [0, 1]) {
    const c = Math.cos(r.a), s = Math.sin(r.a); let nx = ax ? -s : c, ny = ax ? c : s; const e = ax ? r.h / 2 : r.w / 2;
    let d = (o.x - r.x) * nx + (o.y - r.y) * ny; if (d < 0) { nx = -nx; ny = -ny; d = -d; }
    const oc = Math.cos(o.a), os = Math.sin(o.a), ext = Math.abs(nx * oc + ny * os) * o.w / 2 + Math.abs(-nx * os + ny * oc) * o.h / 2, sep = d - e - ext;
    if (sep > 0) return [];
    if (!best || sep > best.sep + .05) best = { sep, r, o, sg, nx, ny, e, side: ax ? r.w / 2 : r.h / 2 };
  }
  const { r, o, sg, nx, ny, e, side } = best, tx = -ny, ty = nx;
  // o の面のうち、いちばん向かい合う辺を r の幅で切る
  const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => o.pt(i * o.w / 2, j * o.h / 2)); let ed = null, m = 9;
  for (let i = 0; i < 4; i++) { const p = cs[i], q = cs[(i + 1) % 4], l = Math.hypot(q[0] - p[0], q[1] - p[1]), d = ((q[1] - p[1]) * nx - (q[0] - p[0]) * ny) / l; if (d < m) { m = d; ed = [p, q]; } }
  let [p, q] = ed; const at = v => (v[0] - r.x) * tx + (v[1] - r.y) * ty;
  for (const k of [1, -1]) { const u = at(p) * k - side, v = at(q) * k - side; if (u > 0 && v > 0) return []; if (u > 0) p = [p[0] + (q[0] - p[0]) * u / (u - v), p[1] + (q[1] - p[1]) * u / (u - v)]; else if (v > 0) q = [q[0] + (p[0] - q[0]) * v / (v - u), q[1] + (p[1] - q[1]) * v / (v - u)]; }
  return [p, q].map(v => [v[0], v[1], nx * sg, ny * sg, e - ((v[0] - r.x) * nx + (v[1] - r.y) * ny)]).filter(c => c[4] > 0);
}

class Game {
  constructor(run = newRun(), rnd = Math.random) {
    this.run = run; this.st = makeStage(run.n, rnd); this.si = this.st.pal; this.kinds = this.power(); W = this.W = this.st.w || 270; this.V = this.st.v || VMAX; this.rnd = rnd; this.ev = [];
    this.t = new Uint8Array(W * H); // 0 空 1 草 2 土 3 岩 4 盛り土
    for (let x = 0; x < W; x++) {
      const g = Math.round(this.st.ground(x));
      for (let y = Math.max(0, g); y < H; y++) this.t[y * W + x] = y >= ROCK ? 3 : y < g + 5 + 3 * Math.abs(Math.sin(x * Math.PI / 11)) ? 1 : 2;
      for (const i of this.st.isles || []) {
        const q = 1 - ((x - i.x) / i.w) ** 2; if (q <= 0) continue;
        const top = Math.round(i.y + 2 * Math.sin(x / 7)), bot = i.y + i.h * Math.sqrt(q);
        for (let y = top; y < bot; y++) this.t[y * W + x] = y < top + 5 + 3 * Math.abs(Math.sin(x * Math.PI / 11)) ? 1 : 2;
      }
    }
    const unit = (o) => { const u = { vx: 0, vy: 0, alive: true, hang: 0, air: false, ...o, max: o.hp }; u.y = this.surf(u.x, 0); u.fy = u.y; return u; };
    this.b = new Uint8Array(W * H); this.wood = []; this.awake = 0; this.quiet = 0;
    for (const [k, x, up] of this.st.blocks || []) this.wood.push(new Block(k, x, this.lvl(x, WOOD[k][0], this.st.blocks) - up - WOOD[k][1] / 2));
    this.stamp();
    this.p = unit({ type: 'player', x: this.st.player, r: 12, hp: run.hp, ang: 50 * Math.PI / 180 });
    this.foes = this.st.foes.map((f, i) => unit({ ...f, r: FOE[f.type].r, heavy: FOE[f.type].heavy, ang: Math.PI * .75, lock: f.lock0, burn: 0, ice: 0, brit: false, umb: f.type === 'kasa', ph: i, turn: 0 }));
    this.p.max = run.max; this.units = [this.p, ...this.foes];
    this.cd = {}; this.tank = (FUEL + run.gear.wheel * 5) * (this.lv('run') ? 1.7 : 1);
    this.fuel = this.tank; this.projs = []; this.mirror = null; this.round = 0; this.nextWind = this.rollWind(true);
    this.stats = { fired: {}, reflect: 0, self: 0, drown: 0 };
    this.seenX = this.p.x; this.startRound();
  }
  lv(id) { return this.run.sk[id] || 0; }
  bl(id) { return this.run.balls[id] || 0; }
  get ammo() { const o = {}; for (const k in this.run.balls) o[k] = this.cd[k] > 0 ? 0 : Infinity; return o; }
  rest(k) { return BALLS.find(b => b.id === k).cd - (k === 'drill' && this.bl(k) > 2 || k === 'mound' && this.bl(k) > 1 ? 1 : 0); }
  // 装備と弾のレベルを足した強さ。敵は面が進むほど痛い
  power() {
    const g = 1 + .08 * this.run.gear.barrel, o = {}, of = { two: 'blast', hop: 'blast', kid: 'scat' };
    for (const k in KIND) { const l = this.bl(of[k] || k); o[k] = { ...KIND[k], d: KIND[k].d * (l ? g * (1 + .22 * (l - 1)) * (this.boost ? 1.5 : 1) : this.st.pw * EPOW) }; }
    if (this.bl('drill') > 2) { o.drill.r = 29; o.drill.R = 40; } if (this.bl('ice') > 1) o.ice.R = 52;
    return o;
  }
  // 敵の守り。かさは上から、もぐらは爆風に強い
  cover(u, y, k) {
    if (u.type === 'kasa' && u.umb && k !== 'iron') return y < u.y - 20 ? .25 : 1;
    if (u.type === 'mogu') return k === 'drill' ? 1.4 : k === 'iron' || k === 'roll' ? 1 : .25;
    return 1;
  }
  // 選んだ弾が、その敵に向くか（1 向く、-1 向かない）
  suits(k, u) { if (u.type === 'kasa' && u.umb) return k === 'roll' || k === 'iron' ? 1 : k === 'blast' || k === 'scat' ? -1 : 0; if (u.type === 'mogu') return k === 'drill' || k === 'iron' || k === 'roll' ? 1 : k === 'blast' || k === 'scat' ? -1 : 0; if (u.type === 'boss' && !this.open(u)) return k === 'mirror' || k === 'ice' ? 0 : -1; return 0; }
  emit(e, o = {}) { this.ev.push({ e, ...o }); }
  rollWind(first) { const m = first ? 2 : 4; return Math.round((this.rnd() * 2 - 1) * m); }
  solid(x, y) { x |= 0; y |= 0; return x >= 0 && x < W && y >= 0 && y < H && (this.t[y * W + x] > 0 || this.b[y * W + x] > 0); }
  soil(x, y) { x = Math.max(0, Math.min(W - 1, Math.floor(x))); y = Math.floor(y); return y >= 0 && y < H && this.t[y * W + x] > 0; }
  // 積み木を置く所を平らにならし、その高さを返す
  lvl(x, w, all) {
    const xs = all.map(b => [b[1], WOOD[b[0]][0]]).filter(b => Math.abs(b[0] - x) < 40), a = Math.floor(Math.min(...xs.map(b => b[0] - b[1] / 2))) - 2, z = Math.ceil(Math.max(...xs.map(b => b[0] + b[1] / 2))) + 2;
    const top = i => { for (let y = 0; y < H; y++) if (this.t[y * W + i]) return y; return H; };
    const ys = []; for (let i = a; i <= z; i++) ys.push(top(i)); ys.sort((p, q) => p - q); const g = ys[ys.length >> 1];
    for (let i = a; i <= z; i++) { const y = top(i); if (y < g) for (let j = y; j < g; j++) this.t[j * W + i] = 0; else if (y < g + 30) for (let j = g; j < y; j++) this.t[j * W + i] = 2; }
    return g;
  }
  // 積み木の形を当たり判定のマス目に写す
  stamp() {
    this.b.fill(0);
    this.wood.forEach((o, n) => { const r = Math.hypot(o.w, o.h) / 2; for (let y = Math.max(0, Math.floor(o.y - r)); y <= Math.min(H - 1, o.y + r); y++) for (let x = Math.max(0, Math.floor(o.x - r)); x <= Math.min(W - 1, o.x + r); x++) if (o.has(x + .5, y + .5)) this.b[y * W + x] = n + 1; });
  }
  // 爆風で押す。ravel のある向きにも少し流す
  blast(x, y, r, pow, vx = 0) {
    let any = false;
    for (const o of this.wood) {
      const c = Math.cos(o.a), s = Math.sin(o.a), dx = x - o.x, dy = y - o.y, lx = Math.max(-o.w / 2, Math.min(o.w / 2, dx * c + dy * s)), ly = Math.max(-o.h / 2, Math.min(o.h / 2, -dx * s + dy * c));
      const [px, py] = o.pt(lx, ly), d = Math.hypot(px - x, py - y), R = r * 1.7; if (d > 90) continue; any = true; if (d > R) continue;
      const k = pow * (1 - .7 * d / R), l = Math.hypot(o.x - x, o.y - y) || 1;
      o.push(((o.x - x) / l * k + Math.sign(vx) * k * .45) / o.im * .8, ((o.y - y) / l * k - k * .35) / o.im * .8, px, py);
    }
    if (any) { this.awake = 5; this.quiet = 0; for (const o of this.wood) o.hit = 0; }
  }
  stepWood() {
    if (this.awake <= 0) return false; this.awake -= DT;
    const h = DT / 2; let top = 0;
    for (let n = 0; n < 2; n++) {
      const cs = [], g = G * 2;
      for (const o of this.wood) { o.vy += g * h; o.pre = Math.hypot(o.vx, o.vy); }
      this.wood.forEach((o, i) => {
        for (let j = i + 1; j < this.wood.length; j++) for (const c of touch(o, this.wood[j])) cs.push({ a: o, b: this.wood[j], x: c[0], y: c[1], nx: c[2], ny: c[3], d: c[4] });
        for (const [i2, j2] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [-.5, 1], [.5, 1], [-.5, -1], [.5, -1]]) {
          const [x, y] = o.pt(i2 * o.w / 2, j2 * o.h / 2); if (!this.soil(x, y)) continue;
          let nx = 0, ny = 0; for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) if (!this.soil(x + u, y + v)) { nx += u; ny += v; }
          const l = Math.hypot(nx, ny); if (l < 1) { nx = 0; ny = -1; } else { nx /= l; ny /= l; }
          let d = 0; while (d < 8 && this.soil(x + nx * d, y + ny * d)) d += .5;
          cs.push({ a: null, b: o, x, y, nx, ny, d });
        }
      });
      for (const c of cs) { c.pn = c.pt = 0; const { a, b, nx, ny } = c, k = (o, ux, uy) => o ? o.im + ((c.x - o.x) * uy - (c.y - o.y) * ux) ** 2 * o.ii : 0; c.mn = 1 / (k(a, nx, ny) + k(b, nx, ny)); c.mt = 1 / (k(a, -ny, nx) + k(b, -ny, nx)); c.bias = Math.min(60, .18 / h * Math.max(0, c.d - .4)); }
      const rel = c => { const { a, b } = c; let x = b.vx - b.va * (c.y - b.y), y = b.vy + b.va * (c.x - b.x); if (a) { x -= a.vx - a.va * (c.y - a.y); y -= a.vy + a.va * (c.x - a.x); } return [x, y]; };
      for (let it = 0; it < 14; it++) for (const c of cs) {
        let [x, y] = rel(c), o = c.pn; c.pn = Math.max(0, o + c.mn * (c.bias - (x * c.nx + y * c.ny))); o = c.pn - o;
        c.b.push(o * c.nx, o * c.ny, c.x, c.y); if (c.a) c.a.push(-o * c.nx, -o * c.ny, c.x, c.y);
        [x, y] = rel(c); const tx = -c.ny, ty = c.nx, m = .55 * c.pn; let p = c.pt; c.pt = Math.max(-m, Math.min(m, p - c.mt * (x * tx + y * ty))); p = c.pt - p;
        c.b.push(p * tx, p * ty, c.x, c.y); if (c.a) c.a.push(-p * tx, -p * ty, c.x, c.y);
      }
      for (const o of this.wood) { o.x += o.vx * h; o.y += o.vy * h; o.a += o.va * h; o.vx *= .998; o.va *= .995; }
    }
    for (const o of [...this.wood]) {
      const v = Math.hypot(o.vx, o.vy); top = Math.max(top, v, Math.abs(o.va) * 8);
      if (o.pre - v > 45) this.emit('knock', { x: o.x, y: o.y, v: o.pre - v });
      if (o.y > H + 20 || o.x < -40 || o.x > W + 40 || o.y - o.h / 2 > WATER && !this.soil(o.x, o.y + 6)) { this.wood.splice(this.wood.indexOf(o), 1); if (o.y > WATER - 10) this.emit('splash', { x: o.x }); continue; }
      // 上から当たった積み木は痛い
      if (v > 48 && !o.hit) for (const u of this.units) if (u.alive) {
        const cy = this.cy(u), dx = u.x - o.x, dy = cy - o.y, c = Math.cos(o.a), s = Math.sin(o.a), ex = Math.max(0, Math.abs(dx * c + dy * s) - o.w / 2), ey = Math.max(0, Math.abs(-dx * s + dy * c) - o.h / 2);
        if (Math.hypot(ex, ey) < u.r - 1 && (dx * o.vx + dy * o.vy) > 0) { o.hit = 1; const n = Math.round(Math.min(30, v * .2 * Math.sqrt(o.w * o.h / 196)) * (u === this.p ? 1 : 1 + .6 * this.lv('smash'))); this.stats.crush = (this.stats.crush || 0) + 1; this.emit('crush', { u }); this.hurt(u, n); o.vx *= -.3; o.vy *= -.2; break; }
      }
    }
    this.quiet = top < 5 ? this.quiet + DT : 0;
    if (this.quiet > .3) this.awake = 0;
    if (this.awake <= 0) for (const o of this.wood) o.vx = o.vy = o.va = 0;
    this.stamp(); return this.awake > 0;
  }
  // 飛んでいる自分の弾をタップしたとき
  tap() {
    const p = this.projs.find(p => p.own === 'p' && !p.ref && !p.child && !p.tap && !p.in && p.age > .12); if (!p) return false;
    this.stats.tap = (this.stats.tap || 0) + 1; this.emit('tap', { x: p.x, y: p.y, k: p.k });
    if (['drill', 'iron', 'roll', 'mound'].includes(p.k)) { p.tap = true; if (!p.roll) { p.vx *= .08; p.vy = 210; } return true; } // まっすぐ落ちる
    for (const q of this.projs.filter(q => q.own === 'p' && !q.ref && !q.child)) {
      this.projs.splice(this.projs.indexOf(q), 1);
      if (q.k === 'scat') { this.projs.push(...this.splitOf(q, this.bl('scat') > 1 ? 7 : 5)); this.emit('split', { x: q.x, y: q.y }); } else { q.hop = 0; this.boom(q); }
    }
    return true;
  }
  surf(x, from = 0) { x |= 0; for (let y = Math.max(0, from | 0); y < H; y++) if (this.solid(x, y)) return y; return H; }
  cx(u) { return u.x; } cy(u) { return u.y - u.r; }

  carve(cx, cy, r) {
    cx = Math.round(cx); cy = Math.round(cy);
    for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
      const i = y * W + x; if (this.t[i] && this.t[i] !== 3 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.t[i] = 0;
    }
    this.emit('terr', { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r });
  }
  heap(cx, cy, r) { // 背の高い山。低いと敵の弾が越えてしまい、盾にも自爆にもならない
    cx = Math.round(cx); cy = Math.round(cy); const h = Math.round(r * 4.7), b = 8;
    for (let y = Math.max(0, cy - h); y <= Math.min(WATER - 1, cy + b); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
      const i = y * W + x; if (!this.t[i] && ((x - cx) / r) ** 2 + ((y - cy) / (y < cy ? h : b)) ** 2 <= 1) this.t[i] = 4;
    }
    for (const u of this.units) if (u.alive) { while (this.solid(u.x, u.y - 1) && u.y > 10) u.y--; u.fy = u.y; }
    this.emit('terr', { x0: cx - r, y0: cy - h, x1: cx + r, y1: cy + b });
  }

  // ---- 弾 ----
  // 砲の根元と砲口。描画も弾の出発点も、必ずこれを使う
  pivot(u, ang = u.ang) { return { x: u.x + Math.sign(Math.cos(ang)) * (TIN[u.type].dx || 0), y: u.y - TIN[u.type].h }; }
  muzzle(u, ang = u.ang) { const o = this.pivot(u, ang), n = TIN ? TIN[u.type].n : u.r + 7; return { x: o.x + Math.cos(ang) * n, y: o.y - Math.sin(ang) * n }; }
  launch(k, u, ang, pow) {
    const v = this.V * pow, o = this.pivot(u, ang), m = this.muzzle(u, ang); let x = m.x, y = m.y;
    for (let i = 0; i <= 12; i++) { const a = o.x + (m.x - o.x) * i / 12, b = o.y + (m.y - o.y) * i / 12; if (this.solid(a, b)) { x = a; y = b; break; } } // 砲口が土に埋まっていたら、その場で当たる
    return { k, x, y, vx: Math.cos(ang) * v, vy: -Math.sin(ang) * v, src: u, own: u === this.p ? 'p' : 'e', age: 0, mult: 1, rt: 0, slow: 0, up: Math.sin(ang) > .1, rl: rolls(k), hop: k === 'blast' ? +(this.bl(k) > 2) : k === 'iron' || k === 'roll' || k === 'drill' ? +(this.bl(k) > 1) : 0, dig: 0, trk: [] };
  }
  mirrorSeg(ang = this.p.ang) {
    const nx = Math.cos(ang), ny = -Math.sin(ang), x = this.cx(this.p) + nx * 22, y = this.cy(this.p) + ny * 22;
    return { x, y, nx, ny, h: this.bl('mirror') > 1 ? 32 : 22 };
  }
  // 1コマ進める。何か起きたら種類を返す（本番と予測で同じものを使う）
  stepProj(p, mirror) {
    p.age += DT;
    const wind = this.wind * WINDK;
    if (p.roll) return this.stepRoll(p, mirror);
    if (p.in) return this.stepDig(p);
    const n = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy) * DT / 1.4)), h = DT / n;
    for (let i = 0; i < n; i++) {
      p.vx += wind * h; p.vy += G * h;
      const ox = p.x, oy = p.y; p.x += p.vx * h; p.y += p.vy * h;
      if (splits(p.k) && !p.child && p.own === 'e' && ((p.up && p.vy >= 0) || p.age > (p.up ? 9 : .3))) return 'split';
      if (mirror && !p.ref) {
        const a = (ox - mirror.x) * mirror.nx + (oy - mirror.y) * mirror.ny, b = (p.x - mirror.x) * mirror.nx + (p.y - mirror.y) * mirror.ny;
        if (a >= 0 && b < 0 && Math.abs((p.x - mirror.x) * -mirror.ny + (p.y - mirror.y) * mirror.nx) <= mirror.h) {
          const d = p.vx * mirror.nx + p.vy * mirror.ny; p.vx -= 2 * d * mirror.nx; p.vy -= 2 * d * mirror.ny; p.x = ox; p.y = oy;
          p.ref = true; p.mult = this.bl('mirror') > 2 ? 2.4 : 1.5; p.own = 'p'; p.src = this.p; p.age = 0; return 'reflect';
        }
      }
      if (p.y > WATER && !this.solid(p.x, p.y)) return 'splash';
      if (p.x < -70 || p.x > W + 70) return 'gone';
      for (const u of this.units) if (u.alive && u !== p.skip && !(u === p.src && p.age < .3) && ((u.x - p.x) ** 2 + (this.cy(u) - p.y) ** 2 < (u.r + 2.5) ** 2 || TIN && TIN[u.type].t && (u.x - p.x) ** 2 + (u.y - TIN[u.type].t - p.y) ** 2 < (TIN[u.type].tr + 2.5) ** 2)) { p.hit = u; return p.k === 'mound' ? 'heap' : 'boom'; }
      if (this.solid(p.x, p.y)) {
        if (p.k === 'drill' && p.dig < 60 && this.t[(p.y | 0) * W + (p.x | 0)] !== 3) { const v = Math.hypot(p.vx, p.vy) || 1; p.vx *= 130 / v; p.vy *= 130 / v; p.in = true; return null; }
        if (p.rl) {
          let y = p.y; while (this.solid(p.x, y) && p.y - y < 9) y--;
          if (this.solid(p.x, y)) return 'boom';
          p.y = y; p.roll = true; p.vx *= .75; return null;
        }
        return p.k === 'mound' ? 'heap' : 'boom';
      }
    }
    return null;
  }
  // 土の中を、まっすぐ掘る。抜けたらまた飛ぶ
  stepDig(p) {
    const n = Math.ceil(130 * DT), h = DT / n;
    for (let i = 0; i < n; i++) {
      p.x += p.vx * h; p.y += p.vy * h; p.dig += 130 * h;
      if (p.x < 1 || p.x > W - 2) return 'gone';
      if (i === 0) p.trk.push([p.x, p.y]);
      for (const u of this.units) if (u.alive && u !== p.skip && (u.x - p.x) ** 2 + (this.cy(u) - p.y) ** 2 < (u.r + 3) ** 2) { p.hit = u; return 'boom'; }
      if (p.dig >= 60 || p.y >= ROCK) return 'boom';
      if (!this.solid(p.x, p.y)) { p.in = false; return null; }
    }
    return null;
  }
  tunnel(p) { if (!p.trk.length) return; for (const [x, y] of p.trk) this.carve(x, y, 5); const [x, y] = p.trk[p.trk.length - 1]; this.blast(x, y, 16, 70, p.vx); p.trk = []; }
  stepRoll(p, mirror) {
    p.rt += DT;
    const s = (this.surf(p.x + 3, p.y - 7) - this.surf(p.x - 3, p.y - 7)) / 6;
    p.vx += Math.max(-1.2, Math.min(1.2, s)) * G * .85 * DT; p.vx *= 1 - .55 * DT;
    p.vx = Math.max(-170, Math.min(170, p.vx));
    const n = Math.max(1, Math.ceil(Math.abs(p.vx) * DT)), dx = p.vx * DT / n;
    for (let i = 0; i < n; i++) {
      p.x += dx;
      if (p.x < 1 || p.x > W - 2) return 'gone';
      if (mirror && !p.ref && Math.abs(p.x - mirror.x) < 4 && p.y > mirror.y - mirror.h) { p.vx = Math.sign(mirror.nx || 1) * Math.max(60, Math.abs(p.vx)); p.ref = true; p.mult = this.bl('mirror') > 2 ? 2.4 : 1.5; p.own = 'p'; p.src = this.p; p.age = 0; return 'reflect'; }
      let c = 0; while (this.solid(p.x, p.y) && c < 5) { p.y--; c++; }
      if (this.solid(p.x, p.y)) return 'boom';
      let d = 0; while (!this.solid(p.x, p.y + 1) && d < 4) { p.y++; d++; }
      if (d >= 4) { p.roll = false; p.vy = 20; return null; }
      for (const u of this.units) if (u.alive && u !== p.skip && !(u === p.src && p.age < .3) && Math.abs(u.x - p.x) < u.r + 3 && Math.abs(this.cy(u) - p.y) < u.r + 6) { p.hit = u; return 'boom'; }
    }
    p.slow = Math.abs(p.vx) < 9 ? p.slow + DT : 0;
    return p.slow > .3 || p.rt > 3.2 ? 'boom' : null;
  }
  splitOf(p, n = 5) { return Array.from({ length: n }, (_, i) => i - (n - 1) / 2).map(i => ({ ...p, k: p.own === 'p' ? 'kid' : p.k, child: true, trk: [], rl: false, roll: false, hop: 0, vx: p.vx + i * 13, vy: p.vy - 12 + Math.abs(i) * 6, age: Math.max(p.age, .3) })); }

  // 爆発や衝突のあとに続く弾。なければ null
  next(p) {
    if (!(p.hop > 0)) return null; const q = { ...p, hop: p.hop - 1, hit: null, tap: false, age: .3, trk: [] };
    if (p.k === 'blast') return { ...q, k: 'hop', y: p.y - 5, vx: Math.max(-90, Math.min(90, p.vx * .8)), vy: -105 };
    if (p.k === 'iron') return { ...q, y: p.y - 4, vx: Math.max(-110, Math.min(110, p.vx * .75)), vy: -90, skip: p.hit };
    if (!p.hit) return null;
    if (p.k === 'roll') return { ...q, rt: 0, slow: 0, skip: p.hit, vx: Math.sign(p.vx || 1) * Math.max(80, Math.abs(p.vx)) };
    return { ...q, skip: p.hit, dig: Math.min(p.dig, 20) };
  }
  // 先読み。地形も敵も変えない
  trace(k, u, ang, pow, mirror) {
    const out = { paths: [], lands: [] };
    const run = p => {
      const path = [[p.x, p.y]]; out.paths.push(path); if (p.ref) path.ref = true;
      for (let i = 0; i < 900; i++) {
        const r = this.stepProj(p, mirror);
        if (i % 3 === 0 || r) path.push([p.x, p.y]);
        if (!r) continue;
        if (r === 'split') { for (const c of this.splitOf(p)) run(c); return; }
        if (r === 'reflect') { run(p); return; }
        if (r === 'boom' || r === 'heap') out.lands.push({ x: p.x, y: p.y, k: p.k, mult: p.mult, ref: !!p.ref, hit: p.hit });
        if (r === 'boom') { const q = this.next(p); if (q) run(q); }
        return;
      }
    };
    run(this.launch(k, u, ang, pow)); if (k === 'blast' && this.bl(k) > 1) run(this.launch('two', u, ang, pow * .93));
    return out;
  }
  dmgAt(u, x, y, k, mult) {
    const K = this.kinds[k], d = Math.max(0, Math.hypot(u.x - x, this.cy(u) - y) - u.r - 2);
    if (d >= K.R) return 0;
    let n = K.d * mult * (1 - .75 * d / K.R);
    if (mult === 1) { if (u.type === 'boss') n *= this.open(u) ? 1.5 : .4; n *= this.cover(u, y, k); }
    if (u.ice && mult === 1 && k !== 'ice' && k[0] !== 'e' && this.bl('ice') > 2) n *= 2;
    return Math.max(1, Math.round(n));
  }
  open(u) { return u.type === 'boss' && u.intent && u.intent.k === 'charge'; }
  threat(u, tr) { return tr.lands.reduce((s, l) => s + this.dmgAt(u, l.x, l.y, l.k, l.mult), 0); }

  boom(p) {
    const K = this.kinds[p.k];
    this.emit('boom', { x: p.x, y: p.y, k: p.k, r: K.r, ref: p.ref });
    if (p.ref) this.stats.reflect++;
    if (p.own === 'e' && Math.hypot(p.x - p.src.x, p.y - this.cy(p.src)) < 34) this.stats.self++;
    for (const u of this.units) {
      if (!u.alive) continue;
      const n = this.dmgAt(u, p.x, p.y, p.k, p.mult); if (!n) continue;
      this.hurt(u, n, u.type === 'boss' && p.mult === 1 && !this.open(u));
      if (p.own === 'p' && u !== this.p) { 
        if (p.k === 'roll' && this.bl('roll') > 2 || p.k === 'kid' && this.bl('scat') > 2) u.burn = 2;
        if (p.k === 'ice') { u.ice = u.type === 'boss' ? 1 : 2; this.emit('ice', { u }); }
        if (p.k === 'iron' && u.umb) { u.umb = false; this.emit('umb', { u }); }
        if (this.lv('drain') && !p.child) this.heal(5 * this.lv('drain')); }
      if (!u.heavy) {
        const c = n / (K.d * p.mult), s = Math.abs(u.x - p.x) < 1 ? 0 : Math.sign(u.x - p.x);
        u.vx += (p.k === 'iron' ? Math.sign(p.vx) * 95 : s * 36) * c * Math.min(1.5, K.d / 40); u.vy = Math.min(u.vy, -65 * c * Math.min(1.5, K.d / 40)); u.air = true; u.fy = u.y;
      }
    }
    if (p.trk.length) this.tunnel(p);
    if (p.k === 'iron' && this.bl('iron') > 2 && p.hop < 1) { this.emit('quake', { x: p.x, y: p.y }); for (const f of this.foes) if (f.alive && f !== p.hit) { this.hurt(f, Math.round(K.d * .3)); if (!f.heavy && f.alive) { f.vy = -80; f.air = true; f.fy = f.y; } } }
    this.carve(p.x, p.y, K.r); this.blast(p.x, p.y, p.k === 'iron' ? 26 : K.r, (p.k === 'iron' ? 330 : p.k === 'ice' ? 25 : p.k === 'big' ? 190 : p.child ? 70 : p.k === 'two' || p.k === 'hop' ? 95 : 135) * (p.own === 'p' ? 1 + .35 * this.lv('smash') : 1), p.vx);
  }
  heal(n) { const u = this.p; n = Math.min(n, u.max - u.hp); if (n > 0 && u.alive) { u.hp += n; this.emit('heal', { u, n }); } }
  hurt(u, n, armor) {
    if (u === this.p) n = Math.max(1, Math.round(n * .85 ** this.lv('guard')));
    u.hp = Math.max(0, u.hp - n); this.emit('dmg', { u, n, armor });
    if (!u.hp) { u.alive = false; this.emit('die', { u }); }
  }

  // ---- 体の動き ----
  grounded(u) { for (let i = -3; i <= 3; i++) if (this.solid(u.x + i, u.y) && !this.solid(u.x + i, u.y - 5)) return true; return this.solid(u.x, u.y); }
  stepUnit(u) {
    if (!u.alive) return false;
    if (u.hang > 0) { u.hang -= DT; return true; }
    const g = this.grounded(u);
    if (Math.abs(u.vx) > 1) {
      const n = Math.ceil(Math.abs(u.vx) * DT), dx = u.vx * DT / n;
      for (let i = 0; i < n; i++) if (!this.walk(u, dx, 3)) { u.vx = 0; break; }
      u.vx *= g ? .9 : .995;
    } else u.vx = 0;
    if (g && u.vy >= 0) {
      if (u.air) { u.air = false; const d = u.y - u.fy; if (d > 15) { this.stats.fall = (this.stats.fall || 0) + 1; this.hurt(u, Math.min(45, Math.round((d - 15) * 1.3))); } this.emit('land', { u, d }); }
      u.vy = 0; u.fy = u.y; return Math.abs(u.vx) > 0;
    }
    if (!u.air) { u.air = true; u.fy = u.y; }
    if (!u.panic && u.vy >= 0 && this.surf(u.x, u.y) >= H) { u.panic = true; u.hang = .5; this.emit('panic', { u }); return true; }
    u.vy += G * 2.4 * DT; u.fy = Math.min(u.fy, u.y);
    const n = Math.max(1, Math.ceil(Math.abs(u.vy) * DT)), dy = u.vy * DT / n;
    for (let i = 0; i < n; i++) { u.y += dy; if (dy > 0 && this.grounded(u)) { u.y = Math.floor(u.y); break; } }
    if (u.y - u.r > WATER) { u.alive = false; u.hp = 0; this.stats.drown++; this.emit('drown', { u }); }
    return true;
  }
  walk(u, dx, climb) {
    const nx = u.x + dx; if (nx < u.r || nx > W - u.r) return false;
    let y = u.y, c = 0; while (this.solid(nx, y - 1) && c <= climb) { y--; c++; }
    if (c > climb) return false;
    if (!u.air) { let d = 0; while (!this.solid(nx, y) && d < 3) { y++; d++; } if (d >= 3) y = u.y; }
    u.x = nx; u.y = y; return true;
  }

  // ---- 自分の操作 ----
  move(dir) {
    if (this.state !== 'player' || !this.p.alive || this.fuel < 1 || this.p.air) return false;
    const u = this.p, v = .9; if (!this.floor(u.x + dir * 4, u.y - 20)) return false;
    let cost = v;
    if (!this.walk(u, dir * v, 3)) { // 段差。16 までなら乗りこえる
      const nx = u.x + dir * v; if (nx < u.r || nx > W - u.r) return false;
      let h = 0; while (h < 17 && this.solid(nx, u.y - 1 - h)) h++;
      if (h > 16) return false; u.x = nx; u.y -= h; cost += h * .35;
    }
    this.fuel = Math.max(0, this.fuel - cost); this.grab(u); return true;
  }
  floor(x, from) { for (let y = Math.max(0, from | 0); y < WATER; y++) if (this.solid(x, y)) return true; return false; }
  // ---- 落ちてくる箱。拾うと: 修理 / 休みがなくなる / 次の弾が強い ----
  dropItem() {
    for (let t = 0; t < 12; t++) {
      const x = this.p.x + (this.rnd() < .5 ? -1 : 1) * (24 + this.rnd() * 46), y = this.surf(x, 40);
      if (x < 16 || x > W - 16 || y >= WATER - 6 || Math.abs(y - this.p.y) > 60 || this.foes.some(f => f.alive && Math.abs(f.x - x) < 34)) continue;
      const w = Object.values(this.cd).some(v => v > 0), ks = [this.p.hp < this.p.max * .7 ? 'fix' : 'power', w ? 'load' : 'power', 'fix'];
      this.item = { x, y: -30, k: ks[Math.floor(this.rnd() * 3)], land: false }; this.emit('item', this.item); return;
    }
  }
  stepItem() {
    const o = this.item; if (!o) return; if (!this.solid(o.x, o.y)) { o.y += o.land ? 3 : 2.2; if (this.solid(o.x, o.y)) { while (this.solid(o.x, o.y - 1)) o.y--; if (!o.land) this.emit('itemland', o); o.land = true; } }
    if (o.y > WATER) { this.item = null; return; }
    for (const u of this.units) if (u.alive) this.grab(u);
  }
  grab(u) {
    const o = this.item; if (!o || Math.abs(u.x - o.x) > u.r + 5 || Math.abs(u.y - o.y) > 24) return;
    this.item = null; this.emit('grab', { u, k: o.k, x: o.x, y: o.y });
    if (u !== this.p) { u.hp = Math.min(u.max, u.hp + Math.round(u.max * .2)); return; }
    if (o.k === 'fix') this.heal(18); else if (o.k === 'load') { for (const q in this.cd) this.cd[q] = 0; } else { this.boost = true; this.spent = false; this.kinds = this.power(); }
  }
  // ---- 敵の移動。撃ち終わってから動き、そのあとで次の狙いを予告する ----
  safe(u, x) { return x > u.r + 2 && x < W - u.r - 2 && Math.abs(x - this.p.x) > 52 && !this.foes.some(f => f !== u && f.alive && Math.abs(f.x - x) < f.r + u.r + 6); }
  drive() {
    this.drv = [];
    if (this.run.n < 2) return;
    for (const u of this.foes) {
      if (!u.alive || u.ice || u.air || u.intent && u.intent.k === 'charge') continue;
      const to = Math.sign(this.p.x - u.x) || 1, far = Math.abs(this.p.x - u.x), hit = u.hp < (u.hp0 ?? u.max); u.hp0 = u.hp;
      let dir = 0, d = 0;
      if (u.type === 'koro' && far > 95) { dir = to; d = 26 + this.rnd() * 22; }                       // ぐいぐい寄ってくる
      else if (u.type === 'kasa' && hit) { dir = -to; d = 30 + this.rnd() * 24; }                      // やられると逃げる
      else if (u.type === 'maru' && (hit || this.rnd() < .35)) { dir = this.rnd() < .5 ? 1 : -1; d = 16 + this.rnd() * 18; } // 気まぐれに位置を変える
      else if (u.type === 'boss' && far > 190) { dir = to; d = 14; }                                   // じわじわ来る
      else if (u.type === 'mogu' && (hit || this.rnd() < .45)) {                                       // 土にもぐって、別の所から出る
        for (let t = 0; t < 10; t++) { const x = u.x + (this.rnd() < .5 ? -1 : 1) * (34 + this.rnd() * 40); if (!this.safe(u, x)) continue; const y = this.surf(x, 30); if (y > WATER - 14 || this.wood.some(b => Math.abs(b.x - x) < b.w / 2 + u.r)) continue; this.drv.push({ u, dig: 1, x }); break; }
        continue;
      }
      const it = this.item; if (it && it.land && Math.abs(it.x - u.x) < 70 && u.hp < u.max && u.type !== 'boss') { dir = Math.sign(it.x - u.x); d = Math.abs(it.x - u.x); } // 箱があれば取りに行く
      if (dir) { this.drv.push({ u, dir, left: d }); }
    }
  }
  stepDrive() {
    const m = this.drv[0]; { // 1台ずつ。カメラが追えるように
      const u = m.u; let end = !u.alive || u.air || !m.on && !!m.dig && !this.safe(u, m.x);
      if (!m.on && !end) { m.on = 1; this.emit('drive', { us: [u] }); if (m.dig) this.emit('dig', { u }); }
      if (!end && m.dig) { const a = m.dig; m.dig -= DT / 1.1; u.sink = Math.sin(Math.PI * Math.max(0, m.dig)); if (a > .5 && m.dig <= .5) { u.x = m.x; u.y = this.surf(m.x, 30); u.fy = u.y; this.emit('pop', { u }); } end = m.dig <= 0; }
      else if (!end) {
        const x = u.x + m.dir * .7, t = { x: u.x, y: u.y, r: u.r, air: false };
        // 落ちる所・ぶつかる所・段差の前で止まる
        if (!this.safe(u, x) && Math.abs(x - this.p.x) < Math.abs(u.x - this.p.x) || !this.safe(u, x) && Math.abs(x - this.p.x) > 52 || !this.walk(t, m.dir * .7, 3) || !this.solid(t.x + m.dir * 7, Math.min(H - 1, this.surf(t.x + m.dir * 7, t.y - 12))) || this.surf(t.x + m.dir * 7, t.y - 12) > t.y + 9) end = true;
        else { u.x = t.x; u.y = t.y; u.fy = u.y; m.left -= .7; u.roll = m.dir; end = m.left <= 0; }
      }
      if (end) { u.sink = 0; u.roll = 0; this.drv.splice(this.drv.indexOf(m), 1); }
    }
  }
  fire(k, pow) {
    if (this.state !== 'player' || !this.p.alive || !(this.ammo[k] > 0)) return false;
    this.burnt = false; if (k !== 'mirror' && k !== 'mound') this.spent = true;
    this.cd[k] = this.rest(k) ? this.rest(k) + 1 : 0; this.stats.fired[k] = (this.stats.fired[k] || 0) + 1;
    if (k === 'mirror') { this.mirror = this.mirrorSeg(); this.emit('mirror', this.mirror); this.wait = .5; }
    else { this.projs.push(this.launch(k, this.p, this.p.ang, pow)); if (k === 'blast' && this.bl(k) > 1) this.projs.push(this.launch('two', this.p, this.p.ang, pow * .93)); this.emit('fire', { u: this.p, k }); this.wait = .3; this.burnt = false; }
    this.state = 'shot'; return true;
  }

  // ---- 進行 ----
  startRound() {
    this.round++; this.wind = this.nextWind; this.nextWind = this.rollWind();
    this.mirror = null; if (this.round > 1) for (const k in this.cd) if (this.cd[k] > 0) this.cd[k]--;
    this.fuel = this.tank; if (this.boost && this.spent) { this.boost = false; this.kinds = this.power(); } this.spent = false;
    if (this.round > 1 && !this.item && this.rnd() < .42) this.dropItem();
    const moved = Math.abs(this.p.x - this.seenX) > 20; this.seenX = this.p.x;
    for (const u of this.foes) if (u.alive) { if (moved) u.lock = Math.max(0, u.lock - 1); if (!u.ice) this.plan(u); }
    this.state = 'player'; this.emit('turn', { who: 'player' });
  }
  plan(u) {
    const k = u.type === 'boss' ? BOSS[u.turn % 3] : FOE[u.type].k;
    if (k === 'charge') { u.intent = { k }; return; }
    const e = k === 'big' ? 6 : k === 'escat' ? 16 : [24, 11, 4][u.lock];
    // 2台目からは、ときどき逃げ道の側をねらう（挟み撃ち）
    const wing = this.foes.filter(f => f.alive).indexOf(u) > 0 && this.rnd() < .5, side = this.rnd() < .5 ? -1 : 1;
    const tx = Math.max(12, Math.min(W - 12, this.p.x + side * (wing ? 34 + this.rnd() * 12 : e * (.8 + this.rnd() * .4)))), ty = this.p.y;
    const left = this.p.x < u.x; let best = null, bs = 1e9;
    const aim = k === 'escat' ? 'eball' : k;
    for (let a = 25; a <= 80; a += 5) for (let q = .3; q <= 1.001; q += .02) {
      const ang = (left ? 180 - a : a) * Math.PI / 180, l = this.trace(aim, u, ang, q).lands[0]; if (!l) continue;
      const s = Math.abs(l.x - tx) + Math.abs(l.y - ty) * .25 + (Math.hypot(l.x - u.x, l.y - this.cy(u)) < 60 ? 120 : 0) + Math.abs(a - 52) * .06 + this.rnd() * 3;
      if (s < bs) { bs = s; best = { k, ang, pow: q }; }
    }
    u.intent = best || { k, ang: left ? 2.3 : .8, pow: .7 }; u.ang = u.intent.ang;
  }
  step() {
    let busy = false; this.stepItem();
    if (this.drv && this.drv.length) { this.stepDrive(); busy = true; }
    for (const p of [...this.projs]) {
      const r = this.stepProj(p, this.mirror); if (!p.in && p.trk.length && r !== 'boom') this.tunnel(p); if (!r) continue;
      if (r === 'reflect') { this.emit('reflect', { x: p.x, y: p.y }); continue; }
      this.projs.splice(this.projs.indexOf(p), 1);
      if (r === 'split') { this.projs.push(...this.splitOf(p)); this.emit('split', { x: p.x, y: p.y }); }
      else if (r === 'boom') { this.boom(p); const q = this.next(p); if (q) { this.projs.push(q); this.emit('hop', { x: p.x, y: p.y }); } }
      else if (r === 'heap') { this.heap(p.x, p.y, KIND.mound.r); this.blast(p.x, p.y, 20, 25); this.emit('heap', { x: p.x, y: p.y }); if (this.bl('mound') > 2) this.heal(12); }
      else if (r === 'splash') this.emit('splash', { x: p.x });
    }
    if (this.projs.length) busy = true;
    if (this.stepWood()) busy = true;
    for (const u of this.units) if (this.stepUnit(u)) busy = true;
    if (busy || this.state === 'win' || this.state === 'lose') return;
    if (this.state === 'player' && this.p.alive && this.foes.some(f => f.alive)) return;
    if (this.wait > 0) { this.wait -= DT; return; }
    if (!this.p.alive) { this.state = 'lose'; this.emit('lose'); return; }
    if (this.foes.every(f => !f.alive)) { this.state = 'win'; this.emit('win'); return; }
    if (this.state === 'shot' && !this.burnt) { this.burnt = true; const b = this.foes.filter(f => f.alive && f.burn > 0); for (const f of b) { f.burn--; this.emit('burn', { u: f }); this.hurt(f, Math.round(9 + this.run.n * 1.5)); } if (b.length) { this.wait = .5; return; } }
    if (this.state === 'shot') { this.queue = this.foes.filter(f => f.alive); this.state = 'enemy'; this.driven = false; this.wait = .25; this.act = null; this.emit('turn', { who: 'enemy' }); return; }
    if (this.state === 'enemy') {
      if (this.act) { // 構えたあと撃つ
        const u = this.act; this.act = null; u.turn++; u.lock = Math.min(2, u.lock + 1);
        if (!u.alive) return;
        if (u.intent.k === 'charge') { this.emit('charge', { u }); this.wait = .7; return; }
        this.projs.push(this.launch(u.intent.k, u, u.intent.ang, u.intent.pow)); this.emit('fire', { u, k: u.intent.k }); this.wait = .3; return;
      }
      if (this.melt) { this.emit('thaw', { u: this.melt }); this.melt = null; this.wait = .35; return; }
      const u = this.queue.shift();
      if (!u) { if (!this.driven) { this.driven = true; this.drive(); this.wait = this.drv.length ? .25 : 0; return; } this.startRound(); return; }
      if (u.alive && u.ice) { u.ice--; this.wait = .95; this.emit('stuck', { u }); if (!u.ice) this.melt = u; return; }
      if (u.alive) { this.act = u; this.wait = .45; this.emit('ready', { u }); }
    }
  }
  // 勝ったあと。体力を持ちこし、お金を足す
  settle() { const r = this.run, c = Math.round((8 + r.n * 3 + (this.st.boss ? 25 : 0)) * (1 + .12 * r.gear.charm)); r.coin += c; r.hp = Math.min(r.max, this.p.hp + Math.round(r.max * .12)); r.n++; return c; }
}
globalThis.Core = { useTin() {}, WOOD, Game, KIND, BALLS, SLOTS, SKILLS, GEAR, LAST, gearCost, newRun, offer, learn, makeStage, FOE, H, WATER, G, VMAX, FUEL, DT };
})();
