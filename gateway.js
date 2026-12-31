#!/usr/bin/env node
/* ============================================================
   输出端网关 · 人机味闸门
   ------------------------------------------------------------
   职责只有一件：拿到模型刚吐出来的一段话，判它像不像"这个人"写的，
   不像就打回，并把"该按什么形状重写"一起吐出来。

   它自己不改写一个字。改写由模型做，网关只放行或打回。

   用法（命令行）：
     node gateway.js --baseline 我的旧文.txt --input 模型输出.txt
     echo "模型输出..." | node gateway.js --baseline 我的旧文.txt
     node gateway.js --baseline 我的旧文.txt --input out.txt --json
     node gateway.js --baseline 我的旧文.txt --input out.txt --emit-prompt

   用法（当库，接进你的项目）：
     const { judge } = require('./gateway.js');
     const r = judge({ baseline: '人写样本全文', output: '模型这段输出' });
     if (!r.pass) { 把 r.reprompt 塞回模型重写 }

   退出码：放行 0，打回 1，输入不合法 2。方便直接拿 if 判。

   引擎来自交付物 你的笔迹.html（extract_engine.py 抽出），
   判定口径与那个页面完全一致：六项指标、中位数配 P5–P95、无分数无等级。
   ============================================================ */

const fs = require('fs');
const E = require('./engine.js');

/* 允许出界几项算放行。
   默认 0：闸门宁可多打回，因为打回的代价是多跑一轮重写，漏检的代价是客户直接看到机器味。
   真实语料实测（31 篇 / 同作者 225 对 / 跨作者 240 对，双向判，见 selftest.js）：
     允许 0 项 → 正常文字被打回 36%，别人的文字被抓到 91%
     允许 1 项 → 正常文字被打回  8%，别人的文字被抓到 75%
     允许 2 项 → 正常文字被打回  0%，别人的文字被抓到 30%
   要松一点用 --max-out 1，但要知道漏检率会涨到四分之一。 */
const DEFAULT_MAX_OUT = 0;

/* 待判文本太短时，中位数和分位区间都不稳定。
   低于这个字数就照判，但会把 lowConfidence 标出来，调用方自己决定要不要采信。 */
const SHORT_WARN = 300;

function readFile(p) {
  return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
}

/* ---------- 核心判定 ---------- */
function judge(opt) {
  const baseline = String(opt.baseline == null ? '' : opt.baseline);
  const output = String(opt.output == null ? '' : opt.output);
  const maxOut = opt.maxOut == null ? DEFAULT_MAX_OUT : opt.maxOut;

  const sb = E.canAnalyzeSample(baseline);
  if (!sb.ok) {
    return {
      pass: false, status: 'bad_baseline', reason: 'baseline_too_short',
      message: '基线样本只有 ' + sb.chars + ' 字，还差 ' + sb.need + ' 字。少于 ' + E.MIN_SAMPLE + ' 字算不出稳定的写法。',
      need: sb.need
    };
  }
  const ob = E.canAnalyzeTarget(output);
  if (!ob.ok) {
    return {
      pass: false, status: 'bad_output', reason: 'output_too_short',
      message: '这段输出只有 ' + ob.chars + ' 字（门槛 ' + E.MIN_TARGET + ' 字），太短判不了。',
      need: ob.need
    };
  }

  const base = E.analyze(baseline);
  const out = E.analyze(output);
  const rows = E.compareRows(base, out);
  const outRows = rows.filter(r => r.out);

  /* 长句：比这个人平时的上限还长的句子。
     这里必须分两类，不能混报：不含任何标点的长串（引用、列表、URL、时间戳拼接）
     也会被切成"一句 700 字"，那不是机器味，是格式。混在一起算就是错误归因。 */
  /* 超过 p95Sent 三倍、或单句超 200 字的，一律不当作"长句"——
     正常中文一句话不会写 200 字，那种长度基本都是引用、列表、链接、
     聊天记录拼接造成的切分假象。算进去会把别人的格式问题记成句子长度问题。 */
  const extremeCap = Math.max(200, base.p95Sent * 3);
  const allLong = out.sents
    .map((s, i) => ({ i, s, n: E.countChars(s) }))
    .filter(x => x.n > base.p95Sent)
    .sort((a, b) => b.n - a.n);
  const longSents = allLong.filter(x => x.n <= extremeCap);
  const longBlobs = allLong.filter(x => x.n > extremeCap);

  const pass = outRows.length <= maxOut;

  const r = {
    pass,
    status: pass ? 'pass' : 'reject',
    outCount: outRows.length,
    maxOut,
    totalRows: rows.length,
    /* 逐项：只给事实，不给好坏。tv=这段实测，区间=你自己的范围 */
    rows: rows.map(x => ({
      metric: x.k, value: +(+x.tv).toFixed(2), lo: +(+x.lo).toFixed(2), hi: +(+x.hi).toFixed(2),
      unit: x.u || '', out: !!x.out
    })),
    outMetrics: outRows.map(x => x.k),
    longSentCount: longSents.length,
    longSentTop: longSents.slice(0, 5).map(x => ({ n: x.n, text: x.s.slice(0, 60) })),
    /* 不含标点的长串单独列，不当成句子长度的证据 */
    blobCount: longBlobs.length,
    blobTop: longBlobs.slice(0, 3).map(x => ({ n: x.n, text: x.s.slice(0, 40) })),
    chars: out.chars,
    sentences: out.nSent,
    lowConfidence: out.chars < SHORT_WARN
  };

  if (!pass) {
    r.reprompt = E.buildSpec(base);          // 给模型的"按这个形状重写"约束
    r.headline = E.headline(base, out);       // 与页面同一句话，口径不漂
  }
  if (r.lowConfidence) {
    r.note = '这段只有 ' + out.chars + ' 字，低于 ' + SHORT_WARN + ' 字，中位数和分位区间都不稳，判得粗。建议把同一版提示词的多条输出合起来一起判。';
  }
  return r;
}

/* ---------- 批量判定：一次会话的多条输出合起来判 ----------
   单条输出判"像不像"只有七成多一点命中，一次就下结论会误事。
   但同一版提示词的多条输出是同一个毛病反复出现，累计起来就压得住：
   一条漏了，五条里很难全漏。这也是接入时该用的方式。 */
function judgeBatch(opt) {
  const outs = (opt.outputs || []).map(String).filter(t => E.canAnalyzeTarget(t).ok);
  if (!outs.length) {
    return { pass: false, status: 'bad_output', reason: 'no_usable_output',
      message: '没有一个可判的输出（每条至少 ' + E.MIN_TARGET + ' 字）' };
  }
  const base = String(opt.baseline || '');
  if (!E.canAnalyzeSample(base).ok) {
    const sb = E.canAnalyzeSample(base);
    return { pass: false, status: 'bad_baseline', reason: 'baseline_too_short',
      message: '基线样本只有 ' + sb.chars + ' 字，还差 ' + sb.need + ' 字。', need: sb.need };
  }

  const per = outs.map(t => judge({ baseline: base, output: t, maxOut: opt.maxOut }));
  const rejected = per.filter(r => !r.pass).length;

  /* 指标累计：哪一项在几条输出里反复出界。反复出现的那几项才是提示词的系统问题，
     只出现一次的是波动。 */
  const tally = {};
  per.forEach(r => (r.outMetrics || []).forEach(m => { tally[m] = (tally[m] || 0) + 1; }));
  const repeated = Object.entries(tally)
    .map(([metric, count]) => ({ metric, count, of: per.length }))
    .sort((a, b) => b.count - a.count);

  const rejectRate = rejected / per.length;
  /* 半数以上被打回，就把这版提示词整体判不通过。 */
  const pass = rejectRate < 0.5;

  return {
    pass,
    status: pass ? 'pass' : 'reject',
    count: per.length,
    rejected,
    rejectRate: +(rejectRate * 100).toFixed(0),
    repeated,
    avgOut: +(per.reduce((a, r) => a + (r.outCount || 0), 0) / per.length).toFixed(2),
    avgChars: Math.round(per.reduce((a, r) => a + (r.chars || 0), 0) / per.length),
    per: per.map((r, i) => ({ i, pass: r.pass, outCount: r.outCount, outMetrics: r.outMetrics })),
    spec: pass ? null : E.buildSpec(E.analyze(base))
  };
}

/* ---------- 命令行 ---------- */
function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : dflt;
}
const has = name => process.argv.includes('--' + name);

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch (e) { return ''; }
}

function main() {
  const basePath = arg('baseline') || arg('b');
  if (!basePath) {
    process.stderr.write('缺 --baseline <人写样本文件>\n用法：node gateway.js --baseline 我的旧文.txt --input 模型输出.txt\n');
    process.exit(2);
  }
  let baseline;
  try { baseline = readFile(basePath); }
  catch (e) { process.stderr.write('读不到基线文件：' + basePath + '\n'); process.exit(2); }

  /* --batch <目录或若干文件>：这版提示词的一批输出，合起来判 */
  const batchArg = arg('batch');
  if (batchArg) {
    let files = [];
    for (const a of process.argv.slice(process.argv.indexOf('--batch') + 1)) {
      if (a.startsWith('--')) break;
      let st; try { st = fs.statSync(a); } catch (e) { continue; }
      if (st.isDirectory()) {
        files.push(...fs.readdirSync(a).filter(f => /\.(txt|md)$/i.test(f)).map(f => require('path').join(a, f)));
      } else files.push(a);
    }
    if (!files.length) { process.stderr.write('--batch 后面没有可读的 .txt/.md 文件或目录\n'); process.exit(2); }
    const r = judgeBatch({ baseline, outputs: files.map(readFile), maxOut: +(arg('max-out', DEFAULT_MAX_OUT)) });
    if (has('json')) { process.stdout.write(JSON.stringify(r, null, 2) + '\n'); }
    else {
      const L = [];
      L.push('批量判定：' + r.count + ' 条，打回 ' + r.rejected + ' 条（' + r.rejectRate + '%）');
      L.push('结论：' + (r.pass ? '这版提示词放行' : '这版提示词不通过'));
      L.push('平均每条出界 ' + r.avgOut + ' 项，平均长度 ' + r.avgChars + ' 字');
      if (r.repeated && r.repeated.length) {
        L.push('');
        L.push('反复出界的指标（出现次数 / 总条数）——这几项是提示词的系统问题，不是波动：');
        r.repeated.forEach(x => L.push('  ' + pad(x.metric, 16) + x.count + '/' + x.of));
      }
      if (!r.pass) L.push('', '打回时带上这段重写约束：在 --batch 上加 --emit-prompt');
      process.stdout.write(L.join('\n') + '\n');
    }
    if (has('emit-prompt')) process.stdout.write((r.spec || '') + '\n');
    process.exit(r.status === 'pass' ? 0 : (r.status === 'reject' ? 1 : 2));
  }

  const inPath = arg('input') || arg('i');
  let output;
  if (inPath) {
    try { output = readFile(inPath); }
    catch (e) { process.stderr.write('读不到输入文件：' + inPath + '\n'); process.exit(2); }
  } else {
    output = readStdin();
    if (!output.trim()) {
      process.stderr.write('没有待判文本。用 --input <文件> 或从标准输入管道喂进来。\n');
      process.exit(2);
    }
  }

  const r = judge({ baseline, output, maxOut: +(arg('max-out', DEFAULT_MAX_OUT)) });

  if (has('json')) {
    process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  } else if (has('emit-prompt')) {
    process.stdout.write(r.pass ? '' : (r.reprompt || '') + '\n');
  } else {
    const L = [];
    L.push('判定：' + (r.pass ? '放行' : '打回') + '（出界 ' + (r.outCount == null ? '-' : r.outCount) + ' 项，允许 ' + r.maxOut + ' 项）');
    if (r.message) L.push(r.message);
    if (r.rows) {
      L.push('');
      L.push(pad('指标', 16) + pad('这段', 16) + '你的范围');
      r.rows.forEach(x => {
        L.push(pad(x.metric, 16) + pad(x.value + x.unit, 16) + x.lo + ' – ' + x.hi + (x.out ? '   ← 出界' : ''));
      });
      L.push('');
      L.push('比你的上限还长的句子：' + r.longSentCount + ' 句');
      r.longSentTop.forEach(x => L.push('  ' + x.n + ' 字｜' + x.text));
      if (r.blobCount) {
        L.push('');
        L.push('另有 ' + r.blobCount + ' 处不含标点的长串（引用、列表、链接之类），没算进句子长度：');
        r.blobTop.forEach(x => L.push('  ' + x.n + ' 字｜' + x.text));
      }
      if (r.headline) L.push('', stripTags(r.headline));
      if (r.note) L.push('', '注意：' + r.note);
      if (!r.pass) L.push('', '打回时带上这段重写约束：node gateway.js ... --emit-prompt');
    }
    process.stdout.write(L.join('\n') + '\n');
  }

  process.exit(r.status === 'pass' ? 0 : (r.status === 'reject' ? 1 : 2));
}

/* 中文按两格算宽度，终端表格才不歪 */
function pad(s, n) {
  s = String(s == null ? '' : s);
  const w = [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
  return s + ' '.repeat(Math.max(0, n - w));
}
function stripTags(s) {
  return String(s).replace(/<[^>]+>/g, '');
}

if (require.main === module) main();
module.exports = { judge, judgeBatch, DEFAULT_MAX_OUT, SHORT_WARN };
