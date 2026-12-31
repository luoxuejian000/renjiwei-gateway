#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 engine.js 内联进单文件页面，生成 人机味闸门.html 与 index.html。
   改判定逻辑请改 你的笔迹.html → 重抽 engine.js → 重跑本脚本。
   这样页面、网关、自检三处只有一份引擎。"""
import re, pathlib

d = pathlib.Path(__file__).resolve().parent
eng = (d / 'engine.js').read_text(encoding='utf-8')
# 去掉 node 专用的导出与文件头注释
eng = re.sub(r"module\.exports\s*=\s*\{[\s\S]*?\};\s*$", "", eng).strip()

HTML = r"""<!doctype html>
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
.pipe{margin:14px 0 0;font-size:12.5px;color:var(--ink3);line-height:2.2}
.pipe b{font-weight:500;color:var(--ink2);border:1px solid var(--line);background:var(--card);border-radius:999px;padding:2px 10px;white-space:nowrap}
.pipe i{font-style:normal;color:#c9c2b4;margin:0 5px}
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
#result2{margin-top:18px}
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
.tag.fix{background:#e4ede6;color:var(--ok)}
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
.copy button.ghost{background:#fff;color:var(--ink);border-color:var(--line)}
.copy button:active{opacity:.85}
.strip{display:flex;align-items:flex-end;gap:1px;height:60px;margin:6px 0 12px;overflow:hidden}
.strip i{flex:1 1 0;min-width:0;max-width:16px;border-radius:1px;display:block}
.legend{font-size:12px;color:var(--ink3)}
.odd{list-style:none;margin:0;padding:0}
.odd li{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--warn);border-radius:6px;padding:10px 13px;margin-bottom:8px;font-size:13.5px}
.odd .why{color:var(--warn);font-size:12.5px;display:block;margin-bottom:4px}
.odd .q{color:var(--ink2)}
.loop{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 14px 10px;margin-top:26px}
.loop .lead{margin:0 0 10px;font-size:12.5px;color:var(--ink3)}
.loop textarea{min-height:170px}
.zero{display:inline-block;font-size:12px;color:var(--ok);border:1px solid #d5e2d9;background:#f2f7f3;border-radius:999px;padding:3px 11px;margin-top:10px;line-height:1.6}
/* 一键示例：让人不用准备任何资料就能看到结果 */
.demo{margin:0 0 16px;padding:13px 15px;border:1px dashed #c2d2c7;background:#f7faf8;border-radius:10px}
.demo-t{font-size:13px;color:var(--ink2);line-height:1.7;margin-bottom:10px}
.demo-b{display:flex;gap:9px;flex-wrap:wrap;align-items:center}
.demo-b button{font-size:13px;padding:7px 15px;border:1px solid #cfe0d5;background:#fff;color:var(--ink);border-radius:7px;cursor:pointer;font-family:inherit}
.demo-b button:hover{border-color:var(--ok);color:#20573a}
.demo-n{font-size:12px;color:var(--ink3);line-height:1.6}
footer{margin-top:34px;padding-top:14px;border-top:1px solid var(--line);font-size:12px;color:var(--ink3);line-height:1.7}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>人机味闸门</h1>
    <p class="sub">模型写完先过这里。像不像你，六把尺子量一遍；不像就打回，附一份说明书让它重写，再把新稿贴回来判第二遍。放行才用。</p>
    <p class="pipe"><b>模型输出</b><i>→</i><b>判</b><i>→</i><b>打回＋说明书</b><i>→</i><b>重写</b><i>→</i><b>复判</b><i>→</i><b>放行</b></p>
    <p><span class="zero">不联网 · 不调用任何模型 · 没有 API key、没有额度，装上成本为零</span></p>
  </header>

  <div class="demo" id="demoBar">
    <div class="demo-t"><b>第一次来，不用准备任何东西。</b>点一下，用两段真实发表的文章，直接看出「打回」和「放行」分别长什么样。</div>
    <div class="demo-b">
      <button id="demoBad" type="button">看「不像」会怎么判</button>
      <button id="demoGood" type="button">看「像」会怎么判</button>
      <span class="demo-n" id="demoNote">两段都是人写的。它判的是「像不像这个人」，不是「有没有用 AI」。</span>
    </div>
  </div>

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

  <div class="loop">
    <label for="rewrite">③ 模型照说明书重写之后，贴到这里判第二遍</label>
    <p class="lead">没打回就不用管这块。打回了：复制上面的说明书 → 连同原文一起发给模型 → 它重写完 → 粘到这里。</p>
    <textarea id="rewrite" placeholder="把模型重写后的稿子整段贴进来。"></textarea>
    <div class="mini"><span id="rewriteCount">0 字</span><button id="clearRewrite" type="button">清空</button></div>
  </div>
  <section id="result2"></section>

  <footer>
    判据全在页面上，没有分数、没有等级，也不替你决定改不改。<br>
    它只测形式：句子长短、标点疏密、用词重复、段落节奏。测不出「有没有取舍」——那才是人味最要紧的一半。<br>
    <b>刻意模仿能过闸。</b>写这页的助手照阮一峰旧文写了 945 字模仿稿，六项全在区间内、放行。它挡的是随手写的那种，不挡存心对齐的那种。<br>
    单条会漏（实测约四分之一），拿它给一批稿子过筛才对；一条一条下结论会误判。
  </footer>
</div>

<script>
/* ===== 引擎（从 你的笔迹.html 抽出，勿在此处手改） ===== */
__ENGINE__

/* ===== 页面逻辑 ===== */
const baseEl=document.getElementById('base');
const outEl=document.getElementById('out');
const rwEl=document.getElementById('rewrite');
const baseCount=document.getElementById('baseCount');
const outCount=document.getElementById('outCount');
const rwCount=document.getElementById('rewriteCount');
const hintEl=document.getElementById('hint');
const resEl=document.getElementById('result');
const res2El=document.getElementById('result2');

/* 出界允许几项。0 = 严，1 = 松一档。命令行能调，这里跟网关默认保持一致。 */
const MAX_OUT=0;

/* 套话：模型和公文腔最容易露的地方。只在「挑最不像的句子」时指路，
   不参与六项判定——六项是量出来的，这一条是找给你看的坐标。 */
const CLICHE=/(赋能|抓手|闭环|生态|综上所述|值得注意的是|总而言之|归根结底|从[^，。；]{0,6}层面|系统化|长效机制|落到实处|统筹推进|多维|深度赋能|有效回应|不断优化|预期目标|形成合力|提质增效|靶向|全链条|新质生产力)/;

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
function clip(s,n){ s=String(s).replace(/\s+/g,' ').trim(); return s.length>n? s.slice(0,n)+'…' : s; }

function setHint(t,tone){ hintEl.textContent=t; hintEl.className='hintbar '+(tone||''); }

function judge(B,text){
  const T=analyze(text);
  const rows=compareRows(B,T);
  const outRows=rows.filter(r=>r.out);
  return {T, rows, outRows, pass: outRows.length<=MAX_OUT};
}

/* ---------- 挑最不像的句子 ----------
   两把尺子：比你的长句上限还长、含套话。
   只在这两个维度上指路，不是全维度判定，页面写清楚。
   文言字本来也想算一把，撤掉了：单句里冒出一个「亦」「乃」不能算露馅，
   而「因此」「所以」里的字又太常见，留着只会把好句子标红。 */
function oddSents(B,T){
  const cap = B.p95Sent;
  const list=[];
  T.sents.forEach(s=>{
    const n=countChars(s);
    const why=[];
    if(n > cap*1.35) why.push('这句 '+n+' 字，超过你的长句上限（你的 P95 是 '+Math.round(cap)+' 字）');
    const c=s.match(CLICHE);
    if(c) why.push('含套话「'+c[0]+'」');
    if(why.length) list.push({s,n,why});
  });
  list.sort((a,b)=> b.why.length-a.why.length || b.n-a.n);
  return list.slice(0,6);
}

/* ---------- 判定卡 ---------- */
function verdictCard(j, isRound2){
  const pass=j.pass;
  const head = isRound2 ? (pass?'复判：放行':'复判：还差 '+j.outRows.length+' 项')
                        : (pass?'放行':'打回　出界 '+j.outRows.length+' 项（允许 '+MAX_OUT+' 项）');
  const why = pass
    ? (isRound2? '重写之后，六把尺子全落在你自己的区间里。这段可以用。'
               : '这段的形状在你自己的范围里。要不要再用，你定。')
    : (isRound2? '还有 '+j.outRows.length+' 项在区间外面，接着照说明书改。'
               : '这段有 '+j.outRows.length+' 项跑到你区间外面。下面列了具体是哪几项、差多少。');
  return '<div class="verdict '+(pass?'pass':'reject')+'"><p class="big">'+head+'</p><p class="why">'+why+'</p></div>';
}

/* ---------- 六项表 ---------- */
function tableBlock(j){
  let h='<table><thead><tr><th>指标</th><th>这段实测</th><th>你自己的范围</th></tr></thead><tbody>';
  j.rows.forEach(r=>{
    h+='<tr><td>'+esc(r.k)+(r.out?'<span class="tag">出界</span>':'')+'</td>';
    h+='<td class="num'+(r.out?' out':'')+'">'+r2(r.tv)+' '+esc(r.u||'')+'</td>';
    h+='<td class="num">'+r2(r.lo)+' – '+r2(r.hi)+' '+esc(r.u||'')+'</td></tr>';
  });
  return h+'</tbody></table>';
}

/* ---------- 句长条 ---------- */
function stripBlock(B,T,pass){
  const bl=thin(B.sents,100), tl=thin(T.sents,100);
  const maxLen=Math.max.apply(null, bl.arr.map(countChars).concat(tl.arr.map(countChars)).concat([1]));
  let h='<div class="sec"><h2>句子长短</h2>';
  h+='<div class="strip" aria-hidden="true">'+bl.arr.map(s=>
    '<i style="height:'+Math.max(4,Math.round(countChars(s)/maxLen*100))+'%;background:#c9c2b4"></i>').join('')+'</div>';
  h+='<div class="strip" aria-hidden="true">'+tl.arr.map(s=>
    '<i style="height:'+Math.max(4,Math.round(countChars(s)/maxLen*100))+'%;background:'+(pass?'#7d9a86':'#b4532a')+'"></i>').join('')+'</div>';
  const skip=(bl.skipped||tl.skipped)? '（句子多，两排各抽稀了 '+Math.max(bl.skipped,tl.skipped)+' 句来画，形状不变）':'';
  h+='<p class="legend">上排是你，下排是这段。齐得像栅栏，就是机器味最显眼的地方。'+skip+'</p></div>';
  return h;
}

/* ---------- 最不像的几句 ----------
   挑不出单句时别拿「没挑出来」糊弄人：说清这笔账记在整篇密度上。
   两种账本来就是两种治法，混着说等于不给建议。 */
function oddBlock(odd,outRows){
  if(!odd.length){
    const names=(outRows||[]).map(r=>r.k).join('、');
    return '<div class="sec"><h2>没挑出单句问题</h2><p>句子长短和套话这两把尺子上，没有哪一句单独露馅。'+
      (names? '打回的账在整篇的密度上：'+esc(names)+' 出了区。这类问题改几个句子没用，得整篇重写——说明书照用。':'')+
      '</p></div>';
  }
  let h='<div class="sec"><h2>最不像你的几句</h2>';
  h+='<p>只按两把尺子挑：句子比你的长句上限还长、含套话。是给你定位用的，不是全维度判定。</p><ul class="odd">';
  odd.forEach(o=>{
    h+='<li><span class="why">'+esc(o.why.join('；'))+'</span><span class="q">「'+esc(clip(o.s,70))+'」</span></li>';
  });
  return h+'</ul></div>';
}

/* ---------- 说明书 ----------
   在引擎自带的六项约束后面补三样只有这个页面有的东西：
   你原来的句子长什么样、这次哪几句必须动、只要正文。 */
function buildBrief(B,j,odd){
  let s=buildSpec(B);
  /* 抽原句要挑真句子。实测直接按长度抽，会把「分类：作者：日期：」这种
     表头、以及「· 序号」这种清单项抽进去，拼成一句发给模型，只会教坏它。 */
  const pool=B.sents.filter(x=>{
    const n=countChars(x), t=x.trim();
    if(n<10 || n>B.p95Sent) return false;
    if((x.match(/[：:]/g)||[]).length>=2) return false;
    if(/^[·•\-—\d（(]/.test(t)) return false;
    return true;
  });
  const step=Math.max(1,Math.floor(pool.length/4));
  const pick=[]; for(let i=0;i<pool.length && pick.length<4;i+=step) pick.push(pool[i]);
  if(pick.length){
    s+='\n\n【你原来的句子长这样，照这个手感】';
    pick.forEach(x=>{ s+='\n· '+clip(x,60); });
  }
  if(odd.length){
    s+='\n\n【这一稿里这几句必须动】';
    odd.slice(0,5).forEach(o=>{ s+='\n· '+o.why[0]+'：「'+clip(o.s,50)+'」'; });
  }
  s+='\n\n【输出】\n只输出重写后的正文。不要解释你改了什么，不要前言后语，不要加小标题，不要加粗。';
  return s;
}

function briefBlock(B,j,odd){
  let h='<div class="sec"><h2>打回时给模型的说明书</h2>';
  h+='<p>整段复制，跟在原提示词后面发给模型。里面全是你的实测数字和你的原句，没有一句评价。它不用联网、不用调接口，复制粘贴就行。</p>';
  h+='<pre id="spec">'+esc(buildBrief(B,j,odd))+'</pre>';
  h+='<div class="copy"><button id="copySpec" type="button">复制这份说明书</button></div></div>';
  return h;
}

/* ---------- 复判 ---------- */
function renderRound2(B,j1){
  res2El.innerHTML='';
  const raw=rwEl.value;
  if(!raw.trim()) return;
  const o=canAnalyzeTarget(raw);
  if(!o.ok){
    res2El.innerHTML='<p class="legend">③ 里还差 '+o.need+' 字，够了才判得了。</p>';
    return;
  }
  const j2=judge(B,raw);
  let h=verdictCard(j2,true);

  /* 三列：指标 / 你的范围 / 第1轮 → 这轮。四列在手机上挤成一团，改成一根箭头串起来。 */
  h+='<table><thead><tr><th>指标</th><th>你的范围</th><th>第1轮 → 这轮</th></tr></thead><tbody>';
  j1.rows.forEach((r,i)=>{
    const n=j2.rows[i];
    const fixed = r.out && !n.out;
    h+='<tr><td>'+esc(r.k)+(fixed?'<span class="tag fix">已修好</span>':(n.out?'<span class="tag">还出界</span>':''))+'</td>';
    h+='<td class="num">'+r2(r.lo)+' – '+r2(r.hi)+' '+esc(r.u||'')+'</td>';
    h+='<td class="num'+(n.out?' out':'')+'">'+r2(r.tv)+' → '+r2(n.tv)+' '+esc(n.u||'')+'</td></tr>';
  });
  h+='</tbody></table>';

  if(!j2.pass){
    const odd2=oddSents(B,j2.T);
    h+=oddBlock(odd2,j2.outRows);
    h+='<p class="legend">照上一份说明书再改一轮，改完还是贴回 ③。六项里先修数字差得最远的那项。</p>';
  } else {
    h+='<div class="sec"><h2>可以用这一段</h2><p>放行了。想留个底就把正文复制走。</p>';
    h+='<div class="copy"><button id="copyFinal" class="ghost" type="button">复制这段正文</button></div></div>';
  }
  res2El.innerHTML=h;
  bindCopy('copyFinal', raw);
}

/* ---------- 复制 ---------- */
function fallbackCopy(t,done){
  const ta=document.createElement('textarea');
  ta.value=t; ta.style.position='fixed'; ta.style.opacity='0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); done(); }catch(e){}
  document.body.removeChild(ta);
}
function copyText(t,done){
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(t).then(done).catch(()=>fallbackCopy(t,done));
  } else fallbackCopy(t,done);
}
function bindCopy(id, fixedText){
  const btn=document.getElementById(id);
  if(!btn) return;
  const origin=btn.textContent;
  btn.onclick=()=>{
    const t = fixedText!=null ? fixedText : (document.getElementById('spec')||{}).textContent || '';
    copyText(t, ()=>{ btn.textContent='复制好了'; setTimeout(()=>{ btn.textContent=origin; },1600); });
  };
}

/* ---------- 主流程 ---------- */
function render(){
  baseCount.textContent=countChars(baseEl.value)+' 字';
  outCount.textContent=countChars(outEl.value)+' 字';
  rwCount.textContent=countChars(rwEl.value)+' 字';

  resEl.innerHTML=''; res2El.innerHTML='';

  const sb=canAnalyzeSample(baseEl.value);
  if(!sb.ok){
    setHint(sb.chars? ('左边还差 '+sb.need+' 字。少于 300 字，学出来的写法不算数。') : '先贴左边。', sb.chars?'warn':'');
    return;
  }
  const ob=canAnalyzeTarget(outEl.value);
  if(!ob.ok){
    setHint(ob.chars? ('右边还差 '+ob.need+' 字。太短判不出来。') : '把模型那段贴到右边。', '');
    return;
  }

  const B=analyze(baseEl.value);
  const j=judge(B,outEl.value);
  const odd=oddSents(B,j.T);

  let h=verdictCard(j,false);
  h+=tableBlock(j);
  h+=stripBlock(B,j.T,j.pass);
  if(!j.pass) h+=oddBlock(odd,j.outRows)+briefBlock(B,j,odd);
  resEl.innerHTML=h;
  bindCopy('copySpec');

  setHint(j.pass? '结果出来了。改不改、怎么改，你定。'
                : '打回了。说明书在下面，发给模型让它重写，再把新稿贴到 ③。',
          j.pass?'done':'warn');

  renderRound2(B,j);
}

let timer=null;
function schedule(){ clearTimeout(timer); timer=setTimeout(render,420); }
baseEl.addEventListener('input',schedule);
outEl.addEventListener('input',schedule);
rwEl.addEventListener('input',schedule);
document.getElementById('clearBase').onclick=()=>{ baseEl.value=''; render(); baseEl.focus(); };
document.getElementById('clearOut').onclick=()=>{ outEl.value=''; render(); outEl.focus(); };
document.getElementById('clearRewrite').onclick=()=>{ rwEl.value=''; render(); rwEl.focus(); };


/* 一键示例：数据由 build_page.py 在构建时注入，不联网、不请求任何东西 */
const DEMO=__DEMO__;
if(DEMO&&DEMO.base){
  const note=document.getElementById('demoNote');
  const fill=(out,label)=>{
    baseEl.value=DEMO.base;
    outEl.value=out;
    rwEl.value='';
    note.textContent='基线：'+DEMO.baseLabel+'｜判的是：'+label+'。两段都是人写的——它判「像不像这个人」，不判「是不是 AI」。';
    render();
    document.getElementById('hint').scrollIntoView({behavior:'smooth',block:'center'});
  };
  document.getElementById('demoBad').onclick=()=>fill(DEMO.bad,DEMO.badLabel);
  document.getElementById('demoGood').onclick=()=>fill(DEMO.good,DEMO.goodLabel);
}else{
  document.getElementById('demoBar').style.display='none';
}

render();
</script>
</body>
</html>
"""

# 输出到脚本所在目录。独立成仓库后上级目录不是本项目，写上去就是写错地方。
# 同时写两份，内容完全一致：
#   人机味闸门.html —— 给人认的名字，下载后双击可用
#   index.html      —— GitHub Pages 根路径只认这个文件名
demo_path = d / '示例.json'
demo_json = 'null'
if demo_path.exists():
    import json
    demo_json = json.dumps(json.loads(demo_path.read_text(encoding='utf-8')), ensure_ascii=False).replace('</', '<\\/')
page = HTML.replace('__ENGINE__', eng).replace('__DEMO__', demo_json)
for name in ('人机味闸门.html', 'index.html'):
    (d / name).write_text(page, encoding='utf-8')
    print('写出', name, len(page), '字符')
