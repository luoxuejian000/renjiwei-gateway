/* 端到端演示：一个客户端（像 SDK 那样只改 base_url）调一次，
   看网关怎么把它从「不像」掰成「像」。
   上游用假模型顶上，但它吐的两版都是真实语料——
   第一版鲁迅（对技术随笔作者的区间不合格），重写后那版阮一峰（合格）。 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const D = path.join(__dirname, '..', '校准语料');
const rd = (a, b) => fs.readFileSync(path.join(D, a, b), 'utf8');
const BAD = rd('鲁迅', '呐喊04.txt'), GOOD = rd('阮一峰', '周刊377.txt');

const MOCK = 8799, PROXY = 8787;
let upstreamCalls = 0;
const mock = http.createServer((req, res) => {
  const c = []; req.on('data', x => c.push(x));
  req.on('end', () => {
    upstreamCalls++;
    const body = JSON.parse(Buffer.concat(c).toString('utf8'));
    const lastUser = [...body.messages].reverse().find(m => m.role === 'user');
    const isReplay = /上一版不合格/.test(lastUser.content);
    if (isReplay) {
      console.log('\n【上游 第' + upstreamCalls + '次被调用】收到重发请求，里面带着说明书：');
      console.log('  ' + lastUser.content.split('\n').filter(Boolean).slice(0, 4).join('\n  '));
    } else {
      console.log('\n【上游 第' + upstreamCalls + '次被调用】正常生成，吐出「模型味」的那一版');
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'cmpl-1', object: 'chat.completion', model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: isReplay ? GOOD : BAD }, finish_reason: 'stop' }] }));
  });
});

function run() {
  mock.listen(MOCK, () => {
    const p = spawn(process.execPath, [path.join(__dirname, '..', 'proxy.js'),
      '--baseline', path.join(D, '阮一峰', '周刊371.txt'),
      '--port', String(PROXY), '--upstream', 'http://127.0.0.1:' + MOCK,
      '--max-retry', '2'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let boot = '';
    p.stdout.on('data', d => boot += d);
    const iv = setInterval(() => {
      if (!/已启动/.test(boot)) return;
      clearInterval(iv);
      console.log('=== 网关启动 ===');
      console.log(boot.trim().split('\n').slice(0, 5).join('\n'));
      console.log('\n=== 客户端：只把 base_url 指过来，其余一个字不改 ===');
      console.log('  base_url = http://127.0.0.1:8787/v1');
      console.log('  model    = deepseek-chat');
      console.log('  messages = [{"role":"user","content":"介绍一下你们的服务"}]');
      const data = Buffer.from(JSON.stringify({ model: 'deepseek-chat',
        messages: [{ role: 'user', content: '介绍一下你们的服务' }] }), 'utf8');
      const r = http.request({ hostname: '127.0.0.1', port: PROXY, path: '/v1/chat/completions', method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': data.length, authorization: 'Bearer sk-demo-key' } }, res => {
        const c = []; res.on('data', x => c.push(x));
        res.on('end', () => {
          const j = JSON.parse(Buffer.concat(c).toString('utf8'));
          const txt = j.choices[0].message.content;
          console.log('\n=== 客户端收到的响应 ===');
          console.log('  HTTP ' + res.statusCode);
          console.log('  x-gateway        : ' + res.headers['x-gateway']);
          console.log('  x-gateway-rounds : ' + res.headers['x-gateway-rounds'] + '（网关自动跑了几轮）');
          console.log('  正文开头         : ' + txt.slice(0, 40).replace(/\n/g, ' ') + '…');
          console.log('  正文长度         : ' + txt.length + ' 字');
          console.log('\n=== 账单 ===');
          console.log('  上游被调用 ' + upstreamCalls + ' 次（首轮 1 次 + 打回重发 ' + (upstreamCalls - 1) + ' 次）');
          console.log('  客户端只发起了 1 次请求，重发是网关自己做的，用户完全无感');
          p.kill(); mock.close();
          setTimeout(() => process.exit(0), 200);
        });
      });
      r.write(data); r.end();
    }, 100);
  });
}
run();
