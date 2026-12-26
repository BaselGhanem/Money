/* Actual app UI against artificial, in-memory records: never connects to real Firebase. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const base='http://127.0.0.1:8771/salary/';
const server=spawn('python',['-u','-m','http.server','8771','--bind','127.0.0.1'],{stdio:['ignore','pipe','ignore']});
(async()=>{
 await once(server.stdout,'data');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
 try {
  for(const cfg of [{width:320,height:740,theme:'dark'},{width:390,height:844,theme:'dark'},{width:1440,height:900,theme:'dark'},{width:390,height:844,theme:'light'}]){
   const {width,height,theme}=cfg;
   const page=await browser.newPage({viewport:{width,height},hasTouch:width<500,reducedMotion:'reduce',serviceWorkers:'block'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(9000);
   await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
   await page.route('**/safe-cloud-sync.js*',route=>route.fulfill({contentType:'application/javascript',body:`
    (()=>{const date=new Date().toISOString().slice(0,10),month=date.slice(0,7);
    let data={activeMonth:month,settings:{theme:'${theme}',templatesDismissed:true},accounts:{Test:{opening:100,active:true,order:0},Other:{opening:0,active:true,order:1}},months:{[month]:{items:[
     {id:'edit-test',name:'رحلة تجريبية',type:'expense',amount:21,account:'Test',category:'شخصي',date,time:'10:20',completed:true,recurring:false,notes:'ملاحظة محفوظة',createdAt:date+'T10:20:00Z'},
     {id:'ob-test',name:'التزام تجريبي',type:'expense',amount:7,obligationTotal:7,account:'Test',category:'شخصي',date,time:'08:00',completed:false,recurring:false,notes:'',createdAt:date+'T08:00:00Z'}
    ],transfers:[]}},recurrences:[],paymentAudit:{}};
    window.salarySync={read:()=>structuredClone(data),commit:async next=>{data=structuredClone(next);return structuredClone(data)},getStatus:()=>({mode:'online'}),isBusy:()=>false,isAuthenticated:()=>false,waitForInitialAuth:async()=>{},accountInfo:()=>({signedIn:false}),connect:async()=>{}}})();`
   }));
   await page.goto(base,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.SalaryPlannerBridge&&!document.getElementById('fabToggle').disabled);
   await page.evaluate(()=>{window.salaryLoadingReady?.();window.dispatchEvent(new Event('salary:account-open'))});
   await page.locator('#dailyToday').waitFor({state:'visible'});
   // Use the real journal action button, via its containing menu.
   const edit=page.locator('#dailyToday [data-edit-item="edit-test"]');
   await edit.waitFor({state:'attached'});
   const enclosing=edit.locator('xpath=ancestor::details[1]/summary');
   if(await enclosing.count())await enclosing.click();
   await edit.click();
   const form=page.locator('#transactionForm');
   await form.waitFor({state:'visible'});
   assert.equal(await form.getAttribute('data-entry-mode'),'edit');
   assert.equal(await page.locator('#transactionName').inputValue(),'رحلة تجريبية');
   assert.equal(await page.locator('#transactionAmount').inputValue(),'21');
   assert.equal(await page.locator('#transactionAccount').inputValue(),'Test');
   assert.equal(await page.locator('#transactionTime').inputValue(),'10:20');
   assert.equal(await page.locator('#transactionDetails').evaluate(el=>el.open),false);
   assert.equal(await page.locator('#saveAndNextBtn').isVisible(),false);
   assert.equal(await page.locator('#transactionNameSuggestions').isVisible(),false);
   assert.equal(await page.locator('#editKindToggle').isVisible(),true);
   assert.equal(await page.locator('#transactionKindChoices').isVisible(),false);
   assert.equal(await page.locator('#transactionSaveBtn').textContent(),'حفظ التعديل');
   assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'no horizontal overflow');
   await page.screenshot({path:'/tmp/ratibi-edit-'+width+'-'+theme+'.png'});
   await page.locator('#editKindToggle').click();assert.equal(await page.locator('#transactionKindChoices').isVisible(),true);
   assert.equal(await page.locator('#transactionKindChoices [data-kind=income]').isVisible(),true);
   await page.locator('#editKindToggle').click();
   await page.locator('#transactionDetails > summary').click();
   assert.equal(await page.locator('#transactionNotes').inputValue(),'ملاحظة محفوظة');
   assert.equal(await page.locator('#duplicateTransactionBtn').isVisible(),true);
   assert.equal(await page.locator('#deleteTransactionBtn').isVisible(),true);
   await page.locator('#transactionDetails > summary').click();
   await page.locator('#transactionName').fill('رحلة معدلة');
   await page.locator('#transactionSaveBtn').click();await page.locator('#transactionModal').waitFor({state:'hidden'});
   const saved=await page.evaluate(()=>Object.values(window.salarySync.read().months).flatMap(m=>m.items).find(x=>x.id==='edit-test'));
   assert.equal(saved.name,'رحلة معدلة');assert.equal(saved.amount,21);assert.equal(saved.notes,'ملاحظة محفوظة');assert.equal(saved.time,'10:20');assert.equal(saved.completed,true);
   // Add entry mode remains unchanged, including save-and-add.
   await page.locator(width<500?'#fabToggle':'#dailyAdd').click();await form.waitFor({state:'visible'});
   assert.equal(await form.getAttribute('data-entry-mode'),'new');assert.equal(await page.locator('#transactionKindChoices').isVisible(),true);assert.equal(await page.locator('#saveAndNextBtn').isVisible(),true);assert.equal(await page.locator('#editKindToggle').isVisible(),false);
   await page.keyboard.press('Escape');
   await page.evaluate(()=>window.SalaryPlannerBridge.navigate('obligations'));
   const target=page.locator('button').filter({hasText:'التزام تجريبي'}).first();
   await target.click();await page.locator('[data-edit-item="ob-test"]').filter({visible:true}).click();
   await form.waitFor({state:'visible'});
   assert.equal(await page.locator('#transactionModalTitle').textContent(),'تعديل أصل الالتزام');assert.equal(await page.locator('#transactionCompleted').isDisabled(),true);
   assert.equal(await page.locator('#kindHelp').isVisible(),true);assert.equal(await page.locator('#transactionAmount').inputValue(),'7');
   assert.deepEqual(errors,[]);
   await page.close();console.log('PASS',width,theme,'edit saved, advanced fields preserved, new entry unchanged, obligation guards');
  }
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
