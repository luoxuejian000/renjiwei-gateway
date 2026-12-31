#!/usr/bin/env node
/* 人机味网关 · 输出端中间层（proxy）
   ------------------------------------------------------------
   把闸门插在「模型 → 终端用户」之间，全程自动，人不用管：

       客户端 ──→ 本进程 ──→ 上游模型（DeepSeek / 通义 / 任何 OpenAI 兼容接口）
                    │            ↑
                    │            └── 不合格就带说明书重发（最多 max-retry 次）
                    └── 合格才把这一版交给客户端

   客户端只需要把 base_url 指过来，其余一个字都不改：

       # 原来
       base_url = https://api.deepseek.com/v1
       # 改成
       base_url = http://127.0.0.1:8787/v1

   用法
   ------------------------------------------------------------
     node proxy.js --baseline 品牌话术.txt
     node proxy.js --baseline 品牌话术.txt --port 8787 \
                   --upstream https://api.deepseek.com --max-retry 2 --log 闸门日志.jsonl

   参数
     --baseline <文件>   必需。这个「人/这个品牌」该有的说话样本，至少 300 字。
     --port <端口>       默认 8787。
     --host <地址>       默认 127.0.0.1（只听本机）。代理不校验 key，别随手开 0.0.0.0。
     --upstream <url>    上游地址，默认 https://api.deepseek.com。
     --max-retry <n>     打回后最多重发几次，默认 2。
     --max-out <n>       允许出界几项，默认 0（严）。调松要用 --max-out 1。
     --log <文件>        每次请求的判定记一行 JSONL，便于事后查账。
     --strict            重试用完仍不合格时返回 502，而不是放行。
     --baseline-map <文件>  可选。按 model 名分配不同基线的 JSON，见 README。

   成本说明（必须看懂再用）
   ------------------------------------------------------------
   闸门自身不调用任何模型，纯本地计算，不额外花钱。
   但「打回重发」是真调用：每打回一次，上游就多跑一次，按上游的价计 token。
   实测 0 项严格档下正常文字有 36% 会被打回，所以平均每个请求多 0.36 次调用。
   想省钱就 --max-out 1（误杀降到 8%），代价是漏检升到 25%。
*/
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { judge } = require('./gateway.js');
const E = require('./engine.js');

/* ---------- 参数 ---------- */
function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : dflt;
}
const has = name => process.argv.includes('--' + name);

const PORT = +(arg('port', 8787));
/* 默认只听本机。这个代理不校验 Authorization，只把客户端的 key 透传给上游——
   一旦挂到 0.0.0.0，同网段任何人都能白用你的 key。要跨机就显式 --host 内网地址，
   并且自己在前面套一层鉴权。 */
const HOST = arg('host', '127.0.0.1');
const UPSTREAM = arg('upstream', 'https://api.deepseek.com');
const BASELINE_PATH = arg('baseline');
const BASELINE_MAP_PATH = arg('baseline-map');
const MAX_RETRY = Math.max(0, +(arg('max-retry', 2)));
const MAX_OUT = +(arg('max-out', 0));
const LOG_PATH = arg('log', '');
const STRICT = has('strict');
const UPSTREAM_TIMEOUT = +(arg('timeout', 120000));

/* ---------- 基线 ---------- */
function readText(p) { return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''); }

let BASELINE = '';
let BASELINE_MAP = null;
if (BASELINE_PATH) BASELINE = readText(BASELINE_PATH);
if (BASELINE_MAP_PATH) {
  const raw = JSON.parse(readText(BASELINE_MAP_PATH));
  BASELINE_MAP = {};
  for (const k of Object.keys(raw)) BASELINE_MAP[k] = readText(path.resolve(path.dirname(BASELINE_MAP_PATH), raw[k]));
}
function baselineFor(model) {
  if (BASELINE_MAP) {
    if (BASELINE_MAP[model]) return BASELINE_MAP[model];
    const hit = Object.keys(BASELINE_MAP).find(k => model && model.includes(k));
    if (hit) return BASELINE_MAP[hit];
  }
  return BASELINE;
}

/* ---------- 上游调用 ---------- */
function upstreamUrl(p) {
  const u = new URL(UPSTREAM);
  const base = u.pathname.replace(/\/+$/, '');
  let target = p;
  /* 上游已经带 /v1 就别重复拼 */
  if (/\/v\d+$/.test(base) && /^\/v\d+\//.test(target)) target = target.replace(/^\/v\d+/, '');
  u.pathname = base + target;
  return u;
}

function callUpstream(reqHeaders, payload, reqPath) {
  return new Promise((resolve, reject) => {
    const u = upstreamUrl(reqPath);
    const isHttps = u.protocol === 'https:';
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const headers = {
      'content-type': 'application/json',
      'content-length': body.length,
      'accept': 'application/json'
    };
    if (reqHeaders['authorization']) headers['authorization'] = reqHeaders['authorization'];
    if (reqHeaders['x-api-key']) headers['x-api-key'] = reqHeaders['x-api-key'];
    if (reqHeaders['openai-organization']) headers['openai-organization'] = reqHeaders['openai-organization'];

    const mod = isHttps ? https : http;
    const r = mod.request({
      protocol: u.protocol, hostname: u.hostname, port: u.port || (isHttps ? 443 : 80),
      path: u.pathname + u.search, method: 'POST', headers
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) { /* 上游回了非 JSON，原样带回 */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    r.setTimeout(UPSTREAM_TIMEOUT, () => { r.destroy(new Error('upstream timeout after ' + UPSTREAM_TIMEOUT + 'ms')); });
    r.on('error', reject);
    r.end(body);
  });
}

function extractText(j) {
  if (!j) return '';
  const c = j.choices && j.choices[0];
  if (!c) return '';
  if (c.message && typeof c.message.content === 'string') return c.message.content;
  if (typeof c.text === 'string') return c.text;
  return '';
}

/* ---------- 逐句定位 ----------
   和界面里同一套规则：句子比你平时的长句上限还长、或者含套话。
   只在这两个维度上指，不是全维度判定。
   改这里的正则要同步那边，两边口径不能漂。 */
const CLICHE = /(赋能|抓手|闭环|生态|综上所述|值得注意的是|总而言之|归根结底|从[^，。；]{0,6}层面|系统化|长效机制|落到实处|统筹推进|多维|深度赋能|有效回应|不断优化|预期目标|形成合力|提质增效|靶向|全链条|新质生产力)/;

function badSentences(baseline, text) {
  const B = E.analyze(baseline);
  const T = E.analyze(text);
  const cap = B.p95Sent;
  const list = [];
  T.sents.forEach(s => {
    const n = E.countChars(s);
    const why = [];
    if (n > cap * 1.35) why.push('这句 ' + n + ' 字，超过你的长句上限（P95 是 ' + Math.round(cap) + ' 字）');
    const c = s.match(CLICHE);
    if (c) why.push('含套话「' + c[0] + '」');
    if (why.length) list.push({ s, n, why });
  });
  list.sort((a, b) => b.why.length - a.why.length || b.n - a.n);
  return list.slice(0, 3);
}

/* ---------- 组织重发消息 ----------
   把上一版作为 assistant 回填，再用 user 把「出界项 + 哪几句 + 说明书」压上去。
   这样做而不是改 system：原 system 是业务方写的，不该被网关改写。 */
function replayMessages(messages, prevText, v, baseline) {
  const out = messages.slice();
  out.push({ role: 'assistant', content: prevText });
  const items = (v.outMetrics || []).join('、');

  /* 两种账分开说，别混。挑得出句子就给句子，挑不出就明说是整篇的事——
     否则模型会以为只改几句就行，改完还是不合格，白跑一轮。 */
  let detail = '';
  if (baseline) {
    const bad = badSentences(baseline, prevText);
    if (bad.length) {
      detail = '\n\n其中这几句露得最明显：\n' + bad.map(x =>
        '· ' + x.why.join('；') + '：「' + String(x.s).replace(/\s+/g, ' ').slice(0, 50) + '」'
      ).join('\n');
    } else {
      detail = '\n\n这一版的问题在整篇的密度上（' + (items || '多项') + '），不在某一句。整篇都要按下面的区间重写，只调几个句子没用。';
    }
  }

  out.push({
    role: 'user',
    content: '上一版不合格，出界的项：' + (items || '多项') + '。' + detail + '\n\n' +
      '请按下面的形状重写同一内容，不要改变原意、不要增删信息、不要替我下判断。只输出正文。\n\n' +
      (v.reprompt || '')
  });
  return out;
}

/* ---------- 记录 ---------- */
function logLine(obj) {
  if (!LOG_PATH) return;
  try { fs.appendFileSync(LOG_PATH, JSON.stringify(obj) + '\n'); } catch (e) { /* 记不上不影响主流程 */ }
}

/* ---------- 把非流式响应伪装成流式吐出去 ----------
   真流式做不到"打回"：字一旦吐给用户就撤不回来。
   所以这里先攒完、判完，合格的再按 SSE 分块发出去。
   代价写明白：首字延迟 = 上游整段生成时间。 */
function sendAsSSE(res, json, text) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    'connection': 'keep-alive'
  });
  const id = (json && json.id) || 'chatcmpl-gateway';
  const model = (json && json.model) || '';
  const base = { id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model };

  const emit = obj => res.write('data: ' + JSON.stringify(obj) + '\n\n');
  emit(Object.assign({}, base, { choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] }));

  /* 按 24 个字符切块。中文一个字一个 token 上下，块太小会让前端一抖一抖 */
  const step = 24;
  for (let i = 0; i < text.length; i += step) {
    emit(Object.assign({}, base, { choices: [{ index: 0, delta: { content: text.slice(i, i + step) }, finish_reason: null }] }));
  }
  emit(Object.assign({}, base, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }));
  res.write('data: [DONE]\n\n');
  res.end();
}

/* ---------- 主处理 ---------- */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 32 * 1024 * 1024) { reject(new Error('request body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handle(req, res) {
  const t0 = Date.now();
  const reqPath = req.url || '/v1/chat/completions';

  /* 健康检查：给运维和探活用 */
  if (req.method === 'GET' && (reqPath === '/health' || reqPath === '/')) {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true, gateway: 'renjiwei-gateway-proxy',
      upstream: UPSTREAM, maxRetry: MAX_RETRY, maxOut: MAX_OUT,
      baselineChars: BASELINE ? BASELINE.length : 0,
      baselineMap: BASELINE_MAP ? Object.keys(BASELINE_MAP) : null,
      strict: STRICT
    }));
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { message: '只接受 POST', type: 'method_not_allowed' } }));
    return;
  }

  let raw;
  try { raw = await readBody(req); }
  catch (e) {
    res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { message: e.message } }));
    return;
  }

  let payload;
  try { payload = JSON.parse(raw.toString('utf8')); }
  catch (e) {
    /* 不是 JSON（或者不是 chat 请求）就不插手，原样透传给上游 */
    try {
      const r = await callUpstream(req.headers, JSON.parse('{}'), reqPath);
      res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(r.text);
    } catch (err) {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: { message: '请求体不是 JSON，且透传失败：' + err.message } }));
    }
    return;
  }

  if (!Array.isArray(payload.messages)) {
    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { message: '只代理 /chat/completions：messages 必须是数组', type: 'bad_request' } }));
    return;
  }

  const wantStream = !!payload.stream;
  const baseline = baselineFor(payload.model);
  if (!baseline) {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { message: '没有基线样本：启动时用 --baseline <文件> 指定', type: 'gateway_misconfigured' } }));
    return;
  }

  let messages = payload.messages.slice();
  const attempts = [];
  let last = null;
  let pass = false;

  for (let round = 0; round <= MAX_RETRY; round++) {
    const body = Object.assign({}, payload, { messages, stream: false });
    delete body.stream_options;

    let r;
    try { r = await callUpstream(req.headers, body, reqPath); }
    catch (e) {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: { message: '上游调用失败：' + e.message, type: 'upstream_error' } }));
      logLine({ ts: new Date().toISOString(), event: 'upstream_error', message: e.message, ms: Date.now() - t0 });
      return;
    }

    /* 上游报错：原样退回，不吞、不重试。重试一个 401 只会白烧钱 */
    if (r.status < 200 || r.status >= 300 || !r.json) {
      res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8', 'x-gateway': 'upstream-error' });
      res.end(r.text);
      logLine({ ts: new Date().toISOString(), event: 'upstream_status', status: r.status, ms: Date.now() - t0 });
      return;
    }

    const text = extractText(r.json);
    const v = judge({ baseline, output: text, maxOut: MAX_OUT });
    attempts.push({
      round: round + 1,
      pass: !!v.pass,
      chars: v.chars || 0,
      outCount: v.outCount,
      outMetrics: v.outMetrics || [],
      lowConfidence: !!v.lowConfidence
    });
    last = { json: r.json, text, v };
    if (v.pass) { pass = true; break; }

    if (round < MAX_RETRY && v.reprompt) messages = replayMessages(messages, text, v, baseline);
  }

  const rounds = attempts.length;
  const extraCalls = rounds - 1;
  const verdict = pass ? 'pass' : 'gave-up';

  /* 重试用完仍不合格 */
  if (!pass && STRICT) {
    res.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'x-gateway': 'gave-up', 'x-gateway-rounds': String(rounds) });
    res.end(JSON.stringify({
      error: {
        message: '重试 ' + MAX_RETRY + ' 次仍不合格，按 --strict 拦下',
        type: 'gateway_rejected',
        outMetrics: last.v.outMetrics,
        attempts
      }
    }));
    logLine({ ts: new Date().toISOString(), event: 'strict_reject', rounds, extraCalls, attempts, ms: Date.now() - t0 });
    return;
  }

  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'x-gateway': verdict,
    'x-gateway-rounds': String(rounds),
    'x-gateway-outcount': String(last.v.outCount == null ? 0 : last.v.outCount)
  };

  if (wantStream) {
    sendAsSSE(res, last.json, last.text);
  } else {
    /* 把上游响应里的 content 换成最终这一版（本来就一致，防上游回显旧值） */
    const outJson = JSON.parse(JSON.stringify(last.json));
    if (outJson.choices && outJson.choices[0] && outJson.choices[0].message) {
      outJson.choices[0].message.content = last.text;
    }
    res.writeHead(200, headers);
    res.end(JSON.stringify(outJson));
  }

  logLine({
    ts: new Date().toISOString(),
    event: 'judged',
    model: payload.model || '',
    stream: wantStream,
    rounds, extraCalls, verdict,
    finalOutCount: last.v.outCount,
    finalOutMetrics: last.v.outMetrics || [],
    attempts,
    ms: Date.now() - t0
  });
}

/* ---------- 起服务 ---------- */
if (require.main === module) {
  if (!BASELINE && !BASELINE_MAP) {
    process.stderr.write('缺基线样本。用法：\n  node proxy.js --baseline 我的旧文.txt [--port 8787] [--upstream https://api.deepseek.com]\n');
    process.exit(2);
  }
  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => {
      try {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: { message: '网关内部错误：' + e.message } }));
      } catch (_) { /* 已经发过响应头，只能作罢 */ }
    });
  });
  server.listen(PORT, HOST, () => {
    process.stdout.write('人机味网关 已启动\n' +
      '  监听      http://' + HOST + ':' + PORT + '/v1\n' +
      '  上游      ' + UPSTREAM + '\n' +
      '  基线      ' + (BASELINE_MAP ? '按 model 分别指定，' + Object.keys(BASELINE_MAP).join(' / ') : BASELINE.length + ' 字') + '\n' +
      '  打回上限  ' + MAX_RETRY + ' 次，允许出界 ' + MAX_OUT + ' 项\n' +
      '  兜底      ' + (STRICT ? '仍不合格返回 502' : '仍不合格放行并标 x-gateway: gave-up') + '\n' +
      '  ───────────────────────────────\n' +
      '  客户端把 base_url 改成本机这个地址即可，其余不用动。\n');
  });
}

module.exports = { handle, replayMessages, extractText, sendAsSSE };
