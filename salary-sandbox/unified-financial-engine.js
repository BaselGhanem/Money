(function(root){
const api=(function unifiedEngine(){
 `use strict`;
 const VERSION=`0.2.0-shadow`,ZONE=`Asia/Amman`,ANCHOR=`17056177-1328-483d-91a0-0fb743ff1f89`,SALARY=`إيداع الراتب من شركتي إلى بنكي`;
 const clone=x=>JSON.parse(JSON.stringify(x)),sum=(xs,f=x=>x)=>xs.reduce((a,x)=>a+f(x),0);
 const validDate=x=>typeof x===`string`&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(`${x}T12:00:00Z`))&&new Date(`${x}T12:00:00Z`).toISOString().slice(0,10)===x;
 const validTime=x=>typeof x===`string`&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
 const validMonth=x=>typeof x===`string`&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x);
 const clock=new Intl.DateTimeFormat(`en-CA`,{timeZone:ZONE,year:`numeric`,month:`2-digit`,day:`2-digit`,hour:`2-digit`,minute:`2-digit`,hourCycle:`h23`});
 function nowStamp(d=new Date()){const p=Object.fromEntries(clock.formatToParts(d).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`}
 function cents(v){const x=Number(v);if(v===null||v===``||!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER/100)throw Error(`Invalid monetary amount`);return Math.sign(x)*Math.round((Math.abs(x)+Number.EPSILON)*100)}
 const shift=(month,k)=>{const [y,m]=month.split(`-`).map(Number);return new Date(Date.UTC(y,m-1+k,1)).toISOString().slice(0,7)};
 const dayAt=(m,d)=>{const [y,k]=m.split(`-`).map(Number);return `${m}-${String(Math.min(Math.max(1,Number(d)||1),new Date(Date.UTC(y,k,0)).getUTCDate())).padStart(2,`0`)}`};
 const salary=x=>x.type===`income`&&(x.recurrenceId===ANCHOR||x.name===SALARY);
 const stamp=x=>validDate(x.date)?`${x.date}T${validTime(x.time)?x.time:x.createdAt&&Number.isFinite(Date.parse(x.createdAt))&&/(?:Z|[+-]\d{2}:\d{2})$/.test(x.createdAt)?nowStamp(new Date(x.createdAt)).slice(11):`00:00`}`:``;
 const cmp=(a,b)=>stamp(a).localeCompare(stamp(b))||String(a.createdAt||``).localeCompare(String(b.createdAt||``))||String(a.id||``).localeCompare(String(b.id||``));
 const normalName=s=>String(s||``).normalize(`NFKC`).replace(/[\u064B-\u065F\u0670\u0640]/g,``).replace(/[أإآ]/g,`ا`).replace(/\s+/g,` `).trim().toLowerCase();
 const stable=x=>x===undefined?`undefined`:x===null||typeof x!==`object`?JSON.stringify(x):Array.isArray(x)?`[${x.map(stable).join(`,`)}]`:`{${Object.keys(x).sort().map(k=>`${JSON.stringify(k)}:${stable(x[k])}`).join(`,`)}}`;
 function recurrenceDate(rule,month,fallback=1){let day=fallback;const versions=[...(rule?.versions||[])].filter(v=>Number(v.day)>=1&&Number(v.day)<=31).sort((a,b)=>String(a.from).localeCompare(String(b.from)));if(versions.length)day=versions[0].day;for(const v of versions)if(v.from<=dayAt(month,v.day))day=v.day;return dayAt(month,day)}
 function versionAt(list,date,initial,field){let value=initial;for(const v of [...(list||[])].sort((a,b)=>String(a.from).localeCompare(String(b.from))))if(v.from<=date)value=v[field];return value}
 function create(input,{asOf=nowStamp()}={}){
  if(!validDate(asOf.slice(0,10))||!validTime(asOf.slice(11))||asOf[10]!==`T`)throw Error(`Explicit asOf must be YYYY-MM-DDTHH:mm`);
  const state=clone(input),today=asOf.slice(0,10),diagnostics=[],seenDiagnostics=new Set(),add=(code,id,detail,severity=`high`)=>{const key=JSON.stringify([code,id,detail]);if(!seenDiagnostics.has(key)){seenDiagnostics.add(key);diagnostics.push({code,id,detail,severity})}};
  const accounts=Object.fromEntries(Object.entries(state.accounts||{}).map(([k,v])=>[k,{...v}]));
  const rules=new Map((state.recurrences||[]).map(r=>[r.id,r]));
  const rows=[],ids=new Set(),occurrences=new Map();
  function amount(v,id){try{const m=cents(v);if(Math.abs(Number(v)*100-m)>1e-6)add(`PRECISION`,id,`Stored amount has more than two decimal places`,`review`);return m}catch{add(`INVALID_AMOUNT`,id,`Non-finite or unsafe amount`,`critical`);return null}}
  for(const [month,data] of Object.entries(state.months||{}))for(const kind of [`items`,`transfers`])for(const raw of data[kind]||[]){
   const x={...raw,month,kind,...(kind===`transfers`?{type:`transfer`,account:raw.from,toAccount:raw.to}:{})};
   x.minor=amount(x.amount,x.id);x.at=stamp(x);x.isParent=x.type===`expense`&&!x.obligationId&&x.obligationTotal!==undefined;
   if(!x.id||ids.has(x.id)){add(`DUPLICATE_ID`,x.id,`Record ID missing or repeated`,`critical`);continue}ids.add(x.id);
   if(!x.at)add(`UNKNOWN_DATE`,x.id,`Excluded from dated actual balances`,`review`);else if(!validTime(x.time))add(`UNKNOWN_TIME`,x.id,`Fallback from explicit timestamp or midnight`,`review`);
   if(!Object.hasOwn(accounts,x.account)||x.type===`transfer`&&!Object.hasOwn(accounts,x.toAccount)){add(`MISSING_ACCOUNT`,x.id,`Unresolved account`,`critical`);x.invalid=true}
   if(![`income`,`expense`,`previous`,`adjustment`,`transfer`].includes(x.type)||x.minor===null||([`income`,`expense`,`transfer`].includes(x.type)&&x.minor<0)||x.type===`transfer`&&(x.minor===0||x.account===x.toAccount)){add(`INVALID_MOVEMENT`,x.id,`Invalid movement type or amount`,`critical`);x.invalid=true}
   if(x.recurrenceId&&x.recurrenceMonth&&!x.obligationId){const k=`${x.recurrenceId}:${x.recurrenceMonth}`;if(occurrences.has(k))add(`DUPLICATE_RECURRENCE`,x.id,`Also ${occurrences.get(k)}`,`critical`);else occurrences.set(k,x.id)}
   if(x.completed===true&&x.at>asOf)add(`FUTURE_EXECUTED`,x.id,`Not actual at requested cutoff`,`review`);
   rows.push(x)
  }
  rows.sort(cmp);
  const byId=new Map(rows.map(x=>[x.id,x])),payments=new Map();
  for(const x of rows.filter(x=>x.obligationId)){const parent=byId.get(x.obligationId);if(!parent?.isParent||x.type!==`expense`||x.recurring===true||x.id===parent.id||x.minor===null||x.minor<=0){add(`INVALID_PAYMENT_LINK`,x.id,`Parent/payment relation invalid`,`critical`);x.invalid=true;continue}const list=payments.get(parent.id)||[];list.push(x);payments.set(parent.id,list)}
  const executed=x=>x.completed===true&&!x.isParent&&!x.invalid&&Boolean(x.at)&&x.at<=asOf;
  const actualRows=rows.filter(executed);
  const opening=Object.fromEntries(Object.entries(accounts).map(([k,v])=>[k,amount(v.opening??0,k)??0]));
  const groups=new Map(),primaryById=new Map();
  for(const x of rows.filter(salary).filter(x=>!x.salaryInstallmentOf&&!x.invalid&&x.at)){
   const month=x.recurrenceMonth||x.date.slice(0,7),group=groups.get(month)||{month,primary:x,payments:[]};
   primaryById.set(x.id,group);if(executed(x))group.payments.push(x);groups.set(month,group)
  }
  for(const x of actualRows.filter(x=>x.salaryInstallmentOf&&x.type===`income`)){
   const visited=new Set([x.id]);let parent=byId.get(x.salaryInstallmentOf);
   while(parent?.salaryInstallmentOf&&!visited.has(parent.id)){visited.add(parent.id);parent=byId.get(parent.salaryInstallmentOf)}
   const group=parent&&!parent.salaryInstallmentOf&&primaryById.get(parent.id);
   if(!group){add(`ORPHAN_SALARY_INSTALLMENT`,x.id,`No matching salary anchor`,`review`);continue}
   group.payments.push(x);
  }
  const funded=[...groups.values()].filter(g=>g.payments.length).map(g=>({...g,payments:g.payments.sort(cmp)})).sort((a,b)=>cmp(a.payments[0],b.payments[0]));
  const salaryRule=(a)=>rules.get(a?.recurrenceId)||[...rules.values()].find(r=>r.id===ANCHOR||r.template?.type===`income`&&r.template?.name===SALARY);
  const cycles=funded.map((g,i)=>{const a=g.payments[0],next=funded[i+1]?.payments[0]||null;return {id:g.primary.id,legacyStoryId:`cycle-${g.month}`,anchor:a,primary:g.primary,paymentIds:g.payments.map(x=>x.id),next,month:g.month,fundingMonth:g.month,start:a.at,end:next?.at||null,expected:next?.date||recurrenceDate(salaryRule(g.primary),shift(g.month,1),Number(g.primary.date.slice(-2))),closed:!!next}});
  const cycleFor=x=>x?.at||stamp(x||{})?cycles.findLast(c=>cmp(x,c.anchor)>=0&&(!c.next||cmp(x,c.next)<0))||null:null;
  const linked=x=>x.type===`expense`&&!x.obligationId&&(x.salaryLinked??rules.get(x.recurrenceId)?.salaryLinked??true);
  function target(x){if(!linked(x))return null;if(validMonth(x.salaryMonth))return x.salaryMonth;const d=x.originalPlannedDate||x.date,m=x.recurrenceMonth||d?.slice(0,7);if(!validMonth(m)||!validDate(d))return null;const planned=dayAt(m,Number(d.slice(-2))),prior=cycles.filter(c=>c.month<=m).at(-1),fallback=Number(prior?.anchor.date.slice(-2)||cycles[0]?.anchor.date.slice(-2))||null,rule=salaryRule(prior?.anchor),scheduled=rule?.versions?.length||fallback?recurrenceDate(rule,m,fallback||1):null,actual=cycles.find(c=>c.month===m)?.anchor.date,boundary=actual&&scheduled?(actual<scheduled?actual:scheduled):actual||scheduled;return boundary&&planned<boundary?shift(m,-1):m}
  function before(x,c){return c?.next?cmp(x,c.next)<0:x.at<=asOf}
  function obligation(id,c=null){
   const x=byId.get(id);if(!x||x.type!==`expense`||x.obligationId||!x.isParent&&x.completed===true)return null;
   let total=amount(x.obligationTotal??x.amount,id)??0;
   if(c?.next&&x.originalObligationTotal!==undefined&&x.remainderClosedAt&&x.remainderClosedAt.slice(0,10)>=c.next.date)total=amount(x.originalObligationTotal,id)??total;
   const ps=(payments.get(id)||[]).filter(p=>p.completed===true&&!p.invalid),paid=sum(ps.filter(p=>p.at&&before(p,c)),p=>p.minor),recorded=sum(ps,p=>p.minor);
   const future=sum(ps.filter(p=>p.at&&!before(p,c)),p=>p.minor),undated=sum(ps.filter(p=>!p.at),p=>p.minor),remaining=Math.max(0,total-paid);
   return {id,name:x.name,account:x.account,category:x.category||`غير مصنف`,date:x.originalPlannedDate||x.date,target:target(x),linked:linked(x),total,paid,remaining,recorded,available:Math.max(0,total-recorded),future,undated,estimated:x.invoiceConfirmed===false||rules.get(x.recurrenceId)?.valueMode===`variable`&&x.invoiceConfirmed!==true,settled:remaining===0}
  }
  const parents=rows.filter(x=>x.type===`expense`&&!x.obligationId&&(x.isParent||x.completed!==true)&&!x.invalid);
  for(const x of parents){const o=obligation(x.id);if(o.recorded>o.total)add(`OVERPAYMENT`,x.id,`Recorded payments exceed obligation total`,`critical`)}
  function balances(predicate){const b={...opening};for(const x of actualRows.filter(predicate)){if(x.type===`transfer`){b[x.account]-=x.minor;b[x.toAccount]+=x.minor}else b[x.account]+=(x.type===`expense`?-1:1)*x.minor}return b}
  function contains(x,c,planned=false){if(!c)return false;if(planned&&x.completed!==true&&linked(x)){const t=target(x);if(t)return c.closed?t===c.month:t<=c.month}if(!stamp(x)||cmp(x,c.anchor)<0)return false;if(c.next)return cmp(x,c.next)<0;return stamp(x)<=asOf||planned&&x.completed!==true&&x.date<c.expected}
  function snapshot(id=null){
   const c=id===`all`?null:id?cycles.find(x=>x.id===id||x.legacyStoryId===id):cycles.at(-1);if(id&&id!==`all`&&!c)throw Error(`Unknown salary cycle`);
   const start=c?balances(x=>cmp(x,c.anchor)<0):{...opening},actual=balances(x=>before(x,c)),during=actualRows.filter(x=>before(x,c)&&(!c||cmp(x,c.anchor)>=0));
   const income=sum(during.filter(x=>x.type===`income`),x=>x.minor),salaryIncome=sum(during.filter(x=>c?c.paymentIds.includes(x.id):salary(x)||x.type===`income`&&x.salaryInstallmentOf),x=>x.minor),expense=sum(during.filter(x=>x.type===`expense`),x=>x.minor),adjustment=sum(during.filter(x=>[`previous`,`adjustment`].includes(x.type)),x=>x.minor);
   const obligations=parents.map(x=>({x,o:obligation(x.id,c)})).filter(({x,o})=>{if(!c)return true;const p=(payments.get(x.id)||[]).some(p=>executed(p)&&before(p,c)&&cmp(p,c.anchor)>=0);if(o.linked&&o.target)return o.target<=c.month&&(o.target===c.month||o.remaining>0||p);return validDate(x.date)&&(!c.next?x.date<c.expected||x.date<=today:cmp(x,c.next)<0)&&(cmp(x,c.anchor)>=0||o.remaining>0||p)}).map(({o})=>o);
   const outstanding=obligations.filter(o=>!o.settled||o.estimated),remaining=sum(outstanding,o=>o.remaining);
   const projected={...actual};for(const o of outstanding)if(Object.hasOwn(projected,o.account))projected[o.account]-=o.remaining;
   const planned=rows.filter(x=>!x.invalid&&x.completed!==true&&!x.isParent&&!x.obligationId&&x.type!==`expense`&&(!c||contains(x,c,true)));
   const expectedIncome=sum(planned.filter(x=>x.type===`income`),x=>x.minor),uncertainIncome=sum(planned.filter(x=>x.type===`income`&&x.incomeConfidence===`uncertain`),x=>x.minor);
   const totalActual=sum(Object.values(actual)),totalOpening=sum(Object.values(start)),totalProjected=sum(Object.values(projected));
   const blockers=diagnostics.filter(d=>d.severity===`critical`||d.code===`UNKNOWN_DATE`&&byId.get(d.id)?.completed===true);return {version:VERSION,asOf,certification:{approved:blockers.length===0,blockers:clone(blockers)},cycle:c?{id:c.id,legacyStoryId:c.legacyStoryId,month:c.month,start:c.start,end:c.end,expected:c.expected,closed:c.closed,anchorId:c.anchor.id,paymentIds:c.paymentIds}:null,opening:start,actual,projected,totalOpening,totalActual,income,salaryIncome,expense,adjustment,remaining,paidObligations:sum(obligations,o=>o.paid),totalObligations:sum(obligations,o=>o.total),totalProjected,safeToSpend:Math.max(0,totalProjected),expectedIncome,uncertainIncome,forecastWithIncome:totalProjected+expectedIncome,obligations,outstanding,executedIds:during.map(x=>x.id),plannedIds:rows.filter(x=>!x.invalid&&x.completed!==true&&!x.obligationId&&(!c||contains(x,c,true))).map(x=>x.id),reconciliation:totalActual-totalOpening-income+expense-adjustment}
  }
  function recurrencePreview(month){if(!validMonth(month))throw Error(`Invalid recurrence month`);return [...rules.values()].map(r=>{if(!validMonth(r.startMonth)||!r.versions?.length||!r.template){return {ruleId:r.id,action:`review`,reason:`incomplete rule`}}const date=recurrenceDate(r,month),key=`${r.id}:${month}`,enabled=versionAt(r.statusVersions,date,r.enabled!==false,`enabled`);if(occurrences.has(key))return {ruleId:r.id,date,action:`existing`,id:occurrences.get(key)};if(month<r.startMonth||!enabled||r.skippedMonths?.includes(month))return {ruleId:r.id,date,action:`skip`};if(month<today.slice(0,7))return {ruleId:r.id,date,action:`review`,reason:`historical gap`};const variable=r.valueMode===`variable`&&r.template.type===`expense`,confirmed=rows.filter(x=>x.recurrenceId===r.id&&!x.obligationId&&x.at&&x.at<=asOf&&(x.invoiceConfirmed===true||x.completed===true&&x.invoiceConfirmed!==false)).at(-1);const value=variable?(confirmed?.obligationTotal??confirmed?.amount??r.lastConfirmedAmount??r.template.amount):versionAt(r.amountVersions,date,r.template.amount,`amount`);return {ruleId:r.id,date,id:`recurrence:${encodeURIComponent(r.id)}:${month}`,action:`propose`,amount:cents(value),estimated:variable}})}
  function matchPayment(payment){const name=normalName(payment.name),cycle=cycleFor(payment);if(!name||payment.type!==`expense`||payment.completed!==true||payment.obligationId||payment.recurring||payment.recurrenceId||payment.obligationTotal!==undefined||!validDate(payment.date)||stamp(payment)>asOf||cycle?.closed||!Object.hasOwn(accounts,payment.account)||cents(payment.amount)<=0)return {action:`reject`,ids:[]};const matches=parents.filter(x=>{const o=obligation(x.id);return x.id!==payment.id&&x.isParent&&normalName(x.name)===name&&o.available>0&&(o.target?cycle&&o.target<=cycle.month:x.date<=payment.date||cycle&&cycleFor(x)?.id===cycle.id)});if(matches.length!==1)return {action:matches.length?`ambiguous`:`none`,ids:matches.map(x=>x.id)};const x=matches[0],o=obligation(x.id);return {action:o.estimated||cents(payment.amount)>o.available?`reject`:`link`,ids:[x.id]}}
  function validateTransition(proposed){const next=create(proposed,{asOf}),issues=next.diagnostics().filter(x=>x.severity===`critical`);const oldRows=new Map(rows.map(x=>[x.id,x])),newRows=new Map(next.records().map(x=>[x.id,x]));const priorCycles=cycles.filter(c=>c.closed),newClosed=next.cycles().filter(c=>c.closed);const locked=x=>x&&(priorCycles.some(c=>cmp(x,c.anchor)>=0&&cmp(x,c.next)<0)||newClosed.some(c=>next.cycleFor(x)===c.id));for(const id of new Set([...oldRows.keys(),...newRows.keys()])){const a=oldRows.get(id),b=newRows.get(id);if((locked(a)||locked(b))&&stable(a)!==stable(b))issues.push({code:`LOCKED_HISTORY`,id,severity:`critical`});if(a?.obligationId&&!b&&!Object.values(proposed.paymentAudit||{}).some(e=>e.action===`delete`&&e.paymentId===id))issues.push({code:`MISSING_DELETE_AUDIT`,id,severity:`critical`})}if(priorCycles.length)for(const k of new Set([...Object.keys(accounts),...Object.keys(proposed.accounts||{})]))if(cents(accounts[k]?.opening??0)!==cents(proposed.accounts?.[k]?.opening??0))issues.push({code:`LOCKED_OPENING`,id:k,severity:`critical`});for(const [id,event] of Object.entries(state.paymentAudit||{}))if(stable(event)!==stable(proposed.paymentAudit?.[id]))issues.push({code:`AUDIT_CHANGED`,id,severity:`critical`});return {ok:!issues.length,issues}}
  return Object.freeze({version:VERSION,asOf,cycles:()=>clone(cycles.map(c=>({id:c.id,legacyStoryId:c.legacyStoryId,month:c.month,fundingMonth:c.fundingMonth,start:c.start,end:c.end,expected:c.expected,closed:c.closed,anchorId:c.anchor.id,paymentIds:c.paymentIds,nextAnchorId:c.next?.id||null}))),snapshot:id=>clone(snapshot(id)),allTime:()=>clone(snapshot(`all`)),actualBalances:()=>clone(balances(()=>true)),obligation:(id,cycleId)=>clone(obligation(id,cycleId?cycles.find(c=>c.id===cycleId):null)),recurrencePreview:month=>clone(recurrencePreview(month)),matchPayment:p=>clone(matchPayment(p)),contains:(p,id,planned=true)=>contains(p,cycles.find(c=>c.id===id),planned),diagnostics:()=>clone(diagnostics),records:()=>clone(rows),validateTransition,cycleFor:p=>cycleFor(p)?.id||null})
 }
 return Object.freeze({VERSION,ZONE,create,cents,nowStamp});
})();
if(typeof module!==`undefined`&&module.exports)module.exports=api;else root.UnifiedFinancialEngine=api;
})(typeof window!==`undefined`?window:globalThis);
