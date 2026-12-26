/* Settings navigation and native APK update shortcut: synthetic fixtures only. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const origin='http://127.0.0.1:8772';
const server=spawn('python',['-u','-m','http.server','8772','--bind','127.0.0.1'],{stdio:['ignore','pipe','ignore']});
(async()=>{
 await once(server.stdout,'data');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  for(const cfg of [{width:320,height:740,theme:'dark',native:true},{width:390,height:844,theme:'dark',native:true},{width:390,height:844,theme:'light',native:false},{width:1440,height:900,theme:'dark',native:false}]){
   const {width,height,theme,native}=cfg;const base=origin+(native?'/android/ratibi-cloud/assets/ratibi/':'/salary/');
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
    const pill=document.createElement('div');pill.id='moneyCloudPill';pill.dataset.mode='online';pill.innerHTML='<span data-cloud-label>متصل بالسحابة</span>';document.body.append(pill);window.salarySync={read:()=>structuredClone(data),commit:async next=>{data=structuredClone(next);return structuredClone(data)},getStatus:()=>({mode:'online'}),isBusy:()=>false,isAuthenticated:()=>false,waitForInitialAuth:async()=>{},accountInfo:()=>({signedIn:false}),connect:async()=>{}}})();`
   }));
   await page.goto(base,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.SalaryPlannerBridge&&!document.getElementById('fabToggle').disabled);
   await page.evaluate(()=>{window.salaryLoadingReady?.();window.dispatchEvent(new Event('salary:account-open'))});
   await page.locator('#dailyHome').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.getElementById('loader').classList.contains('done'),{},{timeout:10000});
   await page.evaluate(()=>window.SalaryPlannerBridge.navigate('settings'));
   await page.locator('#settingsPage').waitFor({state:'visible'});
   const nav=page.locator('#settingsPage>.sectionSpy');
   assert.equal(await nav.locator('button').count(),6);
   const labels=[native?'التحديث':'التطبيق','الهوية','المظهر','السلوك','النسخ الاحتياطي','السحابة'];
   for(let i=0;i<labels.length;i++){
    const b=nav.getByRole('button',{name:labels[i],exact:true});
    await b.click();
    const e=page.locator('#settingsPageSection'+i);
    const selector=i===5?'#cloudSettingCard':'#settingsPageSection'+i;
    const state=await page.locator(selector).evaluate(el=>({open:!el.closest('details:not([open])'),rect:el.getBoundingClientRect().height}));
    assert.equal(state.open,true,labels[i]+' still collapsed');assert.ok(state.rect>0,labels[i]+' invisible');
   }
   const title=await page.locator('#settingsPage .settingsHeading h1').evaluate(el=>({height:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight)||parseFloat(getComputedStyle(el).fontSize)*1.4,scroll:el.scrollWidth,client:el.clientWidth}));
   assert.ok(title.height<=title.line+2,JSON.stringify(title));
   const shortcut=page.locator('[data-setting-target="installAppBtn"]');
   assert.equal(await shortcut.isEnabled(),true);
   if(native){
    assert.match(await shortcut.textContent(),/فحص التحديث/);
    assert.equal(await page.locator('#installAppBtn').getAttribute('data-native-update'),'true');
    let hit=false;await page.route('**/__android-update',route=>{hit=true;return route.fulfill({status:200,contentType:'text/html',body:'<p>Native update endpoint</p>'})});
    await shortcut.click();await page.waitForURL('**/__android-update');assert.equal(hit,true,'native update shortcut not triggered');
   }
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS',width,theme,'settings shortcuts, expanded sections, update route, title layout');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
