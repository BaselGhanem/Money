(function financialModule(){
  'use strict';
  const ANCHOR=`17056177-1328-483d-91a0-0fb743ff1f89`;
  const cents=value=>Math.round((Number(value)||0)*100);
  const amount=value=>cents(value)/100;
  const nextMonth=month=>{const [y,m]=month.split(`-`).map(Number);const date=new Date(y,m,1);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,`0`)}`};
  const esc=value=>String(value??``).replace(/[&<>"']/g,c=>({'&':`&amp;`,'<':`&lt;`,'>':`&gt;`,'"':`&quot;`,"'":`&#39;`}[c]));
  const entries=st=>Object.entries(st.months||{}).flatMap(([month,data])=>(data.items||[]).map(item=>({month,item})));
  const anchor=item=>item?.type===`income`&&(item.recurrenceId===ANCHOR||item.name===`إيداع الراتب من شركتي إلى بنكي`);
  const ruleFor=(st,item)=>(st.recurrences||[]).find(rule=>rule.id===item?.recurrenceId);
  const localStamp=(d=new Date())=>{const pad=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes())};
  const movementTime=item=>{if(/^([01]\d|2[0-3]):[0-5]\d$/.test(item?.time||""))return item.time;const d=new Date(item?.createdAt||"");return Number.isFinite(+d)?localStamp(d).slice(11):"00:00"};
  const movementStamp=item=>item?.date?item.date+"T"+movementTime(item):"";
  const isFutureMovement=(item,now=localStamp())=>Boolean(item?.date&&movementStamp(item)>now);
  const compareMovements=(a,b)=>movementStamp(a).localeCompare(movementStamp(b))||String(a.createdAt||"").localeCompare(String(b.createdAt||""))||String(a.id||"").localeCompare(String(b.id||""));
  // A recorded salary fulfills that account's forecast for the same payroll month.
  // Never mutate either record, compare their amounts, or match an unrelated income.
  const payrollDate=date=>typeof date===`string`&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
  const salaryOccurrenceKey=(month,account)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month||``)&&typeof account===`string`&&account.trim()?JSON.stringify([month,account]):null;
  function actualSalaryKeys(st,now=localStamp()){
    const keys=new Set();
    for(const {item} of entries(st)){
      if(!anchor(item)||item.completed!==true||item.salaryInstallmentOf||!payrollDate(item.date)||movementStamp(item)>now||!Number.isFinite(Number(item.amount))||Number(item.amount)<=0)continue;
      const key=salaryOccurrenceKey(item.recurrenceMonth||item.date.slice(0,7),item.account);
      if(key)keys.add(key);
    }
    return keys;
  }
  function salaryForecastSatisfied(item,keys){
    return item?.completed!==true&&item?.generatedRecurring===true&&item?.recurring===true&&Boolean(item.recurrenceId)&&!item.salaryInstallmentOf&&anchor(item)&&keys.has(salaryOccurrenceKey(item.recurrenceMonth,item.account));
  }
  const asStamp=(value,time="23:59")=>typeof value==="object"?movementStamp(value):String(value||"").includes("T")?String(value):value?value+"T"+time:"";
  function allBalances(st,cutoff,omitId=``,before=false){
    const bound=asStamp(cutoff),accept=x=>x.completed===true&&x.date&&(before?compareMovements(x,cutoff)<0:movementStamp(x)<=bound);
    const balances=Object.fromEntries(Object.entries(st.accounts||{}).map(([name,data])=>[name,cents(data.opening)]));
    for(const data of Object.values(st.months||{})){
      for(const x of data.items||[]){
        if(!accept(x)||x.id===omitId||x.obligationTotal!==undefined&&!x.obligationId||!Object.hasOwn(balances,x.account))continue;
        balances[x.account]+=x.type===`expense`?-cents(x.amount):cents(x.amount);
      }
      for(const x of data.transfers||[]){
        if(!accept(x))continue;
        if(Object.hasOwn(balances,x.from))balances[x.from]-=cents(x.amount);
        if(Object.hasOwn(balances,x.to))balances[x.to]+=cents(x.amount);
      }
    }
    return Object.fromEntries(Object.entries(balances).map(([name,value])=>[name,value/100]));
  }
  function cycles(st,now=localStamp()){
    const events=st.salaryCycleEvents||[];
    const salaries=entries(st).filter(({item})=>(anchor(item)||Boolean(item.salaryInstallmentOf))&&item.completed===true&&item.date&&movementStamp(item)<=now)
      .sort((a,b)=>compareMovements(a.item,b.item));
    const groups=new Map();
    for(const {item} of salaries){
      const month=item.recurrenceMonth||item.date.slice(0,7),label=item.date.slice(0,7);
      const record=events.find(x=>x.anchorId===item.id);
      const group=groups.get(month)||{id:`cycle-${month}`,label,anchorMonth:month,startDate:item.date,startStamp:movementStamp(item),startAt:record?.startedAt||item.confirmedAt||`${item.date}T00:00:00`,payments:[],snapshot:record?.opening||null,quality:record?.quality||`reconstructed`,reconciliation:record?.reconciliation||{},record};
      group.payments.push(item);
      if(item.date<group.startDate){group.startDate=item.date;group.startStamp=movementStamp(item);group.startAt=record?.startedAt||item.confirmedAt||`${item.date}T00:00:00`;group.snapshot=record?.opening||null;group.quality=record?.quality||`reconstructed`;}
      groups.set(month,group);
    }
    const sorted=[...groups.values()].sort((a,b)=>compareMovements(a.payments[0],b.payments[0]));
    sorted.forEach((cycle,index)=>{
      cycle.endDate=sorted[index+1]?.startDate||null;
      cycle.endStamp=sorted[index+1]?.startStamp||null;
      cycle.nextAnchor=sorted[index+1]?.payments[0]||null;
      cycle.closed=Boolean(cycle.endDate);
      cycle.endSnapshot=sorted[index+1]?.snapshot||null;
      cycle.snapshot||=allBalances(st,cycle.payments[0],cycle.payments[0].id,true);
      cycle.quality=cycle.record?.quality||`reconstructed`;
    });
    return sorted;
  }
  const active=st=>cycles(st).at(-1)||null;
  function cycleAt(st,value,time){
    const stamp=asStamp(value,time);if(!stamp)return null;
    const object=typeof value===`object`;
    return cycles(st).findLast(cycle=>(object?compareMovements(value,cycle.payments[0])>=0:cycle.startStamp<=stamp)&&(!cycle.nextAnchor||(object?compareMovements(value,cycle.nextAnchor)<0:stamp<cycle.endStamp)))||null;
  }
  function isLocked(st,value,time){return Boolean(cycleAt(st,value,time)?.closed)} 
  function confirmSalary(st,item){
    if(!anchor(item)||item.completed!==true||item.salaryInstallmentOf)return false;
    st.salaryCycleEvents||=[];
    if(st.salaryCycleEvents.some(x=>x.anchorId===item.id))return false;
    const month=item.recurrenceMonth||item.date.slice(0,7);
    const old=cycles(st).find(cycle=>cycle.anchorMonth===month&&cycle.payments.some(payment=>payment.id!==item.id));
    const now=new Date().toISOString();
    item.confirmedAt||=now;
    const opening=old?.snapshot||allBalances(st,item,item.id,true);
    st.salaryCycleEvents.push({id:item.id,anchorId:item.id,anchorMonth:month,startedAt:item.confirmedAt,opening,quality:old?old.quality:(item.date===new Intl.DateTimeFormat(`en-CA`,{year:`numeric`,month:`2-digit`,day:`2-digit`,timeZone:`Asia/Amman`}).format(new Date())?`recorded`:`reconstructed`),reconciliation:{opening:{},closing:{}},createdAt:now});
    return true;
  }
  const salaryLinked=(st,item)=>item?.type===`expense`&&!item.obligationId&&(item.salaryLinked??ruleFor(st,item)?.salaryLinked??true);
  const previousMonth=month=>{const [y,m]=month.split(`-`).map(Number);const d=new Date(y,m-2,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,`0`)}`};
  const monthDay=(month,day)=>{const [y,m]=month.split(`-`).map(Number);return `${month}-${String(Math.min(Math.max(Number(day)||1,1),new Date(y,m,0).getDate())).padStart(2,`0`)}`};
  function salaryTargetMonth(st,item,knownCycles=null){
    if(!salaryLinked(st,item))return null;
    if(/^\d{4}-\d{2}$/.test(item.salaryMonth||``))return item.salaryMonth;
    const planned=item.originalPlannedDate||item.date,month=item.recurrenceMonth||planned?.slice(0,7);
    if(!/^\d{4}-\d{2}$/.test(month||``)||!/^\d{4}-\d{2}-\d{2}$/.test(planned||``))return null;
    const date=monthDay(month,Number(planned.slice(-2))),cs=knownCycles||cycles(st);
    const salaryRule=(st.recurrences||[]).find(r=>r.id===ANCHOR||r.template?.name===`إيداع الراتب من شركتي إلى بنكي`&&r.template?.type===`income`);
    const versions=[...(salaryRule?.versions||[])].filter(v=>Number(v.day)>=1&&Number(v.day)<=31).sort((a,b)=>String(a.from||``).localeCompare(String(b.from||``)));
    const prior=cs.filter(c=>c.startDate.slice(0,7)<=month).at(-1);
    let day=versions[0]?.day||Number(prior?.startDate.slice(-2))||Number(cs[0]?.startDate.slice(-2))||null;
    for(const v of versions)if(String(v.from||``)<=monthDay(month,v.day))day=v.day;
    const actual=cs.find(c=>c.startDate.slice(0,7)===month)?.startDate;
    const plannedPayday=day?monthDay(month,day):null;
    const boundary=actual&&plannedPayday?(actual<plannedPayday?actual:plannedPayday):actual||plannedPayday;
    return boundary&&date<boundary?previousMonth(month):month;
  }
  function salaryOccurrenceMonth(st,item,knownCycles=null){
    const cs=knownCycles||cycles(st),target=salaryTargetMonth(st,item,cs);
    if(!target||item.salaryMonth)return target;
    const payments=entries(st).map(x=>x.item).filter(p=>p.obligationId===item.id&&p.completed===true&&!isFutureMovement(p)&&/^\d{4}-\d{2}-\d{2}$/.test(p.date||``));
    const settled=item.obligationTotal!==undefined?cents(item.obligationTotal)<=payments.reduce((sum,p)=>sum+cents(p.amount),0):item.completed===true;
    if(!settled)return target;
    const stamp=x=>`${x.date}T${/^\d{2}:\d{2}$/.test(x.time||``)?x.time:`00:00`}`;
    const last=payments.sort((a,b)=>stamp(a).localeCompare(stamp(b))).at(-1);
    if(!last)return target;
    const funded=cs.filter(c=>c.startDate<last.date||c.startDate===last.date&&(!last.time||!c.payments[0]?.time||stamp(c.payments[0])<=stamp(last))).at(-1);
    const paidMonth=funded?.startDate.slice(0,7);
    return paidMonth&&paidMonth<target?paidMonth:target;
  }
  function status(st,item,today){
    if(item.obligationId&&item.completed===true&&isFutureMovement(item))return `upcoming`;
    // Preserve the legacy completed flag unless a recorded future payment makes it premature.
    if(item.completed===true&&!entries(st).some(({item:p})=>p.obligationId===item.id&&p.completed===true&&isFutureMovement(p)))return `done`;
    if(item.type===`expense`&&!item.obligationId&&item.obligationTotal!==undefined){
      const total=cents(item.obligationTotal);
      const paid=entries(st).filter(({item:payment})=>payment.obligationId===item.id&&payment.completed===true&&!isFutureMovement(payment)).reduce((sum,{item:payment})=>sum+cents(payment.amount),0);
      if(total-paid<=0)return `done`;
    }else if(item.completed===true)return `done`;
    const rule=ruleFor(st,item),target=salaryTargetMonth(st,item);
    if(target){const salary=cycles(st).find(cycle=>cycle.startDate.slice(0,7)>=target&&cycle.startDate<=today);if(!salary)return `waitingSalary`;if(rule?.valueMode===`variable`&&item.invoiceConfirmed!==true)return `needsAmount`;const dueDate=item.date>salary.startDate?item.date:salary.startDate;return dueDate<today?`overdue`:`due`}
    if(item.date>today)return `upcoming`;
    if(rule?.valueMode===`variable`&&item.invoiceConfirmed!==true)return `needsAmount`;
    return item.date<today?`overdue`:`due`;
  }
  const statusNames={done:`منفذ`,waitingSalary:`بانتظار الراتب`,upcoming:`قادم`,needsAmount:`تحتاج تحديد القيمة`,overdue:`متاخر`,due:`مطلوب الان`};
  function canPay(st,item){
    const rule=ruleFor(st,item);
    return !(rule?.valueMode===`variable`&&item.invoiceConfirmed!==true);
  }
  function lastConfirmed(st,ruleId){
    const candidates=entries(st).filter(({item})=>item.recurrenceId===ruleId&&(item.invoiceConfirmed===true||(item.completed===true&&item.invoiceConfirmed!==false))&&Number.isFinite(Number(item.obligationTotal??item.amount)))
      .sort((a,b)=>b.item.date.localeCompare(a.item.date));
    if(candidates.length)return amount(candidates[0].item.obligationTotal??candidates[0].item.amount);
    const rule=(st.recurrences||[]).find(x=>x.id===ruleId);
    return amount(rule?.lastConfirmedAmount??rule?.template?.amount??0);
  }
  function configure(st,id,linked,variable){
    const rule=(st.recurrences||[]).find(x=>x.id===id);
    if(!rule||anchor({type:`income`,recurrenceId:id}))throw Error(`لا يمكن تعديل قاعدة الراتب`);
    rule.salaryLinked=linked===undefined?rule.template?.type===`expense`:Boolean(linked);
    const previous=rule.valueMode||`fixed`;
    rule.valueMode=variable?`variable`:`fixed`;
    if(variable&&previous!==`variable`)rule.lastConfirmedAmount=lastConfirmed(st,id);
    for(const {item} of entries(st)){
      if(item.recurrenceId!==id||item.completed===true||item.obligationId||isLocked(st,item))continue;
      const hasPayment=entries(st).some(x=>x.item.obligationId===item.id&&x.item.completed===true);
      if(hasPayment)continue;
      if(variable){
        if(item.invoiceConfirmed===undefined){item.invoiceConfirmed=false;item.estimatedAmount=lastConfirmed(st,id);}
        if(item.invoiceConfirmed===false){item.obligationTotal=item.estimatedAmount;item.amount=item.estimatedAmount;}
      }else{delete item.invoiceConfirmed;delete item.estimatedAmount;}
    }
  }
  function confirmInvoice(st,id,value){
    const record=entries(st).find(({item})=>item.id===id);
    if(!record||record.item.type!==`expense`)throw Error(`الالتزام غير موجود`);
    const item=record.item,rule=ruleFor(st,item);
    if(rule?.valueMode!==`variable`)throw Error(`الالتزام ليس فاتورة متغيرة`);
    const total=amount(value);
    if(!Number.isFinite(Number(value))||String(value).trim()===``||total<=0)throw Error(`ادخل مبلغا صحيحا`);
    const paid=entries(st).filter(x=>x.item.obligationId===id&&x.item.completed===true).reduce((sum,x)=>sum+cents(x.item.amount),0)/100;
    if(total+0.005<paid)throw Error(`قيمة الفاتورة لا يمكن ان تقل عن المبلغ المدفوع`);
    item.obligationTotal=total;
    item.amount=amount(total-paid);
    item.invoiceConfirmed=true;
    delete item.estimatedAmount;
    item.completed=item.amount<0.005;
    item.invoiceConfirmedAt=new Date().toISOString();
    rule.lastConfirmedAmount=total;
    for(const {item:future} of entries(st)){
      if(future.id===id||future.recurrenceId!==rule.id||future.completed===true||future.invoiceConfirmed!==false||future.date<=item.date||isLocked(st,future))continue;
      if(entries(st).some(x=>x.item.obligationId===future.id&&x.item.completed===true))continue;
      future.estimatedAmount=total;future.obligationTotal=total;future.amount=total;
    }
  }
  function carry(st,today){
    const current=active(st);if(!current)return false;
    st.salaryCarryEvents||=[];
    let changed=false;
    for(const {month,item} of entries(st)){
      if(item.type!==`expense`||item.obligationId||item.completed===true||!item.date||item.date>=today)continue;
      const attached=cycleAt(st,item),target=current.id;
      if(attached?.id===target||st.salaryCarryEvents.some(event=>event.itemId===item.id&&event.toCycleId===target))continue;
      const intended=salaryTargetMonth(st,item);
      if(intended){if(intended>=current.startDate.slice(0,7))continue;if(status(st,item,today)===`waitingSalary`)continue;}
      else if(item.date>=current.startDate)continue;
      const paid=entries(st).filter(x=>x.item.obligationId===item.id&&x.item.completed===true).reduce((total,x)=>total+cents(x.item.amount),0);
      const remaining=Math.max(0,cents(item.obligationTotal??item.amount)-paid)/100;
      if(remaining<=0)continue;
      st.salaryCarryEvents.push({id:`${item.id}:${target}`,itemId:item.id,fromCycleId:attached?.id||`pre-cycle`,toCycleId:target,originalDate:item.originalPlannedDate||item.date,remainingAtCarry:remaining,recordedAt:new Date().toISOString()});
      changed=true;
    }
    return changed;
  }
  function movementCycle(st,item){
    if(item.completed!==true)return null;
    return cycleAt(st,item);
  }
  function story(st,chosen){
    const cs=cycles(st);const selected=cs.find(x=>x.id===chosen)||cs.at(-1);
    if(!selected)return null;
    const next=selected.endDate;
    const start=selected.startDate;
    const included=entries(st).filter(({item})=>item.completed===true&&item.date&&!(item.obligationTotal!==undefined&&!item.obligationId)&&compareMovements(item,selected.payments[0])>=0&&(selected.nextAnchor?compareMovements(item,selected.nextAnchor)<0:movementStamp(item)<=localStamp()));
    const incomers=included.filter(x=>x.item.type===`income`);
    const spenders=included.filter(x=>x.item.type===`expense`);
    const adjustments=included.filter(x=>![`income`,`expense`].includes(x.item.type));
    const sum=xs=>xs.reduce((v,x)=>v+cents(x.item.amount),0)/100;
    const income=sum(incomers),expense=sum(spenders),adj=sum(adjustments);
    const first=allBalances(st,selected.payments[0],selected.payments[0].id,true),last=selected.nextAnchor?allBalances(st,selected.nextAnchor,selected.nextAnchor.id,true):allBalances(st,localStamp());
    const total=object=>Object.values(object).reduce((v,x)=>v+cents(x),0)/100;
    const byCategory={};
    for(const {item} of spenders){const cat=item.category||`غير مصنف`;byCategory[cat]=(byCategory[cat]||0)+cents(item.amount);}
    const carried=(st.salaryCarryEvents||[]).filter(x=>x.toCycleId===selected.id);
    return {cycle:selected,cycles:cs,income,expense,adjustments:adj,opening:total(first),closing:total(last),first,last,incomers,spenders,carried,categories:Object.entries(byCategory).map(([name,value])=>({name,value:value/100})).sort((a,b)=>b.value-a.value)};
  }
  function render(st,chosen){
    const el=document.getElementById(`financialStoryContent`);if(!el)return;
    if(chosen)window.FinancialStory.selectedCycle=chosen;
    const data=story(st,chosen||window.FinancialStory.selectedCycle);
    if(!data){el.innerHTML=`<div class="fs-empty"><h3>قصتك المالية تبدأ من الراتب</h3><p>عند تأكيد حركة إيداع الراتب من شركتي إلى بنكي ستظهر دورة الراتب هنا، ويمكن مراجعة الحركات السابقة من التقارير العادية</p></div>`;return;}
    const {cycle}=data,fmt=value=>`${Number(value||0).toLocaleString(`en-US`,{minimumFractionDigits:2,maximumFractionDigits:2})} د.أ`,diff=data.opening+data.income-data.expense+data.adjustments-data.closing;
    const badge=cycle.closed?`مغلقة`:`مفتوحة`;
    const confidence=cycle.quality===`recorded`?`محسوب من سجل الحركات · اللقطة الأصلية محفوظة`:`معاد بناؤها من سجل الحركات`;
    const segments=[{key:`open`,tag:`01 / THE BEGINNING`,name:`قبل نزول الراتب`,value:data.opening,desc:confidence},
      {key:`income`,tag:`02 / THE ARRIVALS`,name:`كل ما دخل`,value:data.income,desc:`الراتب والدخل الاضافي المقبوض`},
      {key:`expense`,tag:`03 / THE SPENDING`,name:`كل ما خرج`,value:data.expense,desc:`مصاريف منفذة فقط`},
      {key:`end`,tag:`04 / THE OUTCOME`,name:cycle.closed?`رصيد نهاية الدورة`:`رصيدك حتى الآن`,value:data.closing,desc:cycle.closed?`عند بداية الدورة التالية`:`الرصيد المحسوب حاليا`}];
    const visibleAccounts=Object.keys(st.accounts||{}).filter(name=>cents(data.first[name])!==0||cents(data.last[name])!==0);
    const accountRows=visibleAccounts.map(name=>`<tr><td>${esc(name)}</td><td>${fmt(data.first[name])}</td><td>${fmt(data.last[name])}</td><td>${fmt((data.last[name]||0)-(data.first[name]||0))}</td></tr>`).join(``)||`<tr><td colspan="4" class="fs-muted">لا توجد حسابات بأرصدة غير صفرية ضمن هذه الدورة</td></tr>`;
    const categoryRows=data.categories.map(cat=>`<details class="fs-category"><summary><span>${esc(cat.name)}</span><strong>${fmt(cat.value)}</strong></summary>${data.spenders.filter(x=>(x.item.category||`غير مصنف`)===cat.name).map(x=>`<div class="fs-line"><span>${esc(x.item.name)}<small>${esc(x.item.date)} · ${esc(x.item.account)}</small></span><b>${fmt(x.item.amount)}</b></div>`).join(``)}</details>`).join(``);
    const incomeRows=data.incomers.map(x=>`<div class="fs-line"><span>${esc(x.item.name)}<small>${esc(x.item.date)} · ${esc(x.item.account)}</small></span><b>${fmt(x.item.amount)}</b></div>`).join(``);
    el.innerHTML=`<header class="fs-header"><div><span class="fs-eyebrow">FINANCIAL STORY · ${esc(cycle.id)}</span><h2>قصة دورة ${esc(cycle.label)}</h2><p>${esc(cycle.startDate)} ${cycle.closed?`— ${esc(cycle.endDate)}`:`— حتى وصول الراتب التالي`}</p></div><div class="fs-heading-actions"><span class="fs-state">${badge}</span>${!cycle.closed?`<button class="btn ghost" type="button" data-fs-add-installment="${esc(cycle.id)}">تسجيل دفعة راتب مكملة</button>`:``}</div></header>
      <div class="fs-controls"><label>اختيار الدورة <select id="fsCycleSelect">${data.cycles.slice().reverse().map(c=>`<option value="${esc(c.id)}" ${c.id===cycle.id?`selected`:``}>${esc(c.label)} · ${c.closed?`مغلقة`:`مفتوحة`}</option>`).join(``)}</select></label><span class="fs-confidence">${confidence}</span></div>
      <div class="fs-opening"><span>THE MONEY JOURNEY</span><h3>من رصيد البداية الى اخر دينار</h3><p>كل رقم قابل للتتبع من الحركة والحساب والتاريخ</p></div>
      <div class="fs-chapters">${segments.map((x,i)=>`<article class="fs-chapter" style="--fs-order:${i}"><small>${x.tag}</small><h3>${x.name}</h3><strong class="moneyValue">${fmt(x.value)}</strong><p>${x.desc}</p></article>`).join(``)}</div>
      <section class="fs-panel"><div class="fs-panel-head"><h3>الارصدة حسب الحساب</h3><span>BEFORE / AFTER</span></div><div class="fs-table-scroll"><table><thead><tr><th>الحساب</th><th>قبل الراتب</th><th>${cycle.closed?`نهاية الدورة`:`حتى الآن`}</th><th>التغير</th></tr></thead><tbody>${accountRows}</tbody></table></div></section>
      <div class="fs-panel-grid"><section class="fs-panel"><div class="fs-panel-head"><h3>مصادر الدخل</h3><span>INCOME</span></div>${incomeRows||`<p class="fs-muted">لا يوجد دخل منفذ ضمن هذه الدورة</p>`}</section>
      <section class="fs-panel"><div class="fs-panel-head"><h3>اين صرفت مصاريك؟</h3><span>SPENDING</span></div>${categoryRows||`<p class="fs-muted">لا توجد مصاريف منفذة ضمن هذه الدورة</p>`}</section></div>
      <section class="fs-panel"><div class="fs-panel-head"><h3>الالتزامات المرحلة</h3><span>${data.carried.length} حركة</span></div>${data.carried.map(c=>{const x=entries(st).find(y=>y.item.id===c.itemId)?.item;return `<div class="fs-line"><span>${esc(x?.name||`التزام سابق`)}<small>مرحلة من ${esc(c.originalDate)}</small></span><b>${fmt(c.remainingAtCarry)}</b></div>`}).join(``)||`<p class="fs-muted">لا توجد التزامات مرحلة مسجلة</p>`}</section>
      <div class="fs-footer-note">فرق مراجعة حركة الرصيد: ${fmt(diff)} · ${Math.abs(diff)<0.01?`المعادلة متوازنة`:`راجع التسويات او التوقيتات التاريخية`}</div>`;
    el.dataset.cycleId=cycle.id;
  }
  function renderPolicy(st,id){
    const rule=(st.recurrences||[]).find(x=>x.id===id),panel=document.getElementById(`fsPolicyPanel`);
    if(!panel)return;
    if(!rule){const record=entries(st).find(x=>x.item.id===id),item=record?.item;if(!item||item.type!==`expense`)return;const status=statusNames[FinancialStory.status(st,item,new Intl.DateTimeFormat(`en-CA`,{timeZone:`Asia/Amman`,year:`numeric`,month:`2-digit`,day:`2-digit`}).format(new Date()))]||`معلق`;panel.innerHTML=`<form id="fsPolicyForm"><h3>استحقاق ${esc(item.name)}</h3><input name="itemId" type="hidden" value="${esc(item.id)}"><label class="fs-check"><input type="checkbox" name="linked" ${(item.salaryLinked??true)?`checked`:``}> مرتبط بدورة الراتب</label><p class="fs-policy-note">الربط يحدد متى يصبح الالتزام مستحقا، ولا يسجله كمدفوع. حالة الحركة الحالية: <strong>${esc(status)}</strong>.</p><div class="fs-policy-actions"><button class="btn primary" type="submit">حفظ الارتباط</button><button class="btn ghost" type="button" data-fs-close-policy>اغلاق</button></div></form>`;panel.hidden=false;return;}
    const entry=entries(st).filter(x=>x.item.recurrenceId===id&&x.item.type===`expense`).sort((a,b)=>b.item.date.localeCompare(a.item.date))[0]?.item;
    panel.innerHTML=`<form id="fsPolicyForm"><h3>اعدادات ${esc(rule.template.name)}</h3><input type="hidden" name="ruleId" value="${esc(id)}"><label class="fs-check"><input type="checkbox" name="linked" ${(rule.salaryLinked??(rule.template?.type===`expense`))?`checked`:``}> مرتبط بنزول الراتب</label><label>نوع المبلغ <select name="mode"><option value="fixed" ${rule.valueMode!==`variable`?`selected`:``}>ثابت شهريا</option><option value="variable" ${rule.valueMode===`variable`?`selected`:``}>متغير · آخر مبلغ مؤكد كتقدير</option></select></label><p class="fs-policy-note">الربط يؤخر الاستحقاق حتى نزول الراتب، لكنه لا يسجل الحركة كمدفوعة.</p>${entry?`<p>آخر حركة: ${esc(entry.date)} · ${esc(entry.invoiceConfirmed===false?`تقديرية`:`معتمدة او ثابتة`)}</p>`:``}<div class="fs-policy-actions"><button class="btn primary" type="submit">حفظ القاعدة</button><button class="btn ghost" type="button" data-fs-close-policy>اغلاق</button></div></form>`;
    panel.hidden=false;
    panel.scrollIntoView({block:`nearest`,behavior:`smooth`});
  }
  document.addEventListener(`click`,event=>{
    const btn=event.target.closest(`[data-fs-rule],[data-fs-confirm],[data-fs-close-policy],[data-fs-reconcile],[data-fs-add-installment]`);
    if(!btn)return;
    if(btn.hasAttribute(`data-fs-close-policy`)){document.getElementById(`fsPolicyPanel`).hidden=true;return;}
    if(btn.hasAttribute(`data-fs-rule`)){const st=window.SalaryPlannerBridge?.snapshot();if(st)renderPolicy(st,btn.dataset.fsRule);return;}
    if(btn.hasAttribute(`data-fs-confirm`)){
      const id=btn.dataset.fsConfirm,st=window.SalaryPlannerBridge?.snapshot();
      const item=entries(st||{months:{}}).find(x=>x.item.id===id)?.item;
      const raw=prompt(`ادخل مبلغ الفاتورة الفعلي: ${item?.name||``}`,String(item?.obligationTotal??item?.amount??``));
      if(raw!==null)window.dispatchEvent(new CustomEvent(`salary:finance-action`,{detail:{type:`confirmInvoice`,id,amount:raw}}));
      return;
    }
    if(btn.hasAttribute(`data-fs-reconcile`)){const el=document.getElementById(`financialStoryContent`),side=btn.dataset.fsReconcile,actual={};el.querySelectorAll(`[data-fs-${side}]`).forEach(input=>{if(input.value.trim()!==``)actual[input.getAttribute(`data-fs-${side}`)]=input.value});window.dispatchEvent(new CustomEvent(`salary:finance-action`,{detail:{type:`reconcile`,cycleId:el.dataset.cycleId,side,actual}}));return;}
    if(btn.hasAttribute(`data-fs-add-installment`)){const raw=prompt(`مبلغ دفعة الراتب المكملة بالدينار`);if(raw!==null)window.dispatchEvent(new CustomEvent(`salary:finance-action`,{detail:{type:`installment`,cycleId:btn.dataset.fsAddInstallment,amount:raw}}));return;}
  });
  document.addEventListener(`submit`,event=>{if(event.target.id!==`fsPolicyForm`)return;event.preventDefault();const form=new FormData(event.target),itemId=form.get(`itemId`);window.dispatchEvent(new CustomEvent(`salary:finance-action`,{detail:itemId?{type:`itemPolicy`,itemId,linked:form.has(`linked`)}:{type:`policy`,ruleId:form.get(`ruleId`),linked:form.has(`linked`),variable:form.get(`mode`)===`variable`}}))});
  document.addEventListener(`change`,event=>{if(event.target.id===`fsCycleSelect`){const state=window.SalaryPlannerBridge?.snapshot();if(state)render(state,event.target.value)}});
function validation(stored,proposed){
 if(!stored?.months)return true;
 const protectedDate=x=>x?.date&&(window.FinancialStory.isLocked(stored,x)||window.FinancialStory.isLocked(proposed,x));
 if(cycles(stored).some(c=>c.closed)){
  for(const account of new Set([...Object.keys(stored.accounts||{}),...Object.keys(proposed.accounts||{})]))if(cents(stored.accounts?.[account]?.opening)!==cents(proposed.accounts?.[account]?.opening))return false;
 }
 const previous=new Map();
 for(const data of Object.values(stored.months)){
  for(const kind of [`items`,`transfers`])for(const item of data[kind]||[])previous.set(`${kind}:${item.id}`,item);
 }
 const following=new Map();
 for(const data of Object.values(proposed.months||{})){
  for(const kind of [`items`,`transfers`])for(const item of data[kind]||[])following.set(`${kind}:${item.id}`,item);
 }
 for(const [id,item] of previous){
  const next=following.get(id);
  if((protectedDate(item)||protectedDate(next))&&!(window.SalarySyncCore?.equal?window.SalarySyncCore.equal(item,next):JSON.stringify(item)===JSON.stringify(next)))return false;
 }
 for(const [id,item] of following){
  if(!previous.has(id)&&protectedDate(item))return false;
 }
 return true;
}
  window.FinancialStory={ANCHOR,entries,anchor,actualSalaryKeys,salaryOccurrenceKey,salaryForecastSatisfied,isFutureMovement,validateLockedChanges:validation,cycles,active,cycleAt,isLocked,confirmSalary,salaryLinked,salaryTargetMonth,salaryOccurrenceMonth,status,statusNames,canPay,lastConfirmed,configure,confirmInvoice,carry,story,render,renderPolicy,amount};
})();
