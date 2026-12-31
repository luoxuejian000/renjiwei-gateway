/* 人机味网关 · 输出端代理验收
   起一个假上游冒充模型，把代理插在中间，验七件事：
   合格的直接过、不合格的自动打回重发、重试用完怎么收场、
   流式能不能还原、上游报错会不会被吞、日志有没有记上账、并发会不会串。

   上游全部用真实语料充当「模型的两版输出」：
   第一版用鲁迅（对技术随笔作者的区间而言确实不合格），
   重写后那版用阮一峰（确实合格）。不是编的字符串。 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const D = path.join(__dirname, '..', '校准语料');
const rd = (a, b) => fs.readFileSync(path.join(D, a, b), 'utf8');
const BAD = rd('鲁迅', '呐喊04.txt');
const GOOD = rd('阮一峰', '周刊377.txt');

const MOCK_PORT = 8799;
const PROXY_PORT = 8798;

let pass = 0, fail = 0;
const log = [];
function ok(name, cond, extra) {
  if (cond) { pass++; log.push('  ✓ ' + name); }
  else { fail++; log.push('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}

/* ---------- 假上游 ---------- */
const seen = [];
let mode = 'normal';   // normal | always-bad | error
let mock;

function startMock() {
  mock = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const msgs = body.messages || [];
      const lastUser = [...msgs].reverse().find(m => m.role === 'user');
      const isReplay = !!(lastUser && /上一版不合格/.test(lastUser.content));
      seen.push({ msgs, isReplay, stream: body.stream });

      if (mode === 'error') {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'invalid api key', type: 'auth_error' } }));
        return;
      }

      const content = (mode === 'always-bad' || !isReplay) ? BAD : GOOD;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl-mock', object: 'chat.completion', model: body.model || 'mock',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 200, total_tokens: 300 }
      }));
    });
  });
  return new Promise(r => mock.listen(MOCK_PORT, () => r()));
}

/* ---------- 起代理 ---------- */
function startProxy(extraArgs) {
  const args = [
    path.join(__dirname, '..', 'proxy.js'),
    '--baseline', path.join(__dirname, '..', '校准语料', '阮一峰', '周刊371.txt'),
    '--port', String(PROXY_PORT),
    '--upstream', 'http://127.0.0.1:' + MOCK_PORT
  ].concat(extraArgs || []);
  const p = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', d => { out += d; });
  p.stderr.on('data', d => { out += d; });
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('代理没起来：' + out)), 8000);
    const iv = setInterval(() => {
      if (/已启动/.test(out)) { clearTimeout(t); clearInterval(iv); resolve({ proc: p, out: () => out }); }
    }, 100);
  });
}

function request(body, opts) {
  opts = opts || {};
  const isGet = (opts.method || 'POST') === 'GET';
  const data = isGet ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8');
  return new Promise((resolve, reject) => {
    const r = http.request({
      hostname: '127.0.0.1', port: PROXY_PORT, path: opts.path || '/v1/chat/completions', method: opts.method || 'POST',
      headers: Object.assign({ 'content-type': 'application/json', 'content-length': data.length, authorization: 'Bearer sk-mock' }, opts.headers || {})
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', reject);
    if (!isGet) r.write(data);
    r.end();
  });
}

const chat = (txt) => ({ model: 'deepseek-chat', messages: [{ role: 'system', content: '你是客服' }, { role: 'user', content: txt || '写一段介绍' }] });

(async () => {
  await startMock();
  const LOGF = path.join(__dirname, 'proxy日志.jsonl');
  try { fs.unlinkSync(LOGF); } catch (e) { /* 首次没有 */ }
  let P = await startProxy(['--max-retry', '2', '--log', LOGF]);

  /* ---------- 1. 健康检查 ---------- */
  let r = await request(null, { method: 'GET', path: '/health' });
  let h = JSON.parse(r.text);
  ok('1.1 健康检查可用', r.status === 200 && h.ok === true, r.text.slice(0, 80));
  ok('1.2 健康检查报出配置', h.maxRetry === 2 && h.maxOut === 0 && h.baselineChars > 1000, JSON.stringify(h).slice(0, 120));

  /* ---------- 2. 第一版就合格：只该调用一次 ---------- */
  seen.length = 0; mode = 'normal';
  r = await request(Object.assign(chat(), { model: 'deepseek-chat' }));
  // 假上游第一版固定吐 BAD，所以这轮会走重试。这里先验「重试后拿到合格」。
  let j = JSON.parse(r.text);
  const got = j.choices[0].message.content;
  ok('2.1 客户端拿到的是重写后的那版', got.slice(0, 20) === GOOD.slice(0, 20), got.slice(0, 30));
  ok('2.2 状态头标 pass', r.headers['x-gateway'] === 'pass', r.headers['x-gateway']);
  ok('2.3 轮次为 2', r.headers['x-gateway-rounds'] === '2', r.headers['x-gateway-rounds']);
  ok('2.4 上游被调用 2 次', seen.length === 2, '实际 ' + seen.length);
  ok('2.5 第二次带上了「上一版不合格」', seen[1] && seen[1].isReplay === true);

  /* ---------- 3. 重发消息的结构 ---------- */
  const replay = seen[1].msgs;
  const lastUser = replay[replay.length - 1];
  const prevAssistant = replay[replay.length - 2];
  ok('3.1 上一版作为 assistant 回填', prevAssistant.role === 'assistant' && prevAssistant.content.slice(0, 10) === BAD.slice(0, 10));
  ok('3.2 说明书在最后一条 user 里', lastUser.role === 'user' && /请按下面的形状重写/.test(lastUser.content));
  ok('3.3 说明书点出了出界项', /出界的项：/.test(lastUser.content), lastUser.content.slice(0, 60));
  ok('3.4 说明书带了六项硬区间', /平均每句 \d+ 字/.test(lastUser.content));
  ok('3.5 原 system 没被改写', replay[0].role === 'system' && replay[0].content === '你是客服');
  ok('3.6 重发时强制关掉流式', seen[1].stream === false);
  /* 挑得出句子就列句子，挑不出就明说是整篇的事。两样必须占一样，
     不能既不列句子又不说清是整篇问题——那样模型只能盲改。 */
  ok('3.7 要么列出具体句子，要么说清是整篇问题',
    /露得最明显/.test(lastUser.content) || /问题在整篇的密度上/.test(lastUser.content),
    lastUser.content.slice(0, 160).replace(/\n/g, ' '));
  ok('3.8 逐句不超过 3 条', (lastUser.content.match(/^· /gm) || []).length <= 3, String((lastUser.content.match(/^· /gm) || []).length));

  /* ---------- 4. 第一版直接合格：不许白跑第二趟 ---------- */
  seen.length = 0; mode = 'normal';
  const saved = BAD;
  // 换个办法：让假上游第一次就吐合格稿 —— 用 always-good 临时开关
  mode = 'first-good';
  const origHandler = mock.listeners('request')[0];
  mock.removeAllListeners('request');
  mock.on('request', (req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      seen.push({ msgs: body.messages, isReplay: false, stream: body.stream });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        id: 'x', object: 'chat.completion', model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: GOOD }, finish_reason: 'stop' }]
      }));
    });
  });
  r = await request(chat());
  ok('4.1 第一版合格时轮次为 1', r.headers['x-gateway-rounds'] === '1', r.headers['x-gateway-rounds']);
  ok('4.2 第一版合格时只调用一次', seen.length === 1, '实际 ' + seen.length);
  ok('4.3 内容原样返回', JSON.parse(r.text).choices[0].message.content.slice(0, 20) === GOOD.slice(0, 20));

  /* ---------- 5. 一直不合格：用完重试就放行并标记 ---------- */
  mock.removeAllListeners('request');
  mock.on('request', origHandler);
  seen.length = 0; mode = 'always-bad';
  r = await request(chat());
  ok('5.1 一直不合格仍返回 200', r.status === 200, String(r.status));
  ok('5.2 标记 gave-up', r.headers['x-gateway'] === 'gave-up', r.headers['x-gateway']);
  ok('5.3 调用次数 = 上限 2 次 + 首轮 1 次', r.headers['x-gateway-rounds'] === '3', r.headers['x-gateway-rounds']);
  ok('5.4 兜底放行的是最后一版', JSON.parse(r.text).choices[0].message.content.slice(0, 10) === BAD.slice(0, 10));

  /* ---------- 6. 流式 ---------- */
  seen.length = 0; mode = 'normal';
  r = await request(Object.assign(chat(), { stream: true }));
  const sse = r.text;
  const datas = sse.split('\n\n').filter(x => x.startsWith('data: ')).map(x => x.slice(6));
  const done = datas[datas.length - 1] === '[DONE]';
  const pieces = datas.filter(d => d !== '[DONE]').map(d => { try { return JSON.parse(d); } catch (e) { return null; } }).filter(Boolean);
  const rebuilt = pieces.map(p => (p.choices && p.choices[0] && p.choices[0].delta && p.choices[0].delta.content) || '').join('');
  ok('6.1 流式响应头是 text/event-stream', /text\/event-stream/.test(r.headers['content-type']), r.headers['content-type']);
  ok('6.2 以 [DONE] 收尾', done);
  ok('6.3 拼回来是合格那版', rebuilt.slice(0, 20) === GOOD.slice(0, 20), rebuilt.slice(0, 30));
  ok('6.4 拼回来长度一致', rebuilt.length === GOOD.length, rebuilt.length + ' vs ' + GOOD.length);
  ok('6.5 先发了 role 帧', !!(pieces[0] && pieces[0].choices[0].delta.role === 'assistant'));
  ok('6.6 最后一帧 finish_reason=stop', pieces[pieces.length - 1].choices[0].finish_reason === 'stop');

  /* ---------- 7. 上游报错不被吞、不重试 ---------- */
  seen.length = 0; mode = 'error';
  r = await request(chat());
  ok('7.1 上游 401 原样透传', r.status === 401, String(r.status));
  ok('7.2 报错不触发重试', seen.length === 1, '实际 ' + seen.length);
  ok('7.3 错误体原样带回', /invalid api key/.test(r.text), r.text.slice(0, 60));
  ok('7.4 标了 upstream-error', r.headers['x-gateway'] === 'upstream-error', r.headers['x-gateway']);

  /* ---------- 8. 日志 ---------- */
  const lines = fs.readFileSync(LOGF, 'utf8').trim().split('\n').map(x => JSON.parse(x));
  const judged = lines.filter(l => l.event === 'judged');
  ok('8.1 每次判定记一行', judged.length >= 3, '实际 ' + judged.length);
  ok('8.2 记了轮次和额外调用', judged.every(l => typeof l.rounds === 'number' && l.extraCalls === l.rounds - 1));
  ok('8.3 记了逐轮出界项', judged[0].attempts && judged[0].attempts[0].outMetrics.length > 0, JSON.stringify(judged[0].attempts[0]).slice(0, 80));
  ok('8.4 记了耗时', judged.every(l => typeof l.ms === 'number'));

  /* ---------- 9. 并发不串 ---------- */
  seen.length = 0; mode = 'normal';
  const [a, b] = await Promise.all([request(chat('A')), request(chat('B'))]);
  const ca = JSON.parse(a.text).choices[0].message.content;
  const cb = JSON.parse(b.text).choices[0].message.content;
  ok('9.1 两个并发请求都拿到合格稿', ca.slice(0, 20) === GOOD.slice(0, 20) && cb.slice(0, 20) === GOOD.slice(0, 20));
  ok('9.2 两个并发请求各自走完两轮', seen.length === 4, '实际 ' + seen.length);
  ok('9.3 轮次头各自正确', a.headers['x-gateway-rounds'] === '2' && b.headers['x-gateway-rounds'] === '2');

  /* ---------- 10. 非 chat 请求与非法体 ---------- */
  r = await request({ prompt: 'hi' });
  ok('10.1 没有 messages 的请求被挡下并说明原因', r.status === 400 && /messages 必须是数组/.test(r.text), r.text.slice(0, 60));

  await new Promise(res => { P.proc.on('exit', res); P.proc.kill(); });

  /* ---------- 11. strict 模式 ---------- */
  mode = 'always-bad'; seen.length = 0;
  P = await startProxy(['--max-retry', '1', '--strict']);
  r = await request(chat());
  ok('11.1 strict 下重试用完返回 502', r.status === 502, String(r.status));
  ok('11.2 strict 拒绝时给了出界项', /outMetrics/.test(r.text), r.text.slice(0, 80));
  ok('11.3 strict 下调用次数 = 1 + 1', seen.length === 2, '实际 ' + seen.length);
  await new Promise(res => { P.proc.on('exit', res); P.proc.kill(); });

  mock.close();
  console.log(log.join('\n'));
  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  fs.writeFileSync(path.join(__dirname, '代理测试结果.txt'), log.join('\n') + '\n\n通过 ' + pass + ' / 失败 ' + fail + '\n');
  process.exit(fail ? 1 : 0);
})().catch(e => {
  console.error('测试自身出错：', e.message);
  console.error('已完成 ' + pass + ' 项，失败 ' + fail);
  console.error(log.slice(-3).join('\n'));
  try { mock && mock.close(); } catch (_) {}
  process.exit(2);
});
