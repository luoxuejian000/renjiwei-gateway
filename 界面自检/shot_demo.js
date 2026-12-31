const {chromium}=require('playwright');
(async()=>{
  const b=await chromium.launch({executablePath:'/usr/local/bin/chromium'});
  const out='/home/user/Doubao/chats/38403325954/闸门闭环测试/';
  const f='file:///home/user/Doubao/chats/38403325954/人机味网关_仓库/index.html';

  const p=await b.newPage({viewport:{width:1100,height:900}});
  await p.goto(f); await p.waitForTimeout(400);
  await p.screenshot({path:out+'示例条.png',fullPage:false});
  console.log('初始演示条可见:', await p.isVisible('#demoBar'));

  await p.click('#demoBad'); await p.waitForTimeout(600);
  await p.locator('#hint').scrollIntoViewIfNeeded();
  await p.waitForTimeout(300);
  const t1=await p.textContent('#hint');
  const r1=await p.locator('#result').textContent();
  console.log('\n【不像】hint:', t1.replace(/\s+/g,' ').slice(0,120));
  console.log('【不像】结果含"打回":', /打回/.test(r1), '｜含"标点":', /标点/.test(r1), '｜含"感叹号":', /感叹号/.test(r1));
  console.log('【不像】有没有说明书按钮:', await p.locator('#result button').count());
  await p.screenshot({path:out+'示例打回.png'});

  await p.click('#demoGood'); await p.waitForTimeout(600);
  const t2=await p.textContent('#hint');
  const r2=await p.locator('#result').textContent();
  console.log('\n【像】hint:', t2.replace(/\s+/g,' ').slice(0,120));
  console.log('【像】结果含"放行":', /放行/.test(r2), '｜含"打回":', /打回/.test(r2));
  await p.screenshot({path:out+'示例放行.png'});

  // 手机
  const m=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
  await m.goto(f); await m.waitForTimeout(400);
  await m.screenshot({path:out+'示例手机初始.png'});
  await m.click('#demoBad'); await m.waitForTimeout(600);
  await m.locator('#hint').scrollIntoViewIfNeeded(); await m.waitForTimeout(300);
  await m.screenshot({path:out+'示例手机打回.png'});
  const ow=await m.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  console.log('\n手机横向溢出:', ow);
  await b.close();
})();
