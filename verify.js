// 演説ジェネレーターの検証: 語彙データの形式と、chant-engine 結合での生成構造（v0.8.1: 原文の構成・量・後半つき＋広い池）。
// 使い方: node verify.js（chant-engine のチェックアウトが必要）
const fs = require('fs');
const path = require('path');
const { createChantEngine } = require(path.join(__dirname, 'chant-engine', 'engine.js'));
const { speechConfig, speechPools } = require(path.join(__dirname, 'chant-engine', 'adapters', 'speech.js'));

const DATA = eval(fs.readFileSync(path.join(__dirname, 'data.js'), 'utf-8') + '\n; data');

let failures = 0;
function check(name, cond, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  if (!cond) failures++;
}

// --- データ形式 ---
check('題材が3件以上', DATA.length >= 3, DATA.length + '件');
DATA.forEach((row) => {
  const frames = ['kinds', 'places', 'scenes', 'epithets', 'asks', 'troops', 'remind', 'finale2'];
  check(row.name + ': 必須キーがそろっている', !!(row.name && row.cat && row.result && row.fellows && row.endure && frames.every((f) => Array.isArray(row[f]))));
  const endureArr = Array.isArray(row.endure) ? row.endure : [row.endure];
  check(row.name + ': 候補数（様態16／場所20／情景28／形容4+／問い5／堪え3／精鋭6／思い出4／号令6）',
    row.kinds.length === 16 && row.places.length === 20 && row.scenes.length >= 28 && row.epithets.length >= 4
      && row.asks.length === 5 && endureArr.length === 3 && row.troops.length === 6
      && row.remind.length === 4 && row.finale2.length === 6,
    [row.kinds.length, row.places.length, row.scenes.length, row.epithets.length, row.asks.length, endureArr.length, row.troops.length, row.remind.length, row.finale2.length].join('/'));
  check(row.name + ': 場所は全て「で」で終わる', row.places.every((p) => p.endsWith('で')));
  const ENDINGS = ['心がおどる', '感動すら覚える', '胸がすく', 'たまらない', '最高だ', '絶頂すら覚える', '悲しいものだ', '屈辱の極みだ'];
  check(row.name + ': 情景は「好きだ」で終わるか既知の受けの言葉を含む',
    row.scenes.every((s) => s.endsWith('好きだ') || ENDINGS.some((e) => s.includes(e))));
  const sceneRank = (s) => {
    const t = String(s).replace(/[！!。\s]+$/, '');
    if (t.endsWith('屈辱の極みだ')) return 9;
    if (t.includes('悲しいものだ')) return 8;
    if (t.endsWith('絶頂すら覚える')) return 7;
    if (t.endsWith('最高だ')) return 6;
    if (t.endsWith('たまらない')) return 5;
    if (t.endsWith('感動すら覚える')) return 4;
    if (t.endsWith('胸がすく')) return 3;
    if (t.endsWith('心がおどる')) return 2;
    if (t.endsWith('好きだ')) return 1;
    return 0;
  };
  check(row.name + ': 情景は「好きだ」の反復を挟みつつ、高まる受けが弧の順（おどる→胸がすく→感動→たまらない→最高→絶頂→悲しい→屈辱）に並び、屈辱で終わる',
    row.scenes.filter((s) => sceneRank(s) >= 2).every((s, i, a) => i === 0 || sceneRank(a[i - 1]) <= sceneRank(s))
      && row.scenes[row.scenes.length - 1].endsWith('屈辱の極みだ'));
  check(row.name + ': 情景には「胸がすく」が含まれる（感情の弧の段を欠かさない）',
    row.scenes.some((s) => s.replace(/[！!。\s]+$/, '').endsWith('胸がすく')));
  check(row.name + ': 情景の受けは4種以上あり、やられる側（悲しい／屈辱）も入る',
    new Set(row.scenes.map((s) => (s.endsWith('好きだ') ? '好きだ' : ENDINGS.find((e) => s.includes(e))))).size >= 4
      && row.scenes.some((s) => s.includes('悲しいものだ') || s.includes('屈辱の極みだ')));
  check(row.name + ': 問いは全て「望むか？」で終わる', row.asks.every((a) => a.endsWith('望むか？')));
  let dup = 0;
  frames.forEach((f) => { if (new Set(row[f]).size !== row[f].length) dup++; });
  if (new Set(endureArr).size !== endureArr.length) dup++;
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
    if (lines.length !== 11) ok = false;
    if (lines[0][0] !== '諸君 私は' + row.name + 'が好きだ') ok = false;
    if (lines[0][2] !== '諸君 私は' + row.name + 'が大好きだ') ok = false;
    if (lines[4] !== '『' + row.name + '！ ' + row.name + '！ ' + row.name + '！』') ok = false;
    if (lines[5] !== 'よろしい ならば' + row.result + 'だ') ok = false;
    if (lines[1][lines[1].length - 1] !== 'この世で行われる ありとあらゆる' + row.name + 'が大好きだ') ok = false;
    if (!Array.isArray(values[0]) || values[0].length !== 8) ok = false;
    if (!Array.isArray(values[1]) || values[1].length !== 10) ok = false;
    if (!Array.isArray(values[2]) || values[2].length < 10 || values[2].length > 13) ok = false;
    if (!values[2][values[2].length - 1].includes('屈辱の極みだ')) ok = false; // 情景は必ず屈辱で締める（v0.13.0 ensureKeys）
    // 高まる受けは各1回まで（同じ受けが連続・重複しない。v0.15.1）
    const ENDINGS2 = ['心がおどる', '感動すら覚える', '胸がすく', 'たまらない', '最高だ', '絶頂すら覚える', '悲しいものだ', '屈辱の極みだ'];
    const eKeys = values[2].map((s) => (s.endsWith('好きだ') ? null : ENDINGS2.find((e) => s.includes(e)))).filter(Boolean);
    if (new Set(eKeys).size !== eKeys.length) ok = false;
    if (!values[2].some((s) => s.includes('悲しいものだ'))) ok = false;
    if (new Set(values[0]).size !== values[0].length || new Set(values[1]).size !== values[1].length || new Set(values[2]).size !== values[2].length) ok = false;
    if (!lines[3][0].includes(row.name + 'を') || !lines[3][0].includes(row.name + 'を望んでいる')) ok = false;
    const orderedSubset = (drawn, pool) => {
      const idx = drawn.map((d) => pool.indexOf(d));
      return idx.every((v) => v >= 0) && idx.every((v, i) => i === 0 || idx[i - 1] < v);
    };
    if (lines[3].length !== 6 || !orderedSubset(lines[3].slice(3), row.asks)) ok = false;
    const endurePool = Array.isArray(row.endure) ? row.endure : [row.endure];
    if (lines[6].length !== 2 || !endurePool.includes(lines[6][1])) ok = false;
    if (lines[7][0] !== '大' + row.result + 'を！！' || lines[7][1] !== '一心不乱の大' + row.result + 'を！！') ok = false;
    if (lines[8].length !== 3 || !orderedSubset(lines[8], row.troops)) ok = false;
    if (lines[9].length !== 5 || !orderedSubset(lines[9].slice(2, 4).map((s) => s.replace(/^連中に/, '').replace(/を思い出させよう$/, '')), row.remind)) ok = false;
    if (!speechPools.REMIND_OPEN1.includes(lines[9][0]) || !speechPools.REMIND_OPEN2.includes(lines[9][1]) || !speechPools.REMIND_CLOSE.includes(lines[9][4])) ok = false;
    if (lines[10].length !== 4 || !orderedSubset(lines[10].slice(0, 3), row.finale2)) ok = false;
    if (lines[10][lines[10].length - 1] !== 'さぁ諸君 地獄の' + row.result + 'を作るぞ') ok = false;
  }
  check(row.name + ': 40回生成で型が崩れない', ok);
  const share = e.encodeShare();
  const e2 = createChantEngine(speechConfig(DATA, { rng: seeded(3) }));
  check(row.name + ': 共有URLの往復', e2.decodeShare(share) && JSON.stringify(e2.slotValues()) === JSON.stringify(e.slotValues()));
  check(row.name + ': 群衆の声は crowd', e.getVoices()[4] === 'crowd');
});

// データを破壊しない改訂の代用: 列挙・情景の池を逆順にした新版へ、編集を含む旧版の台本を渡す。
{
  const old = createChantEngine(speechConfig(DATA, { rng: seeded(226) }));
  old.rollAll(); old.setEdit(4, ['会場の声', '二行目です。']);
  const wanted = old.getLines();
  const later = DATA.map(row => ({ ...row, kinds: row.kinds.slice().reverse(), scenes: row.scenes.slice().reverse() }));
  const next = createChantEngine(speechConfig(later));
  check('旧v1リンクは位置情報として今も開けるが、変更前の本文には戻せない',
    next.decodeShare(old.encodeShare()) && JSON.stringify(next.getLines()[2]) !== JSON.stringify(wanted[2]));
  check('v2リンクは候補改訂後も全11節・群衆の複数行編集・固定を復元',
    next.decodeShare(old.encodeSnapshot()) && JSON.stringify(next.getLines()) === JSON.stringify(wanted) && next.isLocked(4));
  const history = next.historyLength();
  check('壊れたv2は台本やUndoを変更しない',
    !next.decodeShare('v2.not-a-snapshot') && JSON.stringify(next.getLines()) === JSON.stringify(wanted) && next.historyLength() === history);
}

console.log(failures === 0 ? '\nALL PASS' : '\n' + failures + ' FAILURES');
process.exit(failures ? 1 : 0);
