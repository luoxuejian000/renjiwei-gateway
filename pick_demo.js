const fs=require('fs'),path=require('path');
const E=require(path.join(__dirname,'engine.js'));
const rd=(a,b)=>fs.readFileSync(path.join('校准语料',a,b),'utf8');
function takeParas(text,n,skip){
  const ps=text.replace(/\r/g,'').split(/\n[ \t]*\n+/).map(p=>p.trim()).filter(p=>E.countChars(p)>0);
  let out=[],total=0;
  for(const p of ps.slice(skip||0)){ if(total>=n) break; out.push(p); total+=E.countChars(p); }
  return out.join('\n\n');
}
const base=takeParas(rd('阮一峰','周刊371.txt'),2100);
const B=E.analyze(base);
console.log('base '+B.chars+' 字 '+B.nPara+' 段');
const cands=[
  ['鲁迅','呐喊04.txt',800],['鲁迅','呐喊04.txt',1400],['鲁迅','呐喊02.txt',800],
  ['鲁迅','呐喊07.txt',1200],['鲁迅','呐喊12.txt',1000],['鲁迅','呐喊01.txt',1200],
  ['阮一峰','周刊377.txt',2600],['阮一峰','周刊379.txt',1600],['阮一峰','周刊381.txt',4800]
];
for(const [a,f,n] of cands){
  const t=takeParas(rd(a,f),n);
  const T=E.analyze(t); const o=E.compareRows(B,T).filter(r=>r.out);
  console.log((o.length?'打回':'放行')+'  '+a+'/'+f+'  '+T.chars+'字'+T.nPara+'段  出界'+o.length+'  '+o.map(r=>r.k).join('/'));
}
