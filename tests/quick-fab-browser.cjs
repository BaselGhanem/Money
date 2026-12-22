/* Local-only UI regression. The account event opens the app with a synthetic in-memory cloud fixture.
   No live credentials, writes, or Firebase connection are used. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const base='http://127.0.0.1:8769/salary/';
const server=spawn('python',['-u','-m','http.server','8769','--bind','127.0.0.1'],{stdio:['ignore','pipe','ignore']});
(async()=>{
 await once(server.stdout,'data');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BIN,args:['--no-sandbox']});
 try{
  for(const width of [320,390,1440]){
   const page=await browser.newPage({viewport:{width,height:width<500?740:900},hasTouch:width<500,reducedMotion:'reduce',serviceWorkers:'block'});
   page.setDefaultTimeout(6500);
   const failures=[];
   page.on('pageerror',e=>failures.push(e.message));
   await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
   await page.route('**/safe-cloud-sync.js*',route=>route.fulfill({contentType:'application/javascript',body:`
    (()=>{const month=new Date().toISOString().slice(0,7);
    let data={activeMonth:month,settings:{theme:'dark',templatesDismissed:true},accounts:{Test:{opening:0,active:true,order:0},Other:{opening:0,active:true,order:1}},months:{[month]:{items:[],transfers:[]}},recurrences:[],paymentAudit:{}};
    window.salarySync={read:()=>structuredClone(data),commit:async next=>{data=structuredClone(next);return structuredClone(data)},getStatus:()=>({mode:'online'}),isBusy:()=>false,isAuthenticated:()=>false,waitForInitialAuth:async()=>{},accountInfo:()=>({signedIn:false}),connect:async()=>{}}})();
   ` }));
   await page.goto(base,{waitUntil:'domcontentloaded'});
   const main=page.locator('#fabToggle'),more=page.locator('#fabExpand'),menu=page.locator('#fabMenu');
   await page.waitForFunction(()=>window.SalaryPlannerBridge&&!document.getElementById('fabToggle').disabled);
   assert.equal(await main.isVisible(),false,'no launcher before account opens');
   await page.evaluate(()=>{window.salaryLoadingReady?.();window.dispatchEvent(new Event('salary:account-open'))});
   await main.waitFor({state:'visible'});assert.equal(await menu.isVisible(),false);
   await main.click();await page.locator('#transactionModal').waitFor({state:'visible'});
   assert.equal(await page.locator('#transactionType').inputValue(),'expense');
   assert.equal(await main.isVisible(),false,'do not cover forms');
   await page.keyboard.press('Escape');await main.waitFor({state:'visible'});
   await more.click();await menu.waitFor({state:'visible'});
   assert.equal(await page.locator('#fabActionList button').first().evaluate(el=>document.activeElement===el),true);
   const bounds=await menu.boundingBox();
   assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1&&bounds.y>=0);
   await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
   assert.equal(await page.locator('#transactionType').inputValue(),'income');await page.keyboard.press('Escape');
   const b=await main.boundingBox();
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();
   await menu.waitFor({state:'visible'});
   if(width===390){
    const t=await page.locator('[data-fab-action=transfer]').boundingBox();
    await page.mouse.move(t.x+t.width/2,t.y+t.height/2,{steps:8});
    assert.equal(await page.locator('.fab-targeted').getAttribute('data-fab-action'),'transfer');
    await page.mouse.up();await page.locator('#transferModal').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
   }else{
    await page.mouse.up();assert.equal(await page.locator('#transactionModal').isVisible(),false);
    await page.keyboard.press('Escape');assert.equal(await menu.isVisible(),false);
   }
   for(const route of ['dashboard','salaryJourney','financialStory','obligations','pending','transactions','accounts','dates','reports','categories','settings','planner']){
    await page.evaluate(p=>window.SalaryPlannerBridge.navigate(p),route);assert.equal(await menu.isVisible(),false);assert.equal(await main.isVisible(),true,route);
   }
   await page.evaluate(()=>window.SalaryPlannerBridge.navigate('accounts'));
   await main.click();await page.locator('#transferModal').waitFor({state:'visible'});await page.keyboard.press('Escape');
   await page.evaluate(()=>window.SalaryPlannerBridge.navigate('obligations'));
   await main.click();await page.locator('#fabPaymentChoices').waitFor({state:'visible'});await page.keyboard.press('Escape');
   await page.evaluate(()=>window.SalaryPlannerBridge.navigate('dashboard'));
   await more.click();await menu.locator('[data-go=pending]').click();
   assert.equal(new URL(page.url()).searchParams.get('page'),'pending');assert.equal(await menu.isVisible(),false);
   if(width===390){
    await page.evaluate(()=>window.SalaryPlannerBridge.navigate('dashboard'));await more.tap();await menu.waitFor({state:'visible'});
    await page.screenshot({path:'/tmp/ratibi-fab-mobile.png'});
    await page.keyboard.press('Escape');await main.tap();await page.locator('#transactionModal').waitFor({state:'visible'});await page.keyboard.press('Escape');
    await more.tap();await page.locator('#fabSettings').tap();await page.locator('#fabCustomize').waitFor({state:'visible'});
    await page.getByText('اختصارات حسب الصفحة',{exact:true}).click();
    await page.getByText('حفظ التخصيص',{exact:true}).click();
    await page.waitForFunction(()=>window.salarySync.read().settings.quickFab?.contextual===false);
    await page.locator("#fabCustomize").waitFor({state:"hidden"});
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.getElementById("quickFab").classList.contains("fab-compact"));
    const grip=await page.locator('#fabMove').boundingBox();
    await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);await page.mouse.down();await page.mouse.move(35,120,{steps:8});await page.mouse.up();
    await page.waitForFunction(()=>window.salarySync.read().settings.quickFab?.position?.side==='left');
    await more.click();await menu.waitFor({state:'visible'});const moved=await menu.boundingBox();assert.ok(moved.x>=0&&moved.y>=0&&moved.x+moved.width<=width+1);
    await page.keyboard.press('Escape');
   }
   assert.deepEqual(failures,[]);
   console.log('PASS '+width+'px: signed-out, tap, hold, actions, focus, dismissal, all routes');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
