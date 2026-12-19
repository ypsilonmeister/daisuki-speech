// 演説ジェネレーターの検証: 語彙データの形式と、chant-engine 結合での生成構造（v0.6.0: 原典の型）。
// 使い方: node verify.js（chant-engine のチェックアウトが必要）
const fs = require('fs');
const path = require('path');
const { createChantEngine } = require(path.join(__dirname, 'chant-engine', 'engine.js'));
const { speechConfig } = require(path.join(__dirname, 'chant-engine', 'adapters', 'speech.js'));

const DATA = eval(fs.readFileSync(path.join(__dirname, 'data.js'), 'utf-8') + '\n; data');

let failures = 0;
function check(name, cond, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  if (!cond) failures++;
}

// --- データ形式 ---
check('題材が3件以上', DATA.length >= 3, DATA.length + '件');
DATA.forEach((row) => {
  const frames = ['kinds', 'places', 'scenes', 'epithets', 'asks'];
  check(row.name + ': 必須キーがそろっている', !!(row.name && row.result && row.fellows && frames.every((f) => Array.isArray(row[f]))));
  check(row.name + ': 候補数（様態6+／場所5+／情景8+／形容4+／問い3）',
    row.kinds.length >= 6 && row.places.length >= 5 && row.scenes.length >= 8 && row.epithets.length >= 4 && row.asks.length === 3,
    [row.kinds.length, row.places.length, row.scenes.length, row.epithets.length, row.asks.length].join('/'));
  check(row.name + ': 場所は全て「で」で終わる', row.places.every((p) => p.endsWith('で')));
  check(row.name + ': 情景は「好きだ」で終わるか「心がおどる／感動すら覚える」を含む',
    row.scenes.every((s) => s.endsWith('好きだ') || s.includes('心がおどる') || s.includes('感動すら覚える')));
  check(row.name + ': 情景の池に「好きだ」文と「おどる／覚える」文が両方ある',
    row.scenes.some((s) => s.endsWith('好きだ')) && row.scenes.some((s) => s.includes('心がおどる') || s.includes('感動すら覚える')));
  check(row.name + ': 問いは全て「望むか？」で終わる', row.asks.every((a) => a.endsWith('望むか？')));
  let dup = 0;
  frames.forEach((f) => { if (new Set(row[f]).size !== row[f].length) dup++; });
  check(row.name + ': 枠内の重複なし', dup === 0);
});

// --- エンジン結合 ---
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
DATA.forEach((row, k) => {
  const e = createChantEngine(speechConfig(DATA, { rng: seeded(100 + k) }));
  e.setPack(String(k));
  let ok = true;
  for (let i = 0; i < 40; i++) {
    e.rollAll();
    const lines = e.getLines();
    const values = e.slotValues();
    if (lines.length !== 7) ok = false;
    if (lines[0][0] !== '諸君 私は' + row.name + 'が好きだ') ok = false;
    if (lines[0][2] !== '諸君 私は' + row.name + 'が大好きだ') ok = false;
    if (lines[5] !== '（' + row.name + '！ ' + row.name + '！ ' + row.name + '！）') ok = false;
    if (lines[6] !== 'よろしい ならば' + row.result + 'だ') ok = false;
    if (!Array.isArray(values[0]) || values[0].length < 4 || values[0].length > 6) ok = false;
    if (!Array.isArray(values[1]) || values[1].length < 4 || values[1].length > 7) ok = false;
    if (!Array.isArray(values[2]) || values[2].length < 3 || values[2].length > 4) ok = false;
    if (new Set(values[0]).size !== values[0].length || new Set(values[1]).size !== values[1].length || new Set(values[2]).size !== values[2].length) ok = false;
    if (!lines[4][0].includes(row.name + 'を') || !lines[4][0].includes(row.name + 'を望んでいる')) ok = false;
    if (lines[4].length !== 6 || lines[4][3] !== row.asks[0] || lines[4][4] !== row.asks[1] || lines[4][5] !== row.asks[2]) ok = false;
  }
  check(row.name + ': 40回生成で型が崩れない', ok);
  const share = e.encodeShare();
  const e2 = createChantEngine(speechConfig(DATA, { rng: seeded(3) }));
  check(row.name + ': 共有URLの往復', e2.decodeShare(share) && JSON.stringify(e2.slotValues()) === JSON.stringify(e.slotValues()));
  check(row.name + ': 群衆の声は crowd', e.getVoices()[5] === 'crowd');
});

console.log(failures === 0 ? '\nALL PASS' : '\n' + failures + ' FAILURES');
process.exit(failures ? 1 : 0);
