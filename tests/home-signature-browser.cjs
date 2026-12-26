/* Signature home UI: synthetic fixtures, no real account data or network writes. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const base='http://127.0.0.1:8772/salary/';
const server=spawn('python',['-u','-m','http.server','8772','--bind','127.0.0.1'],{stdio:['ignore','pipe','ignore']});
(async()=>{
 await once(server.stdout,'data');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  for(const cfg of [{width:320,height:740,theme:'dark'},{width:390,height:844,theme:'dark'},{width:768,height:1024,theme:'dark'},{width:1440,height:900,theme:'dark'},{width:390,height:844,theme:'light'}]){
   const {width,height,theme}=cfg;
   const page=await browser.newPage({viewport:{width,height},hasTouch:width<500,reducedMotion:'reduce',serviceWorkers:'block'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(9000);
   await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
   await page.route('**/safe-cloud-sync.js*',route=>route.fulfill({contentType:'application/javascript',body:`
    (()=>{const date=new Date().toISOString().slice(0,10),month=date.slice(0,7),at=()=>new Date(date+'T08:00:00').toISOString();
    const entry=(id,name,account,amount,type='expense',completed=true)=>({id,name,type,amount,account,category:type==='income'?'دخل':'شخصي',date,time:'08:00',completed,recurring:false,notes:'',createdAt:at()});
    let data={activeMonth:month,settings:{theme:'${theme}',templatesDismissed:true,shortcuts:[{name:'قهوة',account:'Wallet',category:'شخصي',type:'expense'},{name:'مواصلات',account:'Wallet',category:'شخصي',type:'expense'}]},accounts:{'Arab Bank':{opening:0,active:true,order:0},'Etihad':{opening:240.5,active:true,order:1},Wallet:{opening:100,active:true,order:2},Card:{opening:-75,active:true,order:3},'Zain Cash':{opening:0,active:true,order:4},Zero:{opening:0,active:true,order:5}},months:{[month]:{items:[
    {...entry('payroll','إيداع الراتب من شركتي إلى بنكي','Arab Bank',1200,'income'),recurrenceId:'17056177-1328-483d-91a0-0fb743ff1f89',recurrenceMonth:month},
    entry('move1','مشتريات المنزل','Arab Bank',200),entry('move2','قهوة','Wallet',7.5),entry('move3','دورة تدريبية','Etihad',100,'income'),entry('move4','بقالة','Wallet',12.5),entry('move5','اشتراك رقمي','Card',15),
    {...entry('ob1','فاتورة خدمات','Etihad',40,'expense',false),obligationTotal:40},
    {...entry('ob2','محفظة رقمية','Zain Cash',20,'expense',false),obligationTotal:20}
    ],transfers:[]}},recurrences:[],paymentAudit:{}};
    window.salarySync={read:()=>structuredClone(data),commit:async next=>{data=structuredClone(next);return structuredClone(data)},getStatus:()=>({mode:'online'}),isBusy:()=>false,isAuthenticated:()=>false,waitForInitialAuth:async()=>{},accountInfo:()=>({signedIn:false}),connect:async()=>{}}})();`
   }));
   await page.goto(base,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.SalaryPlannerBridge&&!document.getElementById('fabToggle').disabled);
   await page.evaluate(()=>{window.salaryLoadingReady?.();window.dispatchEvent(new Event('salary:account-open'))});
   await page.locator('#dailyHome').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.getElementById('loader').classList.contains('done'),{},{timeout:10000});
   const amount=page.locator('#dailyBalanceNumber');
   assert.equal((await amount.textContent()).trim(),'1,330.50');
   const cards=page.locator('#heroAccounts .heroAccount');
   assert.equal(await cards.count(),5,'include negative and zero-with-due; exclude plain zero');
   assert.ok((await page.locator('#dailyFollowUpCount').textContent()).trim()!=='—');
   const sizing=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,home:document.querySelector('#dailyHome').scrollWidth,client:document.querySelector('#dailyHome').clientWidth}));
   assert.ok(sizing.scroll<=sizing.viewport+1 && sizing.home<=sizing.client+1,JSON.stringify(sizing));
   for(const card of await cards.all()){assert.equal(await card.isVisible(),true);assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'account overflow')}
   assert.equal(await page.locator('#dailyInsights').evaluate(el=>el.open),false);
   await page.screenshot({path:'/tmp/ratibi-home-'+width+'-'+theme+'.png',fullPage:true});
   // Primary, shortcuts, account drilldown, pending and insights must remain functional.
   await page.locator('#dailyAdd').click();await page.locator('#transactionModal').waitFor({state:'visible'});await page.keyboard.press('Escape');
   await page.locator('#dailyShortcuts [data-daily-shortcut]').first().click();await page.locator('#transactionModal').waitFor({state:'visible'});assert.equal(await page.locator('#transactionName').inputValue(),'قهوة');await page.keyboard.press('Escape');
   await page.locator('#heroAccounts [data-account-card="Etihad"]').click();assert.equal(new URL(page.url()).searchParams.get('page'),'transactions');assert.equal(await page.locator('#txAccount').inputValue(),'Etihad');
   await page.evaluate(()=>window.SalaryPlannerBridge.navigate('dashboard'));await page.locator('#dailyFollowUp').click();assert.equal(new URL(page.url()).searchParams.get('page'),'pending');
   await page.evaluate(()=>window.SalaryPlannerBridge.navigate('dashboard'));await page.locator('#dailyInsights > summary').click();assert.equal(await page.locator('#dailyInsights').evaluate(el=>el.open),true);
   await page.locator('#dailyInsights > summary').click();
   await page.locator('#privacyBtn').click();assert.ok(await page.locator('#dailyBalance').evaluate(el=>getComputedStyle(el).filter.includes('blur')));await page.locator('#privacyBtn').click();
   if(width===390&&theme==='dark'){
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.dailyHero')).animationName==='signatureEnter');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.locator('.dailyHero').evaluate(el=>getComputedStyle(el).animationName),'none');
   }
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS',width,theme,'balances, all cards, actions, privacy, layout, motion preference');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
