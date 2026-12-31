/* 人机味闸门 · 闭环功能验收
   判定全部使用真实公开语料（阮一峰 16 篇 / 鲁迅 15 篇，见 校准语料/）。
   唯一构造的样例是「模型腔段落」，只用于验证套话定位与说明书生成，
   不参与任何精度统计——这点在报告里写清楚。 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');

const D = path.join(__dirname, "..", "校准语料");
const rd = (a, b) => fs.readFileSync(path.join(D, a, b), 'utf8');
const PAGE = "file://" + path.join(__dirname, "..", "人机味闸门.html");

const BASE = [rd('阮一峰','周刊371.txt'), rd('阮一峰','周刊374.txt'), rd('阮一峰','周刊375.txt')].join('\n\n');
const PASS_CASE = rd('阮一峰','周刊377.txt');   // 同作者，实测 0 项出界
const FAIL_CASE = rd('鲁迅','呐喊04.txt');      // 跨作者，实测 3 项出界
const FAIL2     = rd('鲁迅','呐喊02.txt');      // 跨作者，实测 2 项出界

/* 构造样例：一段典型的模型腔／公文腔输出 */
const SLOP = `综上所述，这项工作需要从多个维度统筹推进。首先，从经济层面来看，它能够有效回应各方诉求，形成合力。其次，从管理层面来看，系统化的长效机制是落到实处的关键。最后，从社会层面来看，只有不断优化，才能真正实现预期目标。值得注意的是，任何方案都需要在实践中持续完善，切忌空谈。归根结底，我们要以靶向思维把全链条打通，让赋能真正发生。`;

let pass = 0, fail = 0;
const log = [];
function ok(name, cond, extra) {
  if (cond) { pass++; log.push('  ✓ ' + name); }
  else { fail++; log.push('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}

(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium' });
  const errs = [], reqs = [];

  async function fresh(viewport) {
    const p = await b.newPage(viewport || { width: 1280, height: 900 });
    p.on('pageerror', e => errs.push(e.message));
    p.on('request', r => reqs.push(r.url()));
    await p.goto(PAGE, { waitUntil: 'networkidle' });
    return p;
  }
  async function put(p, id, txt) {
    await p.evaluate(([i, t]) => {
      const e = document.getElementById(i); e.value = t;
      e.dispatchEvent(new Event('input'));
    }, [id, txt]);
    await p.waitForTimeout(650);
  }
  const txt = (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).textContent || '', sel);
  const cnt = (p, sel) => p.evaluate(s => document.querySelectorAll(s).length, sel);

  /* ---------- 1. 空态 ---------- */
  let p = await fresh();
  ok('1 空态提示「先贴左边」', (await txt(p, '#hint')) === '先贴左边。');

  /* ---------- 2. 左边不够 300 字 ---------- */
  await put(p, 'base', '短句子。');
  let h = await txt(p, '#hint');
  ok('2 左侧不足时提示还差多少字', /还差 \d+ 字/.test(h), h);

  /* ---------- 3. 左边够、右边空 ---------- */
  await put(p, 'base', BASE);
  h = await txt(p, '#hint');
  ok('3 右侧为空时提示贴右边', h === '把模型那段贴到右边。', h);

  /* ---------- 4. 放行场景（真实同作者） ---------- */
  await put(p, 'out', PASS_CASE);
  let v = await txt(p, '#result');
  ok('4.1 同作者稿判为放行', v.includes('放行') && !v.includes('打回'), v.slice(0, 40));
  ok('4.2 放行时不出说明书', await cnt(p, '#spec') === 0);
  ok('4.3 六项表齐全', await cnt(p, '#result table tbody tr') === 6);
  ok('4.4 放行时不列问题句', await cnt(p, '.odd') === 0);

  /* ---------- 5. 打回场景（真实跨作者） ---------- */
  await put(p, 'out', FAIL_CASE);
  v = await txt(p, '#result');
  ok('5.1 跨作者稿判为打回', v.includes('打回'), v.slice(0, 40));
  ok('5.2 打回时出 3 项', v.includes('出界 3 项'), v.slice(0, 60));
  ok('5.3 打回时给说明书', await cnt(p, '#spec') === 1);
  const spec = await txt(p, '#spec');
  ok('5.4 说明书含六项板块', ['句子长度','停顿节奏','标点','用词','段落','禁止'].every(k => spec.includes(k)), spec.slice(0, 60));
  ok('5.5 说明书含真实数字', /平均每句 \d+ 字/.test(spec));
  ok('5.6 说明书含本人原句样例', spec.includes('照这个手感'), spec.slice(-200, -100));
  ok('5.7 说明书要求只输出正文', spec.includes('只输出重写后的正文'));
  /* 说明书里要不要带问题句清单，取决于这篇有没有单句露馅。两样都要对上，
     不能为了好看硬塞几句进去 —— 鲁迅这类是整篇密度出区，本来就没有问题句。 */
  const odd0 = await cnt(p, '.odd li');
  ok('5.8 有单句问题才进说明书，没有就不进', (odd0 > 0) === spec.includes('这几句必须动'), '问题句 ' + odd0 + ' 条');
  ok('5.9 没单句问题时说清是整篇问题', odd0 > 0 || (await txt(p, '#result')).includes('整篇的密度'));

  /* ---------- 6. 套话定位（构造样例） ---------- */
  await put(p, 'out', SLOP);
  const oddHtml = await p.evaluate(() => {
    const l = document.querySelector('.odd'); return l ? l.innerText : '';
  });
  ok('6.1 模型腔段落被判打回', (await txt(p, '#result')).includes('打回'));
  ok('6.2 挑出问题句', oddHtml.length > 0);
  ok('6.3 命中套话特征', /综上所述|系统化|归根结底|靶向|赋能|不断优化|预期目标/.test(oddHtml), oddHtml.slice(0, 80));
  const oddN = await cnt(p, '.odd li');
  ok('6.4 问题句数量不超 6 条', oddN > 0 && oddN <= 6, '实际 ' + oddN);

  /* ---------- 7. 复判：通过 ---------- */
  await put(p, 'out', FAIL_CASE);
  await put(p, 'rewrite', PASS_CASE);
  let v2 = await txt(p, '#result2');
  ok('7.1 复判显示放行', v2.includes('复判：放行'), v2.slice(0, 40));
  ok('7.2 对比表 6 行', await cnt(p, '#result2 table tbody tr') === 6);
  const fixed = await cnt(p, '#result2 .tag.fix');
  ok('7.3 首轮 3 项全部标为已修好', fixed === 3, '实际 ' + fixed);
  ok('7.4 放行后给复制定稿', await cnt(p, '#copyFinal') === 1);

  /* ---------- 8. 复判：仍不过 ---------- */
  await put(p, 'rewrite', FAIL2);
  v2 = await txt(p, '#result2');
  ok('8.1 复判显示还差 2 项', v2.includes('还差 2 项'), v2.slice(0, 40));
  const out2 = await cnt(p, '#result2 .tag:not(.fix)');
  ok('8.2 逐项标出仍出界的项', out2 === 2, '实际 ' + out2);
  ok('8.3 仍不过时不给复制定稿', await cnt(p, '#copyFinal') === 0);
  ok('8.4 仍不过时给出再改一轮的指示', v2.includes('再改一轮'));
  ok('8.5 复判内容不污染首轮区', (await txt(p, '#result')).includes('打回　出界 3 项'));

  /* ---------- 9. 改回候选会重算 ---------- */
  await put(p, 'out', PASS_CASE);
  ok('9.1 候选换成合格稿后转放行', (await txt(p, '#result')).includes('放行'));
  await put(p, 'rewrite', '');
  ok('9.2 清空复判区后复判结果消失', (await txt(p, '#result2')) === '');

  /* ---------- 10. 移动端 ---------- */
  await p.close();
  p = await fresh({ width: 390, height: 844 });
  await put(p, 'base', BASE);
  await put(p, 'out', FAIL_CASE);
  await put(p, 'rewrite', FAIL2);
  let ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok('10.1 手机端无横向溢出', ov <= 1, '溢出 ' + ov + 'px');
  const btnW = await p.evaluate(() => {
    const b = document.querySelector('#copySpec'); if (!b) return -1;
    const r = b.getBoundingClientRect(); return Math.round(r.width);
  });
  ok('10.2 手机端说明书按钮满宽可点', btnW > 300, '宽 ' + btnW);
  await p.screenshot({ path: '手机端打回.png', fullPage: false });

  /* ---------- 11. 零联网 ---------- */
  /* 只允许字体：miaoda.feishu.cn 的 CSS 与 sf3-scmcdn-cn.feishucdn.com 的 woff2。
     除此之外任何请求都算「在偷偷联网」，必须为零。 */
  const fontHost = u => u.includes('miaoda.feishu.cn') || u.includes('feishucdn.com');
  const outside = reqs.filter(u => !u.startsWith('file://') && !fontHost(u));
  ok('11.1 除字体外无任何外部请求', outside.length === 0, outside.slice(0, 3).join(' '));
  /* 先排除 file://，否则 /home/user/Doubao/chats/ 里的 chats 会撞上 chat */
  const dataReq = reqs.filter(u => !u.startsWith('file://') && /\/api|openai|anthropic|complet|chat|model|llm|token/i.test(u));
  ok('11.3 没有任何指向模型的请求', dataReq.length === 0, dataReq.slice(0, 3).join(' '));
  ok('11.2 无 JS 报错', errs.length === 0, errs.slice(0, 2).join(' | '));

  /* ---------- 12. 两份产物一致 ---------- */
  const a1 = fs.readFileSync('/home/user/Doubao/chats/38403325954/人机味网关/人机味闸门.html', 'utf8');
  const a2 = fs.readFileSync('/home/user/Doubao/chats/38403325954/人机味网关/index.html', 'utf8');
  ok('12.1 两份产物字节一致', a1 === a2);

  await b.close();
  console.log(log.join('\n'));
  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  fs.writeFileSync('测试结果.txt', log.join('\n') + '\n\n通过 ' + pass + ' / 失败 ' + fail + '\n');
  process.exit(fail ? 1 : 0);
})();
