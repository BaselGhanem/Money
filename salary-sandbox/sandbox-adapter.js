(function sandboxAdapter(){
 `use strict`;
 const KEY=`money.salary.sandbox.v1.state`,PREFIX=`money.salary.sandbox.v1.`,MARKER=`salary-sandbox-v1`,core=window.SalarySyncCore;
 if(!core||window.firebase)throw Error(`Sandbox isolation preflight failed`);
 const nativeSet=Storage.prototype.setItem,nativeRemove=Storage.prototype.removeItem;
 const read=()=>JSON.parse(localStorage.getItem(KEY)||`null`);
 const date=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,`0`)}-${String(d.getDate()).padStart(2,`0`)}`;
 function seed(){
  const now=new Date(),start=new Date(now.getFullYear(),now.getMonth(),now.getDate()-2,9),previous=new Date(start.getFullYear(),start.getMonth()-1,Math.min(start.getDate(),28),9),before=new Date(start.getFullYear(),start.getMonth(),start.getDate()-1,9),next=new Date(start.getFullYear(),start.getMonth()+1,Math.min(start.getDate()+2,28),9);
  const day=date(start),prior=date(previous),old=date(before),future=date(next),today=date(now),month=day.slice(0,7),futureMonth=future.slice(0,7),bank=`Demo Bank`,wallet=`Demo Wallet`;
  const state={_sandboxMarker:MARKER,activeMonth:today.slice(0,7),settings:{siteName:`فلوسي | Sandbox`,subtitle:`بيئة اختبار معزولة`,userName:`مستخدم تجريبي`,currency:`د.أ`,theme:`dark`,accent:`#099999`,motion:false,privacy:false,defaultAccount:bank,lastAccount:bank,budget:300,templatesDismissed:true},accounts:{[bank]:{opening:100,active:true,order:0,symbol:`DB`},[wallet]:{opening:50,active:true,order:1,symbol:`DW`},[`Demo Empty`]:{opening:0,active:true,order:2,symbol:`DE`}},categories:[`دخل`,`شخصي`,`فواتير`,`مواصلات`,`غير مصنف`].map(name=>({name,color:`#099999`,active:true})),recurrences:[],months:{},paymentAudit:{}};
  const add=(x,transfer=false)=>{const m=x.date.slice(0,7);state.months[m]||={items:[],transfers:[]};state.months[m][transfer?`transfers`:`items`].push(x)};
  const movement=(id,name,type,amount,account,d,time,extra={})=>({id,name,type,amount,account,date:d,time,createdAt:`${d}T${time}:00`,category:type===`income`?`دخل`:`شخصي`,completed:true,recurring:false,notes:`Sandbox synthetic fixture`,...extra});
  add(movement(`demo-salary-old`,`إيداع الراتب من شركتي إلى بنكي`,`income`,800,bank,prior,`08:00`));
  add(movement(`demo-old-expense`,`مصروف الدورة السابقة`,`expense`,650,bank,old,`09:00`));
  add(movement(`demo-salary`,`إيداع الراتب من شركتي إلى بنكي`,`income`,1000,bank,day,`08:00`));
  add(movement(`demo-expense`,`شراء تجريبي`,`expense`,120,bank,day,`10:00`));
  add(movement(`demo-bill`,`فاتورة تجريبية`,`expense`,70,bank,day,`12:00`,{completed:false,obligationTotal:100,salaryMonth:month,category:`فواتير`}));
  add(movement(`demo-payment`,`دفعة · فاتورة تجريبية`,`expense`,30,wallet,day,`13:00`,{obligationId:`demo-bill`,paymentMethod:`partial`,category:`فواتير`}));
  add(movement(`demo-future`,`التزام الدورة القادمة`,`expense`,90,bank,future,`09:00`,{completed:false,obligationTotal:90,salaryMonth:futureMonth,category:`فواتير`}));
  add({id:`demo-transfer`,from:bank,to:wallet,amount:50,date:day,time:`11:00`,createdAt:`${day}T11:00:00`,completed:true,notes:`حوالة تجريبية`},true);
  state.months[state.activeMonth]||={items:[],transfers:[]};return state;
 }
 let stored;try{stored=read()}catch{}if(stored?._sandboxMarker!==MARKER)nativeSet.call(localStorage,KEY,JSON.stringify(seed()));
 nativeSet.call(sessionStorage,PREFIX+`unlocked`,`1`);
 let view=core.copy(read()),status={mode:`local`,message:`Sandbox local only`};
 const formOpen=()=>!!document.querySelector(`.modal:not(.hidden)`);
 const publish=()=>window.dispatchEvent(new CustomEvent(`salary:cloud-state`,{detail:core.copy(read())}));
 // The same local write guard used by production, but only for this sandbox key.
 Storage.prototype.setItem=function(key,value){
  if(this!==localStorage||key!==KEY)return nativeSet.call(this,key,value);
  const next=JSON.parse(String(value));if(next?._sandboxMarker!==MARKER)throw Error(`Only sandbox data is accepted`);
  const stored=read();let result=next;
  if(window.UnifiedSandboxBridge?.enabled()&&window.UnifiedTransactionEngine){const gateway=window.UnifiedTransactionEngine.create(window.UnifiedFinancialEngine,core,window.FinancialStory);result=gateway.prepare(view||stored,next,{remote:stored}).state;}else{if(view&&stored&&!core.equal(view,stored))result=core.merge(view,next,stored);if(view)core.merge(view,result,result);}
  if(stored?.months&&window.FinancialStory?.validateLockedChanges&&!window.FinancialStory.validateLockedChanges(stored,result))throw new core.SyncConflict(`closed salary cycle modification`);
  nativeSet.call(this,key,JSON.stringify(result));view=core.copy(result);
  if(!core.equal(result,next)&&!formOpen())queueMicrotask(publish);
 };
 Storage.prototype.removeItem=function(key){if(this===localStorage&&key===KEY)throw Error(`Use Sandbox reset`);return nativeRemove.call(this,key)};
 window.addEventListener(`storage`,ev=>{if(ev.key!==KEY||!ev.newValue||formOpen())return;const next=JSON.parse(ev.newValue);if(next._sandboxMarker!==MARKER)return;view=core.copy(next);publish()});
 window.salarySync={waitForInitialAuth:async()=>true,isAuthenticated:()=>true,connect:async()=>true,getStatus:()=>status,restore:async state=>{if(state?._sandboxMarker!==MARKER)throw Error(`يسمح فقط باستيراد نسخة تم تصديرها من بيئة Sandbox`);const safe=core.copy(state);core.validateAndRecompute(safe);nativeSet.call(localStorage,KEY,JSON.stringify(safe));view=core.copy(safe);return true}};
 window.SalarySandbox=Object.freeze({key:KEY,fixture:()=>core.copy(seed()),snapshot:()=>core.copy(read()),reset:()=>{if(!confirm(`إعادة بيانات الاختبار إلى الحالة الأصلية؟ لن تتغير بياناتك الفعلية.`))return;nativeSet.call(localStorage,KEY,JSON.stringify(seed()));location.reload()}});
 document.getElementById(`sandboxReset`).onclick=window.SalarySandbox.reset;
})();
