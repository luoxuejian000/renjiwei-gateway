/* 引擎：从交付物 你的笔迹.html 里按标记抽出来的，不另写副本，避免两份漂移。
   抽的是纯函数：词表 / 分词分句 / analyze / compareRows / headline / buildSpec。
   不含任何 DOM 引用。要改请改 你的笔迹.html，再跑 extract_engine.py 重新抽。 */

/* ---------- 词表 ---------- */
const FUNC = ['的','了','着','过','地','得','是','在','把','被','让','给','对','就','都','也','还','又','很','更','最','和','跟','而','并','但','却','才','再','没','不','吗','呢','吧','啊','呀','嘛','哦','么','之','其','此','该','于','以','所','与','及'];
const BOOKISH = ['之','其','此','该','亦','乃','遂','故','者','矣','焉','于','以','所','而','与','及','若','则','皆','矣','夫','盖'];
const PUNCT = '，。、；：！？…—～·「」『』“”‘’（）《》〈〉【】';
const PNAME = {'，':'逗号','。':'句号','、':'顿号','；':'分号','：':'冒号','！':'感叹号','？':'问号','…':'省略号','—':'破折号','“':'引号','”':'引号','（':'括号','）':'括号','《':'书名号','》':'书名号','·':'间隔号','「':'直角引号','」':'直角引号'};
/* 只收两字以上的连接词。单字「而」「但」「当」会匹配进「进而」「不但」「当时」这种合成词里，
   断在词中间比不断更糟，所以一律不用。 */
const BREAK_WORDS = ['但是','而且','因为','所以','如果','虽然','尽管','于是','因此','不过','同时','此外','其实','然而','并且','或者','即使','由于','至于','关于','对于','进而','从而','以及','否则','另外','首先','其次','最后','当然','就是说','也就是','与此同时','不仅','反而','通过','根据','随着','针对','围绕','基于','除了','确保','实现','推动','构建','只有','只要','一旦','无论','即便','一方面','另一方面','换句话说','为此','对此'];

/* ---------- 文本工具 ---------- */
function isCJK(ch){ return /[\u4e00-\u9fa5]/.test(ch); }
function countChars(s){ let n=0; for(const c of s){ if(isCJK(c)||/[0-9A-Za-z]/.test(c)) n++; } return n; }
function countPunct(s){ let n=0; for(const c of s){ if(PUNCT.includes(c)) n++; } return n; }

function splitSentences(text){
  // 按句末标点切，保留标点
  const out=[];
  const parts = text.replace(/\r/g,'').split(/(?<=[。！？…])|(?<=[。！？…”’」』])\s*|\n+/);
  let buf='';
  for(const p of parts){
    if(p===undefined||p===null) continue;
    const t=p.trim();
    if(!t) continue;
    if(!/[。！？…]/.test(t) && buf){ buf+=t; }
    else if(!/[。！？…]/.test(t)){ buf+=t; }
    else { buf+=t; out.push(buf.trim()); buf=''; }
  }
  if(buf.trim()) out.push(buf.trim());
  if(!out.length) return [];
  // 兜底：如果切得太碎，合并无句末标点的碎片
  const merged=[];
  for(const s of out){
    if(merged.length && !/[。！？…]/.test(merged[merged.length-1])){
      merged[merged.length-1]+=s;
    } else merged.push(s);
  }
  return merged.filter(s=>countChars(s)>0);
}
function splitClauses(sent){
  return sent.split(/[，、；：]/).map(x=>x.trim()).filter(x=>countChars(x)>0);
}
function bigrams(s){
  const clean = s.replace(/[^\u4e00-\u9fa5]/g,'');
  const m=new Map();
  for(let i=0;i<clean.length-1;i++){
    const g=clean.slice(i,i+2);
    m.set(g,(m.get(g)||0)+1);
  }
  return m;
}
function pct(arr,p){
  if(!arr.length) return 0;
  const a=[...arr].sort((x,y)=>x-y);
  const idx=(a.length-1)*p;
  const lo=Math.floor(idx), hi=Math.ceil(idx);
  if(lo===hi) return a[lo];
  return a[lo]*(hi-idx)+a[hi]*(idx-lo);
}
function mean(a){ return a.length? a.reduce((x,y)=>x+y,0)/a.length : 0; }
function sd(a){ if(a.length<2) return 0; const m=mean(a); return Math.sqrt(mean(a.map(x=>(x-m)*(x-m)))); }
function r1(x){ return Math.round(x*10)/10; }
function r2(x){ return Math.round(x*100)/100; }

/* ---------- 指纹计算 ---------- */
/* 两个门槛只在这里定义一次。界面、验证脚本都调它——
   门槛散在多处，就会出现"界面说不行、脚本说行"这种最伤人的不一致。 */
const MIN_SAMPLE=300, MIN_TARGET=50;

function canAnalyzeSample(t){
  const n=countChars(String(t==null?'':t).trim());
  return {ok:n>=MIN_SAMPLE, chars:n, need:Math.max(0,MIN_SAMPLE-n)};
}
function canAnalyzeTarget(t){
  const n=countChars(String(t==null?'':t).trim());
  return {ok:n>=MIN_TARGET, chars:n, need:Math.max(0,MIN_TARGET-n)};
}

function maxOf(a){ return a.length? Math.max.apply(null,a):0; }

/* 空输入必须走这条路，不能让它一路算下去。
   标点、空格、全角空格、空行都不是内容——把它们算成 0 字句再输出一堆指标，
   就是"没有内容被当成有内容"，比崩溃更坏。 */
function emptyAnalysis(){
  return {chars:0,nSent:0,nClause:0,nPara:0,empty:true,
    sents:[],sentLens:[],clauseLens:[],
    avgSent:0,p5Sent:0,p50Sent:0,p95Sent:0,sdSent:0,cvSent:0,
    avgClause:0,p5Clause:0,p50Clause:0,p95Clause:0,avgComma:0,p95Comma:0,
    punctPer100:0,specArr:[],funcArr:[],bookPer1000:0,ttr:0,
    avgPara:0,p5Para:0,p50Para:0,p95Para:0,avgParaSents:0,headArr:[],
    digitPer1000:0,latinPer1000:0,exPer1000:0,qmPer1000:0};
}

function analyze(text){
  const sents0 = splitSentences(text);
  if(!sents0.length) return emptyAnalysis();
  const sents = sents0;
  const sentLens = sents.map(s=>countChars(s));
  const clauses = [];
  sents.forEach(s=>{ splitClauses(s).forEach(c=>clauses.push(countChars(c))); });
  const clauseLens = clauses;

  const commasPerSent = sents.map(s=>(s.match(/[，、；：]/g)||[]).length);
  const totalChars = countChars(text) || 1;
  const totalPunct = countPunct(text);

  // 标点谱
  const spec = {};
  for(const c of text){ if(PUNCT.includes(c)) spec[c]=(spec[c]||0)+1; }
  const specArr = Object.entries(spec).sort((a,b)=>b[1]-a[1]);

  // 虚词频率（每千字）
  const funcCount={}, bookCount={};
  for(const c of text){
    if(FUNC.includes(c)) funcCount[c]=(funcCount[c]||0)+1;
    if(BOOKISH.includes(c)) bookCount[c]=(bookCount[c]||0)+1;
  }
  const funcArr = Object.entries(funcCount).map(([k,v])=>[k, v/totalChars*1000]).sort((a,b)=>b[1]-a[1]);
  const bookTotal = Object.values(bookCount).reduce((a,b)=>a+b,0);

  // 型例比（2-gram）
  const bg = bigrams(text);
  const totalBg = [...bg.values()].reduce((a,b)=>a+b,0);
  const ttr = totalBg? bg.size/totalBg : 0;

  // 段落
  /* 段落口径：先按空行切（Word 与公众号的习惯）；如果全文只有一块，
     说明作者是用单换行分段的（公文与纯文本的习惯），退回按行切。
     两种习惯都常见，只按其中一种切，另一种人的「平均段长」会全错。 */
  const norm = text.replace(/\r/g,'');
  /* 分段有两条路：空行分段、单换行分段。中文稿件两种都用。
     只认空行会把一整份公文的 100 多段粘成一大段（真实语料里政府工作报告
     就出过这问题：15000 多字被算成 2 段，段长指标全废）。
     所以两条都算，取段数更像话的那条：
       空行分出来不到 3 段、而单换行能分出 3 段以上 → 这份稿子靠单换行分段，用它。
       否则用空行分段。 */
  function splitParas(norm){
    const byBlank = norm.split(/\n[ \t]*\n+/).map(p=>p.trim()).filter(p=>countChars(p)>0);
    if(byBlank.length >= 3) return byBlank;
    const byLine = norm.split(/\n/).map(p=>p.trim()).filter(p=>countChars(p)>0);
    return (byLine.length >= 3 && byLine.length > byBlank.length) ? byLine : byBlank;
  }
  const paras = splitParas(norm);
  const paraLens = paras.map(p=>countChars(p));
  const paraSents = paras.map(p=>splitSentences(p).length).filter(n=>n>0);

  // 句首二字
  const heads={};
  sents.forEach(s=>{
    const head=s.replace(/[^\u4e00-\u9fa5]/g,'').slice(0,2);
    if(head.length===2) heads[head]=(heads[head]||0)+1;
  });
  const headArr=Object.entries(heads).sort((a,b)=>b[1]-a[1]).slice(0,6);

  // 数字 / 英文
  const digits=(text.match(/[0-9]/g)||[]).length;
  const latin=(text.match(/[A-Za-z]/g)||[]).length;

  // 感叹号、问号密度
  const ex=(text.match(/！/g)||[]).length;
  const qm=(text.match(/？/g)||[]).length;

  return {
    chars: totalChars,
    nSent: sents.length,
    nClause: clauseLens.length,
    nPara: paras.length,
    sents, sentLens, clauseLens,
    avgSent: mean(sentLens),
    p5Sent: pct(sentLens,.05),
    p50Sent: pct(sentLens,.5),
    p95Sent: pct(sentLens,.95),
    sdSent: sd(sentLens),
    cvSent: mean(sentLens)? sd(sentLens)/mean(sentLens):0,
    avgClause: mean(clauseLens),
    p5Clause: pct(clauseLens,.05),
    p50Clause: pct(clauseLens,.5),
    p95Clause: pct(clauseLens,.95),
    avgComma: mean(commasPerSent),
    p95Comma: pct(commasPerSent,.95),
    punctPer100: totalPunct/totalChars*100,
    specArr,
    funcArr,
    bookPer1000: bookTotal/totalChars*1000,
    ttr,
    avgPara: mean(paraLens),
    p5Para: pct(paraLens,.05),
    p50Para: pct(paraLens,.5),
    p95Para: pct(paraLens,.95),
    avgParaSents: mean(paraSents),
    headArr,
    digitPer1000: digits/totalChars*1000,
    latinPer1000: latin/totalChars*1000,
    exPer1000: ex/totalChars*1000,
    qmPer1000: qm/totalChars*1000
  };
}


function compareRows(mine,th){
  const rows=[
    /* 前三行原先把「均值」拿去跟「P5–P95 分位区间」比，是个类属错误：
       段长、句长都是右偏的，几段很长就把均值顶到 P95 以上，
       于是一段文字跟自己比也会判"出界"（真实语料里就抓到 4 例）。
       区间行只能用同类量比：中位数配分位区间。 */
    {k:'句长中位数',   mv:mine.p50Sent,     tv:th.p50Sent,     u:'字',     lo:mine.p5Sent,  hi:mine.p95Sent,  d:1},
    /* 原先这里还有「分句长中位数」和「每句逗号数」两行。
       真实语料实测：这两项在同作者配对和跨体裁配对里出界率都是 0%——
       也就是说它们从来没分出过任何东西，纯粹凑数。
       留着八项比六项好看，但那是在给假精度。按规则砍掉。 */
    {k:'标点密度',     mv:mine.punctPer100, tv:th.punctPer100, u:'个/百字',lo:mine.punctPer100*0.6, hi:mine.punctPer100*1.5, d:1},
    {k:'感叹号密度',   mv:mine.exPer1000,   tv:th.exPer1000,   u:'个/千字',lo:0, hi:Math.max(2,mine.exPer1000*2), d:1},
    {k:'书面／文言词', mv:mine.bookPer1000, tv:th.bookPer1000, u:'个/千字',lo:mine.bookPer1000*0.4, hi:mine.bookPer1000*2.2, d:1},
    {k:'词汇重复度',   mv:mine.ttr,         tv:th.ttr,         u:'',       lo:mine.ttr*0.75, hi:mine.ttr*1.3, d:2},
    {k:'段长中位数',   mv:mine.p50Para,     tv:th.p50Para,     u:'字',     lo:mine.p5Para,   hi:mine.p95Para,  d:0}
  ];
  rows.forEach(r=>{ r.out = (r.tv<r.lo) || (r.tv>r.hi); });
  return rows;
}

/* 顶部那一句。只说事实，不下判断。 */
function headline(mine,th){
  const rows=compareRows(mine,th);
  const outN=rows.filter(r=>r.out).length;
  const longN=th.sents.filter(x=>countChars(x)>mine.p95Sent).length;
  let t='这段共 '+th.nSent+' 句、'+th.chars+' 字。';
  t+='这几项指标里 <b>'+outN+' 项</b>跑到你区间外面'+(outN? '，' : '，')+'其中 <b>'+longN+' 句</b>比你的上限（'+Math.round(mine.p95Sent)+' 字）更长。';
  if(outN===0) t+='整体形状离你自己的写法不远，细节往下看。';
  else if(longN>=th.nSent*0.6) t+='主要差在句长：这段几乎每句都比你平时长。';
  else t+='差在哪几处，下面逐句列了。';
  return t;
}


function buildSpec(fp){
  const fw=fp.funcArr.slice(0,6).map(x=>x[0]).join('、');
  const sp=fp.specArr.slice(0,3).map(x=>PNAME[x[0]]||x[0]).join('、');
  return `请按下面的形状重写，不要改变原意、不要增删信息、不要替我下判断。

【句子长度】
平均每句 ${Math.round(fp.avgSent)} 字，最长不超过 ${Math.round(fp.p95Sent)} 字；超过就断开。
句子长短要有起伏，不要每句都一样长。

【停顿节奏】
两个逗号之间大约 ${Math.round(fp.avgClause)} 字，最多不超过 ${Math.round(fp.p95Clause)} 字。
一句话里平均停顿 ${r1(fp.avgComma)} 次。

【标点】
主要使用${sp}，其余标点尽量少用。感叹号每千字不超过 ${Math.max(1,Math.round(fp.exPer1000))} 个，问号每千字不超过 ${Math.max(1,Math.round(fp.qmPer1000))} 个。
不要用破折号堆情绪，不要用引号强调。

【用词】
常用虚词：${fw}。
少用书面／文言词（之、其、此、故、亦、乃），每千字不超过 ${Math.max(2,Math.round(fp.bookPer1000))} 个。
不要用「赋能」「抓手」「闭环」「生态」这类词，除非原文里有。

【段落】
每段约 ${Math.round(fp.avgPara)} 字，${Math.max(1,Math.round(fp.avgParaSents))} 句左右。

【禁止】
不要加小标题，不要加总结句，不要用排比堆气势，不要在结尾升华。`;
}

module.exports = { analyze, compareRows, headline, buildSpec,
  countChars, splitSentences, splitClauses, emptyAnalysis,
  MIN_SAMPLE, MIN_TARGET, canAnalyzeSample, canAnalyzeTarget, pct, mean, sd };
