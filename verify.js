// 演説ジェネレーター（試作）の検証: 語彙データの形式と、chant-engine 結合での生成構造。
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
  const frames = ['times', 'places', 'scenes1', 'scenes2', 'epithets'];
  check(row.name + ': 必須キーがそろっている', !!(row.name && row.result && row.fellows && frames.every((f) => Array.isArray(row[f]))));
  check(row.name + ': 候補数（時5+／場所5+／情景4+／形容4+）',
    row.times.length >= 5 && row.places.length >= 5 && row.scenes1.length >= 4 && row.scenes2.length >= 4 && row.epithets.length >= 4,
    [row.times.length, row.places.length, row.scenes1.length, row.scenes2.length, row.epithets.length].join('/'));
  check(row.name + ': 場所は全て「で」で終わる', row.places.every((p) => p.endsWith('で')));
  check(row.name + ': 情景1は「好きだ」で終わる', row.scenes1.every((s) => s.endsWith('好きだ')));
  check(row.name + ': 情景2は「心がおどる」か「感動すら覚える」を含む', row.scenes2.every((s) => s.includes('心がおどる') || s.includes('感動すら覚える')));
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
    if (lines[0][0] !== '諸君 私は' + row.name + 'が好きだ') ok = false;
    if (lines[0][2] !== '諸君 私は' + row.name + 'が大好きだ') ok = false;
    if (lines[6] !== '（' + row.name + '！ ' + row.name + '！ ' + row.name + '！）') ok = false;
    if (lines[7] !== 'よろしい ならば' + row.result + 'だ') ok = false;
    if (!Array.isArray(values[0]) || values[0].length < 2 || values[0].length > 3) ok = false;
    if (!Array.isArray(values[1]) || values[1].length < 2 || values[1].length > 5) ok = false;
    if (new Set(values[0]).size !== values[0].length || new Set(values[1]).size !== values[1].length) ok = false;
    if (!lines[5][0].includes(row.name + 'を') || !lines[5][0].includes(row.name + 'を望んでいる')) ok = false;
  }
  check(row.name + ': 40回生成で型が崩れない', ok);
  const share = e.encodeShare();
  const e2 = createChantEngine(speechConfig(DATA, { rng: seeded(3) }));
  check(row.name + ': 共有URLの往復', e2.decodeShare(share) && JSON.stringify(e2.slotValues()) === JSON.stringify(e.slotValues()));
  check(row.name + ': 群衆の声は crowd', e.getVoices()[6] === 'crowd');
});

console.log(failures === 0 ? '\nALL PASS' : '\n' + failures + ' FAILURES');
process.exit(failures ? 1 : 0);
