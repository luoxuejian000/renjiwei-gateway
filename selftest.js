#!/usr/bin/env node
/* ============================================================
   网关自检 · 只用真实公开语料，不构造、不拟合
   ------------------------------------------------------------
   跑法：node selftest.js
   语料：你的笔迹_验证/corpus_same_author/ 下 28 篇（鲁迅 15 + 阮一峰 13）
   做什么：leave-one-out 式的两两配对，量网关在不同松紧档位下
           ① 把"同一个人写的"误判成打回的比例（误杀）
           ② 把"另一个人写的"判成打回的比例（命中）
   为什么这么验：网关是闸门，只有这两个数同时给出来，"严不严"才有意义。
                只说命中不说误杀，等于把闸门焊死。

   注意：这里量的是"人 vs 人"。网关真正要拦的"AI vs 人"手上没有带标签的
        真实 AI 文本集，量不了，所以本文件不对 AI 检出率下任何结论。
   ============================================================ */

const fs = require('fs');
const path = require('path');
const E = require('./engine.js');
const { judge } = require('./gateway.js');

const OUT = __dirname;

/* 语料在哪：命令行 --corpus > 环境变量 > 本目录 校准语料/ > 旧布局的上级目录 */
const argv = process.argv.slice(2);
const ci = argv.indexOf('--corpus');
const cands = [];
if (ci > -1 && argv[ci + 1]) cands.push(path.resolve(argv[ci + 1]));
if (process.env.NIDEBIJI_CORPUS) cands.push(path.resolve(process.env.NIDEBIJI_CORPUS));
cands.push(path.join(__dirname, '校准语料'));
cands.push(path.resolve(__dirname, '../你的笔迹_验证/corpus_same_author'));

const ROOT = cands.find(p => fs.existsSync(p));
if (!ROOT) {
  console.error('找不到语料目录。试过这些位置：');
  cands.forEach(p => console.error('  ' + p));
  console.error('\n给法：node selftest.js --corpus /路径/corpus_same_author');
  process.exit(2);
}

/* ---------- 装语料 ---------- */
const docs = [];
for (const au of fs.readdirSync(ROOT)) {
  const dir = path.join(ROOT, au);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!/\.txt$/i.test(f)) continue;
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    const ch = E.countChars(t);
    if (ch < E.MIN_SAMPLE) continue;
    docs.push({ au, name: f.replace(/\.txt$/i, ''), t, chars: ch });
  }
}
if (docs.length < 4) { console.error('可判语料不足 4 篇，停。'); process.exit(2); }

/* ---------- 两两配对 ---------- */
const pairs = [];
for (let i = 0; i < docs.length; i++) {
  for (let j = i + 1; j < docs.length; j++) {
    const a = docs[i], b = docs[j];
    /* 双向都判，任一向出界就算出界——闸门不会指定谁是基线，两边都得算 */
    const r1 = judge({ baseline: a.t, output: b.t, maxOut: 99 });
    const r2 = judge({ baseline: b.t, output: a.t, maxOut: 99 });
    const set = new Set([...(r1.outMetrics || []), ...(r2.outMetrics || [])]);
    pairs.push({ a: a.au + '/' + a.name, b: b.au + '/' + b.name, same: a.au === b.au, n: set.size, metrics: [...set] });
  }
}

const same = pairs.filter(p => p.same);
const cross = pairs.filter(p => !p.same);
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / ((a.length || 1) - 1)); };
const dEff = (mean(cross.map(p => p.n)) - mean(same.map(p => p.n))) /
  Math.sqrt((sd(same.map(p => p.n)) ** 2 + sd(cross.map(p => p.n)) ** 2) / 2);

/* ---------- 各档位 ---------- */
const tiers = [0, 1, 2].map(th => {
  const fa = same.filter(p => p.n > th).length / (same.length || 1) * 100;
  const hit = cross.filter(p => p.n > th).length / (cross.length || 1) * 100;
  return { th, fa, hit, gap: hit - fa };
});

/* ---------- 逐指标：谁在起作用 ---------- */
const metrics = ['句长中位数', '标点密度', '感叹号密度', '书面／文言词', '词汇重复度', '段长中位数'];
const perMetric = metrics.map(m => {
  const s = same.filter(p => p.metrics.includes(m)).length / (same.length || 1) * 100;
  const c = cross.filter(p => p.metrics.includes(m)).length / (cross.length || 1) * 100;
  return { m, s, c, lift: c - s };
}).sort((x, y) => y.lift - x.lift);

/* ---------- 断言 ---------- */
const fails = [];
if (!(dEff >= 0.5)) fails.push('效应量 ' + dEff.toFixed(2) + ' 低于 0.5，这套指标分不开人');
if (!(tiers[0].gap >= 30)) fails.push('最严档位下命中与误杀只差 ' + tiers[0].gap.toFixed(0) + ' 个百分点，判别力不足');
if (!(tiers[0].fa <= 45)) fails.push('最严档位误杀 ' + tiers[0].fa.toFixed(0) + '%，闸门焊死，正常文字会被反复打回');
/* 单调性：放宽阈值，误杀必须下降、命中必须下降，不许出现反着的 */
for (let i = 1; i < tiers.length; i++) {
  if (tiers[i].fa > tiers[i - 1].fa + 0.01) fails.push('阈值放宽后误杀反而升高，逻辑错了');
  if (tiers[i].hit > tiers[i - 1].hit + 0.01) fails.push('阈值放宽后命中反而升高，逻辑错了');
}
/* 至少两项指标在真分人，否则就是靠巧合 */
const strong = perMetric.filter(x => x.lift >= 20).length;
if (strong < 2) fails.push('只有 ' + strong + ' 项指标的区分度超过 20 个百分点，太薄');

/* ---------- 打印 ---------- */
const pad = (s, n) => {
  s = String(s == null ? '' : s);
  const w = [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
  return s + ' '.repeat(Math.max(0, n - w));
};
console.log('');
console.log('网关自检 · 真实语料 ' + docs.length + ' 篇（' + [...new Set(docs.map(d => d.au))].join(' / ') + '）');
console.log('='.repeat(76));
console.log(pad('档位（允许出界几项）', 22) + pad('正常文字被打回', 18) + pad('别人的文字被抓到', 18) + '差');
console.log('-'.repeat(76));
tiers.forEach(t => {
  console.log(pad(t.th + ' 项', 22) + pad(t.fa.toFixed(0) + '%', 18) + pad(t.hit.toFixed(0) + '%', 18) + t.gap.toFixed(0) + ' 个百分点');
});
console.log('-'.repeat(76));
console.log('同作者 ' + same.length + ' 对，平均出界 ' + mean(same.map(p => p.n)).toFixed(2) + ' 项');
console.log('跨作者 ' + cross.length + ' 对，平均出界 ' + mean(cross.map(p => p.n)).toFixed(2) + ' 项');
console.log('效应量 ' + dEff.toFixed(2));
console.log('');
console.log('逐指标（跨作者出现率 − 同作者出现率）');
perMetric.forEach(x => console.log('  ' + pad(x.m, 16) + '同 ' + x.s.toFixed(0) + '%   跨 ' + x.c.toFixed(0) + '%   差 ' + x.lift.toFixed(0)));
console.log('');
if (fails.length) {
  fails.forEach(f => console.log('FAIL  ' + f));
  console.log('\nFAIL  自检不通过');
} else {
  console.log('PASS  自检通过：这套闸门在真实文字上有判别力，且没把正常文字焊死');
}
console.log('');
console.log('边界（必须一起读）：');
console.log('  · 这里量的是"人 vs 人"。"你 vs AI"没有带标签的真实 AI 文本集，一个字都没量，');
console.log('    所以上面这些数字不能当成"AI 检出率"，谁这么用谁就是在骗自己。');
console.log('  · 只有 2 位作者。一位小说、一位技术随笔，差别大，判别力可能被高估。');
console.log('  · 单次判定的漏检率就是表里那列"1 − 命中"。真接入时用 judgeBatch 多条累计。');
console.log('');

/* ---------- 落盘 ---------- */
fs.writeFileSync(path.join(OUT, '校准明细.csv'),
  '\uFEFF配对A,配对B,同作者,出界项数,出界指标\n' +
  pairs.map(p => [p.a, p.b, p.same ? '是' : '否', p.n, p.metrics.join('|')]
    .map(v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\n'),
  'utf8');

const md = [];
md.push('# 网关自检结果（真实语料）');
md.push('');
md.push('语料：' + docs.length + ' 篇公开原文（' + [...new Set(docs.map(d => d.au))].join('、') + '），未生成、未改写。');
md.push('');
md.push('| 允许出界几项 | 正常文字被打回 | 别人的文字被抓到 | 差 |');
md.push('| --- | --- | --- | --- |');
tiers.forEach(t => md.push('| ' + t.th + ' | ' + t.fa.toFixed(0) + '% | ' + t.hit.toFixed(0) + '% | ' + t.gap.toFixed(0) + ' 个百分点 |'));
md.push('');
md.push('同作者 ' + same.length + ' 对平均出界 ' + mean(same.map(p => p.n)).toFixed(2) + ' 项；跨作者 ' + cross.length + ' 对平均出界 ' + mean(cross.map(p => p.n)).toFixed(2) + ' 项；效应量 ' + dEff.toFixed(2) + '。');
md.push('');
md.push('## 逐指标');
md.push('');
md.push('| 指标 | 同作者出现 | 跨作者出现 | 差 |');
md.push('| --- | --- | --- | --- |');
perMetric.forEach(x => md.push('| ' + x.m + ' | ' + x.s.toFixed(0) + '% | ' + x.c.toFixed(0) + '% | ' + x.lift.toFixed(0) + ' |'));
md.push('');
md.push('## 边界');
md.push('');
md.push('- 这里量的是「人 vs 人」。**「你 vs AI」一次都没量**：手上没有带标签的真实 AI 文本集，所以上面这些数字不能当 AI 检出率。');
md.push('- 只有 2 位作者，一位小说、一位技术随笔，差别大，判别力可能被高估。');
md.push('- 单次判定的漏检率 = 100% − 命中率。真接入要用批量累计。');
md.push('');
md.push(fails.length ? '**自检结果：FAIL**' : '**自检结果：PASS**');
md.push('');
fails.forEach(f => md.push('- FAIL：' + f));
fs.writeFileSync(path.join(OUT, '校准结果.md'), md.join('\n'), 'utf8');

process.exit(fails.length ? 1 : 0);
