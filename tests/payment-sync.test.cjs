const test=require(`node:test`),assert=require(`node:assert/strict`),fs=require(`node:fs`),vm=require(`node:vm`);
const core=require(`../salary/sync-core.js`);
const clone=core.copy;
function state(){return {activeMonth:`2026-10`,accounts:{bank:{opening:1000,active:true}},settings:{currency:`JOD`},recurrences:[{id:`r`,enabled:true,startMonth:`2026-10`,versions:[{from:`0000-01-01`,day:1}],template:{amount:240,type:`expense`,account:`bank`,name:`Monthly service`}}],months:{'2026-10':{items:[{id:`service`,name:`Monthly service`,type:`expense`,account:`bank`,amount:240,obligationTotal:240,completed:false,date:`2026-10-01`,recurring:true,recurrenceId:`r`,recurrenceMonth:`2026-10`},{id:`oneoff`,name:`One-off debt`,type:`expense`,account:`bank`,amount:200,obligationTotal:200,completed:false,date:`2026-10-01`,recurring:false}],transfers:[]}}}}
function payment(s,id,parent,amount,date=`2026-10-06`){const p={id,obligationId:parent,amount,date,type:`expense`,account:`bank`,completed:true,recurring:false};s.months[date.slice(0,7)]||={items:[],transfers:[]};s.months[date.slice(0,7)].items.push(p);s.paymentAudit||={};s.paymentAudit[`audit-${id}`]={id:`audit-${id}`,action:`create`,paymentId:id,obligationId:parent,after:clone(p)};return p}
const all=s=>Object.values(s.months).flatMap(m=>m.items),balance=s=>1000-all(s).filter(x=>x.completed).reduce((sum,x)=>sum+x.amount,0);
test(`legacy full-document overwrite reproducibly loses a confirmed payment`,()=>{const base=state(),a=clone(base),b=clone(base);payment(a,`p1`,`service`,120);let cloud=clone(a);cloud=clone(b);assert.equal(all(cloud).some(x=>x.id===`p1`),false)});
test(`stale tab preserves a payment created on another device`,()=>{const base=state(),a=clone(base),b=clone(base);payment(a,`p1`,`service`,120);b.settings.theme=`light`;const merged=core.merge(base,b,a);assert.equal(all(merged).find(x=>x.id===`service`).amount,120);assert.equal(all(merged).filter(x=>x.obligationId).length,1);assert.equal(merged.settings.theme,`light`)});
test(`partial and full payments on different days survive merge and reload`,()=>{const base=state(),a=clone(base),b=clone(base);payment(a,`p1`,`service`,120,`2026-10-06`);payment(a,`h1`,`oneoff`,150,`2026-10-05`);payment(b,`p2`,`service`,120,`2026-10-14`);payment(b,`h2`,`oneoff`,50,`2026-10-15`);const merged=JSON.parse(JSON.stringify(core.merge(base,a,b)));for(const id of [`service`,`oneoff`]){const item=all(merged).find(x=>x.id===id);assert.equal(item.amount,0);assert.equal(item.completed,true)}assert.equal(balance(merged),560);assert.equal(Object.keys(merged.paymentAudit).length,4);assert.equal(merged.recurrences[0].enabled,true);assert.equal(merged.recurrences[0].template.amount,240);assert.equal(all(merged).find(x=>x.id===`oneoff`).recurring,false)});
test(`concurrent full payments cannot overpay the same obligation`,()=>{const base=state(),a=clone(base),b=clone(base);payment(a,`p1`,`service`,240);payment(b,`p2`,`service`,240);assert.throws(()=>core.merge(base,a,b),/exceed/)});
test(`same payment ID is idempotent when a request is retried`,()=>{const base=state(),a=clone(base);payment(a,`p1`,`service`,120);const merged=core.merge(base,a,a);assert.equal(all(merged).filter(x=>x.id===`p1`).length,1);assert.equal(balance(merged),880)});
test(`payment moving across months remains one record`,()=>{const base=state();payment(base,`p1`,`service`,120);const a=clone(base),b=clone(base);const p=a.months[`2026-10`].items.pop();p.date=`2026-11-01`;a.months[`2026-11`]={items:[p],transfers:[]};b.settings.theme=`light`;const merged=core.merge(base,a,b);assert.equal(all(merged).filter(x=>x.id===`p1`).length,1);assert.equal(merged.months[`2026-11`].items[0].amount,120)});
test(`unreceipted payment deletion or erased audit is rejected`,()=>{const base=state();payment(base,`p1`,`service`,120);const local=clone(base);local.months[`2026-10`].items=local.months[`2026-10`].items.filter(x=>x.id!==`p1`);assert.throws(()=>core.merge(base,local,base),/removed without/);const clearAudit=clone(base);delete clearAudit.paymentAudit;assert.throws(()=>core.merge(base,clearAudit,base),/audit removed/)});
test(`explicit deletion receipt allows a deliberate payment correction`,()=>{const base=state();payment(base,`p1`,`service`,120);const local=clone(base);local.months[`2026-10`].items=local.months[`2026-10`].items.filter(x=>x.id!==`p1`);local.paymentAudit.d1={id:`d1`,action:`delete`,paymentId:`p1`,before:clone(all(base).find(x=>x.id===`p1`))};const result=core.merge(base,local,base);assert.equal(all(result).find(x=>x.id===`service`).amount,240);assert.equal(balance(result),1000)});
test(`conflicting edits and orphan payments stop synchronization`,()=>{const base=state(),a=clone(base),b=clone(base);a.accounts.bank.opening=500;b.accounts.bank.opening=900;assert.throws(()=>core.merge(base,a,b),core.SyncConflict);const invalid=clone(base);payment(invalid,`p1`,`missing`,50);assert.throws(()=>core.merge(base,invalid,base),/invalid payment/)});
test(`generated recurring occurrences with different IDs cannot be double-counted`,()=>{const base=state(),a=clone(base),b=clone(base);for(const [s,id] of [[a,`newA`],[b,`newB`]])s.months[`2026-11`]={items:[{...clone(s.months[`2026-10`].items[0]),id,date:`2026-11-01`,recurrenceMonth:`2026-11`}],transfers:[]};assert.throws(()=>core.merge(base,a,b),/duplicate recurrence/)});
function appHarness(initial){
 const source=fs.readFileSync(`salary/app-part1.txt`,`utf8`),part2=fs.readFileSync(`salary/app-part2.txt`,`utf8`);
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{value:``,dataset:{},disabled:false,classList:{toggle(){}},removeAttribute(name){delete this[name]},focus(){}});return elements.get(id)};
 let raw=JSON.stringify(initial),fail=false;const notices=[];
 const context={S:`salary_manager_v2`,st:clone(initial),$,id:(()=>{let id=0;return()=>`token-${++id}`})(),roundMoney:v=>Math.round(Number(v)*100)/100,n:Number,byMovement:()=>0,money:v=>`${v}`,e:String,accountLabel:String,empty:()=>``,validDate:d=>/^\d{4}-\d{2}-\d{2}$/.test(d),localToday:()=>`2026-10-20`,localTimeNow:()=>`12:00`,validTime:value=>/^\d{2}:\d{2}$/.test(value),formatMovementDate:String,document:{addEventListener(){}},writable:()=>true,toast:s=>notices.push(s),open(){},close(){},apply(){},render(){},console,Event:class{},window:{dispatchEvent(){}},localStorage:{getItem:()=>raw,setItem:(k,v)=>{if(fail)throw new Error(`QuotaExceededError`);raw=v}}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(`salary/financial-story.js`,`utf8`),context);vm.runInContext(source.slice(source.indexOf(`function obligationEntries`),source.indexOf(`\nconst mon=`)),context);
 const start=part2.indexOf('$(`obligationPaymentForm`).onsubmit=');const end=part2.indexOf('\n$(`transactionName`).addEventListener',start);vm.runInContext(part2.slice(start,end),context);
 return {context,$,notices,get:()=>JSON.parse(raw),fail:()=>{fail=true},submit:()=>$(`obligationPaymentForm`).onsubmit({preventDefault(){}}),prepare:(id,amount,date,full=false)=>{context.openObligationPayment(id,full);$(`paymentAmount`).value=amount;$(`paymentDate`).value=date;$(`paymentAccount`).value=`bank`}};
}
test(`actual application handlers record all four payments and their action receipts`,()=>{const h=appHarness(state());for(const [id,amount,date,full] of [[`service`,120,`2026-10-06`,false],[`oneoff`,150,`2026-10-05`,false],[`service`,120,`2026-10-14`,true],[`oneoff`,50,`2026-10-15`,true]]){h.prepare(id,amount,date,full);h.submit()}const saved=h.get();assert.equal(all(saved).filter(x=>x.obligationId).length,4);assert.equal(all(saved).find(x=>x.id===`service`).amount,0);assert.equal(all(saved).find(x=>x.id===`oneoff`).amount,0);assert.equal(all(saved).at(-1).paymentMethod,`remaining`);assert.equal(Object.values(saved.paymentAudit).filter(x=>x.method===`remaining`).length,2);h.submit();assert.equal(all(h.get()).filter(x=>x.obligationId).length,4)});
test(`storage failure does not report success or leave an in-memory payment`,()=>{const h=appHarness(state());h.prepare(`service`,120,`2026-10-06`);h.fail();h.submit();assert.equal(all(h.get()).filter(x=>x.obligationId).length,0);assert.equal(all(h.context.st).filter(x=>x.obligationId).length,0);assert.match(h.notices.at(-1),/لم يتاكد/);assert.equal(h.$(`paymentSave`).disabled,false)});
test(`a new month for Monthly service is 240; One-off debt is never generated again`,()=>{const s=state();payment(s,`p1`,`service`,240);payment(s,`h1`,`oneoff`,200);core.validateAndRecompute(s);const source=fs.readFileSync(`salary/app-part1.txt`,`utf8`),ctx={st:s,n:Number,id:()=>`next-service`,localToday:()=>`2026-10-20`,normalizeRecurrences(){},inMonthDate:(m,d)=>d};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf(`function recurrenceDate`),source.indexOf(`function registerRecurrence`)),ctx);ctx.ensure(`2026-11`);assert.equal(s.months[`2026-11`].items.length,1);assert.equal(s.months[`2026-11`].items[0].amount,240);assert.equal(s.months[`2026-11`].items[0].completed,false)});
function server(initial){
 const s={data:initial?{payload:clone(initial),revision:0}:null,listeners:[],writes:0,fail:false,authUser:{uid:`test-user`},tail:Promise.resolve()};
 const snapshot=()=>({exists:!!s.data,data:()=>clone(s.data),metadata:{hasPendingWrites:false}});
 s.reference={get:async()=>snapshot(),onSnapshot:(fn)=>{s.listeners.push(fn);return()=>{s.listeners=s.listeners.filter(x=>x!==fn)}}};
 s.db={collection:()=>({doc:()=>({collection:()=>({doc:()=>s.reference})})}),runTransaction:async fn=>{
  const preceding=s.tail;let release;s.tail=new Promise(resolve=>release=resolve);await preceding;
  try{if(s.fail)throw Object.assign(new Error(`Network offline`),{code:`unavailable`});let pending;const result=await fn({get:async()=>snapshot(),set:(ref,data)=>{pending=clone(data)}});if(pending){s.data=pending;s.writes++;for(const listener of s.listeners)listener(snapshot())}return result}finally{release()}
 }};return s;
}
function syncHarness(s,initial,persisted={}){
 const listeners=new Map(),timers=new Map(),elements=new Map();let timerId=0,authCallback,form=false;
 const element=()=>({dataset:{},style:{},hidden:false,textContent:``,set innerHTML(v){this.html=v},get innerHTML(){return this.html},querySelector:()=>element(),querySelectorAll:()=>[],append(){},addEventListener(){},focus(){},click(){},remove(){}});
 const context={SalarySyncCore:core,console:{warn(){}},crypto:{randomUUID:()=>`uuid-${Math.random()}`},firebase:{apps:[{}],app:()=>({}),initializeApp:()=>({}),auth:Object.assign(()=>({setPersistence:async()=>{},onAuthStateChanged:fn=>authCallback=fn,signOut(){},signInWithPopup(){}}),{GoogleAuthProvider:class{},Auth:{Persistence:{LOCAL:`local`}}}),firestore:Object.assign(()=>s.db,{FieldValue:{serverTimestamp:()=>`server-time`}})},document:{documentElement:{classList:{add(){},remove(){}}},head:{append(){}},body:{append:node=>{if(node.id)elements.set(node.id,node)}},getElementById:id=>elements.get(id),createElement:()=>element(),querySelector:()=>form?{}:null,addEventListener:(type,fn)=>listeners.set(`document:${type}`,fn)},Blob,URL,Event:class{constructor(type){this.type=type}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail}},queueMicrotask,setTimeout:fn=>{const id=++timerId;timers.set(id,fn);return id},clearTimeout:id=>timers.delete(id)};
 context.window=context;context.addEventListener=(type,fn)=>{const list=listeners.get(type)||[];list.push(fn);listeners.set(type,list)};context.dispatchEvent=event=>{for(const fn of listeners.get(event.type)||[])fn(event)};
 vm.createContext(context);
 vm.runInContext('class Storage{constructor(){this.data=new Map()}getItem(k){return this.data.get(k)??null}setItem(k,v){this.data.set(k,String(v))}removeItem(k){this.data.delete(k)}};this.Storage=Storage;this.localStorage=new Storage();this.sessionStorage=new Storage();',context);
 for(const [key,value] of Object.entries(persisted))context.localStorage.setItem(key,value);
 context.localStorage.setItem(`salary_manager_v2`,JSON.stringify(initial));
 vm.runInContext(fs.readFileSync(`salary/safe-cloud-sync.js`,`utf8`),context);
 return {context,get:()=>JSON.parse(context.localStorage.getItem(`salary_manager_v2`)),write:value=>context.localStorage.setItem(`salary_manager_v2`,JSON.stringify(value)),login:()=>authCallback(s.authUser),setForm:value=>{form=value},click:()=>listeners.get(`document:click`)?.(),status:()=>context.salarySync.getStatus(),async drain(limit=20){for(let iteration=0;iteration<limit;iteration++){const work=[...timers.values()];timers.clear();for(const fn of work)await fn();await new Promise(resolve=>setImmediate(resolve));if(!timers.size)break}}};
}
test(`adapter serializes Firestore transactions and retains both devices' payments`,async()=>{const initial=state(),s=server(initial),a=syncHarness(s,initial),b=syncHarness(s,initial);await a.login();await b.login();const one=a.get(),two=b.get();payment(one,`p1`,`service`,120);payment(two,`h1`,`oneoff`,150);a.write(one);b.write(two);await Promise.all([a.drain(),b.drain()]);await a.drain();await b.drain();assert.equal(all(s.data.payload).filter(x=>x.obligationId).length,2);assert.equal(all(a.get()).filter(x=>x.obligationId).length,2);assert.equal(all(b.get()).filter(x=>x.obligationId).length,2);assert.equal(a.status().mode,`online`);assert.equal(b.status().mode,`online`)});
test(`adapter network failure keeps the local receipt and does not claim cloud success`,async()=>{const initial=state(),s=server(initial),h=syncHarness(s,initial);await h.login();s.fail=true;const next=h.get();payment(next,`p1`,`service`,120);h.write(next);await h.drain();assert.equal(all(h.get()).filter(x=>x.obligationId).length,1);assert.equal(all(s.data.payload).filter(x=>x.obligationId).length,0);assert.equal(h.status().mode,`error`);s.fail=false;h.context.salarySync.retry();await h.drain();assert.equal(all(s.data.payload).filter(x=>x.obligationId).length,1);assert.equal(h.status().mode,`online`)});
test(`first connection safely merges a cloud payment into an unchanged local copy`,async()=>{const initial=state(),remote=clone(initial);payment(remote,`p1`,`service`,120);const s=server(remote),h=syncHarness(s,initial);await h.login();assert.equal(h.status().mode,`online`);assert.equal(all(h.get()).filter(x=>x.obligationId).length,1);assert.equal(all(s.data.payload).filter(x=>x.obligationId).length,1);assert.equal(s.writes,0)});
test(`adapter creates the first cloud document`,async()=>{const s=server(null),h=syncHarness(s,state());await h.login();assert.ok(s.data?.payload);assert.equal(s.writes,1);assert.equal(h.status().mode,`online`)});
test(`adapter rejects a stale old-client snapshot removing a recorded payment`,async()=>{const initial=state();payment(initial,`p1`,`service`,120);const s=server(initial),h=syncHarness(s,initial);await h.login();s.data={payload:state(),clientId:`old-client`};for(const fn of s.listeners)fn({exists:true,data:()=>clone(s.data),metadata:{hasPendingWrites:false}});await h.drain();assert.equal(h.status().mode,`error`);assert.equal(all(h.get()).filter(x=>x.obligationId).length,1)});

test(`restore epoch survives subsequent ordinary writes`,async()=>{const initial=state(),s=server(initial),h=syncHarness(s,initial);await h.login();await h.context.salarySync.restore(initial);const epoch=s.data.restoreEpoch;assert.ok(epoch&&epoch!==`none`);for(const [id,parent,amount] of [[`p1`,`service`,120],[`p2`,`oneoff`,50]]){const next=h.get();payment(next,id,parent,amount);h.write(next);await h.drain();assert.equal(s.data.restoreEpoch,epoch);assert.equal(h.status().mode,`online`)}assert.equal(all(s.data.payload).filter(x=>x.obligationId).length,2)});
test(`offline payment survives a full browser restart with a persistent acknowledged baseline`,async()=>{const initial=state(),s=server(initial),h=syncHarness(s,initial);await h.login();s.fail=true;const next=h.get();payment(next,`offline-pay`,`service`,120);h.write(next);await h.drain();assert.equal(all(s.data.payload).filter(x=>x.obligationId).length,0);const disk=Object.fromEntries(h.context.localStorage.data);s.listeners=[];s.fail=false;const reopened=syncHarness(s,h.get(),disk);await reopened.login();await reopened.drain();assert.equal(all(s.data.payload).filter(x=>x.obligationId).length,1);assert.equal(all(reopened.get()).find(x=>x.id===`offline-pay`).amount,120);assert.equal(reopened.status().mode,`online`)});

test('returning account without a trustworthy baseline keeps unsent records for review',async()=>{const initial=state(),local=clone(initial);payment(local,'local-only','service',120);const s=server(initial),h=syncHarness(s,local,{'money.salary.local-owner.v1':'test-user'});await h.login();assert.equal(h.status().mode,'error');assert.equal(all(h.get()).find(x=>x.id==='local-only').amount,120);assert.equal(all(s.data.payload).some(x=>x.id==='local-only'),false)});
test('same-day pre-salary payment is locked; an after-salary payment can settle a carried obligation',()=>{const initial=state(),sal=(id,date,time)=>({id,date,time,type:'income',name:'إيداع الراتب من شركتي إلى بنكي',account:'bank',amount:1000,completed:true});initial.months['2026-10'].items.push(sal('oct','2026-10-01','00:00'));initial.months['2026-11']={items:[sal('nov','2026-11-26','12:00')],transfers:[]};const h=appHarness(initial);h.prepare('service',120,'2026-11-26');h.$('paymentTime').value='08:00';h.submit();assert.equal(all(h.get()).filter(x=>x.obligationId).length,0);h.$('paymentTime').value='13:00';h.submit();assert.equal(all(h.get()).filter(x=>x.obligationId).length,1);assert.equal(h.context.obligationSummary(h.context.findObligation('service').item).remaining,120)});

test('future-dated completed obligation payment is refused without writing any receipt',()=>{const h=appHarness(state());h.prepare('service',120,'2099-12-31');h.submit();assert.equal(all(h.get()).filter(x=>x.obligationId).length,0);assert.match(h.notices.at(-1),/مستقبلي/);assert.equal(h.$('paymentSave').disabled,false)});
test('legacy completed future payment is reserved but not counted as actually paid',()=>{const s=state();payment(s,'now','service',120,'2026-10-06');payment(s,'future','service',120,'2099-12-31');const h=appHarness(s);const summary=h.context.obligationSummary(h.context.findObligation('service').item);assert.equal(summary.paid,120);assert.equal(summary.remaining,120);assert.equal(summary.available,0);assert.equal(summary.futurePaid,120);h.prepare('service',1,'2026-10-20');h.submit();assert.equal(all(h.get()).filter(x=>x.obligationId).length,2)});

test('confirmed overage from the actual payment form preserves the original plan in cloud and on reload',async()=>{
 const initial=state(),form=appHarness(initial);form.context.confirm=()=>true;
 form.prepare('service',260,'2026-10-06');form.submit();
 const local=form.get(),p=all(local).find(x=>x.obligationId==='service');
 assert.equal(p.amount,260);assert.equal(p.overageApproval.approvedTotal,260);
 assert.equal(Object.values(local.paymentAudit)[0].after.overageApproval.paymentAmount,260);
 const cloud=server(initial),device=syncHarness(cloud,initial);await device.login();device.write(local);await device.drain();
 const saved=cloud.data.payload;assert.equal(all(saved).find(x=>x.id==='service').obligationTotal,240);
 assert.equal(all(saved).find(x=>x.id==='service').amount,0);
 assert.equal(all(saved).filter(x=>x.obligationId==='service').length,1);
 const fresh=syncHarness(cloud,initial);await fresh.login();
 assert.equal(all(fresh.get()).find(x=>x.obligationId==='service').amount,260);
});

test('cancelled overage stays out of the ledger and independent confirmed overages are not combined',()=>{
 const initial=state(),form=appHarness(initial);form.context.confirm=()=>false;
 form.prepare('service',260,'2026-10-06');form.submit();
 assert.equal(all(form.get()).filter(x=>x.obligationId).length,0);
 const a=clone(initial),b=clone(initial);
 payment(a,'pay-a','service',260);payment(b,'pay-b','service',270);
 for(const s of [a,b]){const p=all(s).at(-1);p.overageApproval={paymentId:p.id,obligationId:'service',paymentAmount:p.amount,plannedTotal:240,approvedTotal:p.amount};assert.doesNotThrow(()=>core.merge(initial,s,initial))}
 assert.throws(()=>core.merge(initial,a,b),/exceed/);
 const changed=clone(a);all(changed).at(-1).amount=261;assert.throws(()=>core.merge(a,changed,a),/exceed/);
});

test('existing overage stays intact through an unrelated edit without granting a new overpayment',()=>{
 const initial=state();payment(initial,'legacy','service',260);
 const next=clone(initial);next.settings.theme='light';const merged=core.merge(initial,next,initial);
 assert.equal(all(merged).find(x=>x.id==='legacy').amount,260);
 assert.equal(all(merged).find(x=>x.id==='service').obligationTotal,240);
 payment(next,'new','service',1);assert.throws(()=>core.merge(initial,next,initial),/exceed/);
});

test('temporary connection failure retries a saved payment exactly once after recovery',async()=>{
 const initial=state(),cloud=server(initial),h=syncHarness(cloud,initial);
 await h.login();
 const next=h.get();payment(next,'p-retry','service',120);cloud.fail=true;h.write(next);
 await h.drain(1);
 assert.equal(h.status().mode,'error');assert.equal(cloud.writes,0);
 cloud.fail=false;
 await h.drain();
 assert.equal(h.status().mode,'online');assert.equal(cloud.writes,1);
 assert.equal(all(cloud.data.payload).filter(p=>p.id==='p-retry').length,1);
});
