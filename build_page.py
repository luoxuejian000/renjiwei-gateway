#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 engine.js 内联进单文件页面，生成 人机味闸门.html。
   改判定逻辑请改 你的笔迹.html → 重抽 engine.js → 重跑本脚本。
   这样页面、网关、自检三处只有一份引擎。"""
import re, pathlib

d = pathlib.Path(__file__).resolve().parent
eng = (d / 'engine.js').read_text(encoding='utf-8')
# 去掉 node 专用的导出与文件头注释
eng = re.sub(r"module\.exports\s*=\s*\{[\s\S]*?\};\s*$", "", eng).strip()

HTML = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>人机味闸门</title>
<link rel="stylesheet" href="https://miaoda.feishu.cn/fonts/css2?family=Noto+Serif+SC:wght@600;900&family=Noto+Sans+SC:wght@300;400;500&display=swap">
<style>
:root{
  --ink:#1c1b19; --ink2:#55524c; --ink3:#8b877f; --line:#e2ddd4;
  --paper:#fbf9f5; --card:#ffffff; --warn:#b4532a; --ok:#3f6b4a;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{
  background:var(--paper); color:var(--ink);
  font-family:"Noto Sans SC","PingFang SC","Hiragino Sans GB","Microsoft YaHei",-apple-system,sans-serif;
  font-weight:300; line-height:1.75; -webkit-text-size-adjust:100%;
}
.wrap{max-width:1080px;margin:0 auto;padding:28px 20px 64px}
header{margin-bottom:22px}
h1{
  font-family:"Noto Serif SC",Georgia,serif;font-weight:900;
  font-size:30px;line-height:1.25;margin:0 0 8px;letter-spacing:.02em;
}
.sub{margin:0;color:var(--ink2);font-size:14px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
@media(max-width:720px){.grid{grid-template-columns:1fr}}
.col{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 14px 10px}
label{display:block;font-size:13px;color:var(--ink2);margin-bottom:8px;letter-spacing:.04em}
textarea{
  width:100%;min-height:200px;resize:vertical;border:0;outline:0;
  font-family:inherit;font-size:15px;line-height:1.8;color:var(--ink);
  background:transparent;padding:0;
}
textarea::placeholder{color:#b9b4ab}
.mini{display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--line);padding-top:8px;margin-top:6px;font-size:12px;color:var(--ink3)}
.mini button{
  border:1px solid var(--line);background:#fff;color:var(--ink2);
  font-family:inherit;font-size:12px;padding:7px 14px;border-radius:999px;cursor:pointer;
}
.mini button:active{background:#f1ede6}
.hintbar{margin:16px 0 0;font-size:13px;color:var(--ink2);min-height:22px}
.hintbar.warn{color:var(--warn)}
.hintbar.done{color:var(--ok)}
#result{margin-top:18px}
.verdict{
  border:1px solid var(--line);border-left:4px solid var(--ink3);background:var(--card);
  border-radius:8px;padding:16px 18px;margin-bottom:16px;
}
.verdict.pass{border-left-color:var(--ok)}
.verdict.reject{border-left-color:var(--warn)}
.verdict .big{font-family:"Noto Serif SC",Georgia,serif;font-weight:600;font-size:19px;margin:0 0 6px}
.verdict .why{margin:0;color:var(--ink2);font-size:14px}
table{width:100%;table-layout:fixed;word-break:break-word;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:8px;overflow:hidden;font-size:14px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line)}
th{font-weight:500;font-size:12px;color:var(--ink2);letter-spacing:.05em;background:#f7f4ee}
tr:last-child td{border-bottom:0}
th:first-child,td:first-child{width:34%}
td.num{font-variant-numeric:tabular-nums}
td.out{color:var(--warn);font-weight:500}
.tag{display:inline-block;font-size:11px;padding:1px 7px;border-radius:999px;background:#f3e6de;color:var(--warn);margin-left:6px;vertical-align:1px}
.sec{margin-top:18px}
.sec h2{font-family:"Noto Serif SC",Georgia,serif;font-size:16px;font-weight:600;margin:0 0 8px}
.sec p{margin:0 0 10px;color:var(--ink2);font-size:14px}
pre{
  background:#f7f4ee;border:1px solid var(--line);border-radius:8px;
  padding:14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:12.5px;line-height:1.7;white-space:pre-wrap;word-break:break-word;margin:0 0 10px;
}
.copy{width:100%}
.copy button{
  width:100%;border:1px solid var(--ink);background:var(--ink);color:#fff;
  font-family:inherit;font-size:14px;padding:11px;border-radius:8px;cursor:pointer;
}
.copy button:active{opacity:.85}
.strip{display:flex;align-items:flex-end;gap:1px;height:60px;margin:6px 0 12px;overflow:hidden}
/* 句子少的时候条会撑成粗块，看起来像柱子阵；限宽 16px 后左对齐更像话 */
/* 条数多时会被抽稀到最多 100 根，min-width 必须为 0，否则几十根就把手机撑破 */
.strip i{flex:1 1 0;min-width:0;max-width:16px;border-radius:1px;display:block}
.legend{font-size:12px;color:var(--ink3)}
footer{margin-top:34px;padding-top:14px;border-top:1px solid var(--line);font-size:12px;color:var(--ink3);line-height:1.7}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>人机味闸门</h1>
    <p class="sub">左边贴你自己写过的东西，右边贴模型刚吐的那段。它只判像不像你——不改一个字。</p>
  </header>

  <div class="grid">
    <div class="col">
      <label>① 你以前写的东西（至少 300 字）</label>
      <textarea id="base" placeholder="贴几段你自己写的：稿子、笔记、邮件，都行。你平时怎么写，就让它学什么样。"></textarea>
      <div class="mini"><span id="baseCount">0 字</span><button id="clearBase" type="button">清空</button></div>
    </div>
    <div class="col">
      <label>② 模型刚吐出来的那段（至少 50 字）</label>
      <textarea id="out" placeholder="把模型生成的那段原样粘进来，别改。"></textarea>
      <div class="mini"><span id="outCount">0 字</span><button id="clearOut" type="button">清空</button></div>
    </div>
  </div>

  <div id="hint" class="hintbar">先贴左边。</div>
  <section id="result"></section>

  <footer>
    判据全在页面上，没有分数、没有等级，也不替你决定改不改。<br>
    它只测形式：句子长短、标点疏密、用词重复、段落节奏。测不出「有没有取舍」——那才是人味最要紧的一半。
  </footer>
</div>

<script>
/* ===== 引擎（从 你的笔迹.html 抽出，勿在此处手改） ===== */
__ENGINE__

/* ===== 页面逻辑 ===== */
const baseEl=document.getElementById('base');
const outEl=document.getElementById('out');
const baseCount=document.getElementById('baseCount');
const outCount=document.getElementById('outCount');
const hintEl=document.getElementById('hint');
const resEl=document.getElementById('result');

/* 出界允许几项。0 = 严，1 = 松一档。命令行能调，这里跟网关默认保持一致。 */
const MAX_OUT=0;

/* 句子太多，画满会挤成一片黑，也会把窄屏撑破。均匀抽到最多 maxN 根，
   形状不变（抽稀不等于改数据），下面会标注抽了多少。 */
function thin(arr, maxN){
  if(arr.length<=maxN) return {arr, skipped:0};
  const step=arr.length/maxN, out=[];
  for(let i=0;i<maxN;i++) out.push(arr[Math.floor(i*step)]);
  return {arr:out, skipped:arr.length-maxN};
}

function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function r2(x){ return Math.round(x*100)/100; }

function setHint(t,tone){ hintEl.textContent=t; hintEl.className='hintbar '+(tone||''); }

function render(baseText, outText){
  const sb=canAnalyzeSample(baseText), ob=canAnalyzeTarget(outText);
  baseCount.textContent=countChars(baseText)+' 字';
  outCount.textContent=countChars(outText)+' 字';

  if(!sb.ok){
    resEl.innerHTML='';
    setHint(sb.chars? ('左边还差 '+sb.need+' 字。少于 300 字，学出来的写法不算数。') : '先贴左边。', sb.chars?'warn':'');
    return;
  }
  if(!ob.ok){
    resEl.innerHTML='';
    setHint(ob.chars? ('右边还差 '+ob.need+' 字。太短判不出来。') : '把模型那段贴到右边。', '');
    return;
  }

  const B=analyze(baseText), T=analyze(outText);
  const rows=compareRows(B,T);
  const outRows=rows.filter(r=>r.out);
  const pass=outRows.length<=MAX_OUT;

  let h='';
  h+='<div class="verdict '+(pass?'pass':'reject')+'">';
  h+='<p class="big">'+(pass?'放行':'打回')+'　出界 '+outRows.length+' 项（允许 '+MAX_OUT+' 项）</p>';
  h+='<p class="why">'+(pass
    ? '这段的形状在你自己的范围里。要不要再用，你定。'
    : '这段有 '+outRows.length+' 项跑到你区间外面。下面列了具体是哪几项、差多少。')+'</p>';
  h+='</div>';

  h+='<table><thead><tr><th>指标</th><th>这段实测</th><th>你自己的范围</th></tr></thead><tbody>';
  rows.forEach(r=>{
    h+='<tr><td>'+esc(r.k)+(r.out?'<span class="tag">出界</span>':'')+'</td>';
    h+='<td class="num'+(r.out?' out':'')+'">'+r2(r.tv)+' '+esc(r.u||'')+'</td>';
    h+='<td class="num">'+r2(r.lo)+' – '+r2(r.hi)+' '+esc(r.u||'')+'</td></tr>';
  });
  h+='</tbody></table>';

  /* 节奏：两根并排的竖条，一眼看出长短齐不齐 */
  const bl=thin(B.sents,100), tl=thin(T.sents,100);
  const maxLen=Math.max(...bl.arr.map(countChars), ...tl.arr.map(countChars), 1);
  h+='<div class="sec"><h2>句子长短</h2>';
  h+='<div class="strip" aria-hidden="true">'+bl.arr.map(s=>{
    const n=countChars(s);
    return '<i style="height:'+Math.max(4,Math.round(n/maxLen*100))+'%;background:#c9c2b4"></i>';
  }).join('')+'</div>';
  h+='<div class="strip" aria-hidden="true">'+tl.arr.map(s=>{
    const n=countChars(s);
    return '<i style="height:'+Math.max(4,Math.round(n/maxLen*100))+'%;background:'+(pass?'#7d9a86':'#b4532a')+'"></i>';
  }).join('')+'</div>';
  const skipNote=(bl.skipped||tl.skipped)
    ? '（句子多，两排各抽稀了 '+Math.max(bl.skipped,tl.skipped)+' 句来画，形状不变）'
    : '';
  h+='<p class="legend">上排是你，下排是这段。齐得像栅栏，就是机器味最显眼的地方。'+skipNote+'</p></div>';

  if(!pass){
    h+='<div class="sec"><h2>打回时给模型的约束</h2>';
    h+='<p>把这段原样附在提示词后面让它重写。里面全是你的实测数字，没有一句评价。</p>';
    h+='<pre id="spec">'+esc(buildSpec(B))+'</pre>';
    h+='<div class="copy"><button id="copySpec" type="button">复制这段约束</button></div></div>';
  }

  resEl.innerHTML=h;
  setHint(pass? '结果出来了。改不改、怎么改，你定。' : '结果出来了。重写约束在下面。', pass?'done':'warn');

  const btn=document.getElementById('copySpec');
  if(btn) btn.onclick=()=>{
    const t=document.getElementById('spec').textContent;
    const done=()=>{ btn.textContent='复制好了'; setTimeout(()=>btn.textContent='复制这段约束',1600); };
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(t).then(done).catch(()=>fallbackCopy(t,done));
    } else fallbackCopy(t,done);
  };
}

function fallbackCopy(t,done){
  const ta=document.createElement('textarea');
  ta.value=t; ta.style.position='fixed'; ta.style.opacity='0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); done(); }catch(e){}
  document.body.removeChild(ta);
}

let timer=null;
function schedule(){ clearTimeout(timer); timer=setTimeout(()=>render(baseEl.value,outEl.value),420); }
baseEl.addEventListener('input',schedule);
outEl.addEventListener('input',schedule);
document.getElementById('clearBase').onclick=()=>{ baseEl.value=''; render('',outEl.value); baseEl.focus(); };
document.getElementById('clearOut').onclick=()=>{ outEl.value=''; render(baseEl.value,''); outEl.focus(); };

render('','');
</script>
</body>
</html>
"""

# 输出到脚本所在目录。独立成仓库后上级目录不是本项目，写上去就是写错地方。
# 同时写两份，内容完全一致：
#   人机味闸门.html —— 给人认的名字，下载后双击可用
#   index.html      —— GitHub Pages 根路径只认这个文件名
page = HTML.replace('__ENGINE__', eng)
for name in ('人机味闸门.html', 'index.html'):
    (d / name).write_text(page, encoding='utf-8')
    print('写出', name, len(page), '字符')
