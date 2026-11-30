window.SalaryJourneyCore=(function journeyCore(){
  const cents=x=>Math.round((Number(x)||0)*100), sum=(rows,fn=x=>x.amount)=>rows.reduce((s,x)=>s+fn(x),0);
  const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||``)&&Number.isFinite(+new Date(`${s}T12:00:00`))&&new Date(`${s}T12:00:00`).getDate()===Number(s.slice(-2));
  const local=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,`0`)}-${String(d.getDate()).padStart(2,`0`)}`;
  const time=x=>{if(/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time||``))return x.time;const d=new Date(x.createdAt||``);return Number.isFinite(+d)?`${String(d.getHours()).padStart(2,`0`)}:${String(d.getMinutes()).padStart(2,`0`)}`:`00:00`};
  const stamp=x=>`${x.date}T${time(x)}`;
  const cmp=(a,b)=>stamp(a).localeCompare(stamp(b))||String(a.createdAt||``).localeCompare(String(b.createdAt||``))||String(a.id||``).localeCompare(String(b.id||``));
  function nextDate(st,anchor){
    const next=new Date(`${anchor.date}T12:00:00`);next.setDate(1);next.setMonth(next.getMonth()+1);const m=local(next).slice(0,7);
    const rule=(st.recurrences||[]).find(r=>r.id===anchor.recurrenceId)|| (st.recurrences||[]).find(r=>r.template?.type===`income`&&r.template?.name===anchor.name);
    let day=Number(anchor.date.slice(-2));const versions=[...(rule?.versions||[])].sort((a,b)=>String(a.from||``).localeCompare(String(b.from||``)));
    if(versions.length)day=Number(versions[0].day)||day;
    const cap=d=>`${m}-${String(Math.min(Math.max(d,1),new Date(next.getFullYear(),next.getMonth()+1,0).getDate())).padStart(2,`0`)}`;
    for(const v of versions)if(String(v.from||``)<=cap(Number(v.day)||day))day=Number(v.day)||day;
    return cap(day);
  }
  function raw(st){
    const items=[],transfers=[];
    for(const [month,record] of Object.entries(st.months||{})){
      for(const x of record.items||[])items.push({...x,month});
      for(const x of record.transfers||[])transfers.push({...x,month,type:`transfer`,name:x.notes||`حوالة داخلية`,account:x.from,toAccount:x.to});
    }
    return {items,transfers};
  }
  function options(st,fs,now){
    const unified=window.UnifiedSandboxBridge?.periods(st);if(unified)return unified;
    const {items}=raw(st),groups=new Map();
    const anchors=items.filter(x=>x.completed===true&&!x.salaryInstallmentOf&&fs.anchor(x)&&valid(x.date)&&stamp(x)<=now).sort(cmp);
    for(const x of anchors){const key=x.recurrenceMonth||x.date.slice(0,7);if(!groups.has(key))groups.set(key,x)}
    return [...groups.values()].sort(cmp).map((a,i,arr)=>({id:a.id,anchor:a,next:arr[i+1]||null,month:a.date.slice(0,7),label:`راتب ${Number(a.date.slice(5,7))} / ${a.date.slice(0,4)}`}));
  }
  function build(st,fs,now,id){
    if(window.UnifiedSandboxBridge?.enabled())return window.UnifiedSandboxBridge.journey(st,now,id);
    const periods=options(st,fs,now),period=periods.find(p=>p.id===id)||periods.at(-1);if(!period)return null;
    const {anchor,next,month,label}=period,{items,transfers}=raw(st),closed=!!next,cutoff=closed?stamp(next):now,today=now.slice(0,10),asOf=closed?next.date:today,expected=closed?next.date:nextDate(st,anchor);
    const beforeEnd=x=>valid(x.date)&&(closed?cmp(x,next)<0:stamp(x)<=now);
    const movementRows=[...items.filter(x=>x.obligationTotal===undefined||x.obligationId),...transfers].filter(x=>x.completed===true);
    const ledger=movementRows.filter(x=>beforeEnd(x)).sort(cmp);
    const before=ledger.filter(x=>cmp(x,anchor)<0),during=ledger.filter(x=>cmp(x,anchor)>=0);
    const allAccounts=new Set(Object.keys(st.accounts||{}));
    for(const r of ledger){if(r.account)allAccounts.add(r.account);if(r.toAccount)allAccounts.add(r.toAccount)}
    const balances=Object.fromEntries([...allAccounts].map(a=>[a,cents(st.accounts?.[a]?.opening)]));
    function apply(x,target){const amt=cents(x.amount);if(x.type===`transfer`){if(x.account)target[x.account]=(target[x.account]||0)-amt;if(x.toAccount)target[x.toAccount]=(target[x.toAccount]||0)+amt}else if(x.account){target[x.account]=(target[x.account]||0)+(x.type===`expense`?-amt:amt)}}
    before.forEach(x=>apply(x,balances));const opening={...balances},afterSalary={...opening};apply(anchor,afterSalary);during.forEach(x=>apply(x,balances));
    const asRow=x=>({...x,amount:cents(x.amount),time:time(x),timeKnown:!!x.time});
    const salaryRows=during.filter(x=>x.type===`income`&&(x.id===anchor.id||x.salaryInstallmentOf===anchor.id||fs.anchor(x))).map(asRow);
    const salaryIds=new Set(salaryRows.map(x=>x.id));
    const extra=during.filter(x=>x.type===`income`&&!salaryIds.has(x.id)).map(asRow);
    const paid=during.filter(x=>x.type===`expense`).map(asRow),adjust=during.filter(x=>![`income`,`expense`,`transfer`].includes(x.type)).map(asRow),internal=during.filter(x=>x.type===`transfer`).map(asRow);
    const payments=new Map();for(const x of items.filter(x=>x.obligationId&&x.completed===true&&beforeEnd(x))){const list=payments.get(x.obligationId)||[];list.push(x);payments.set(x.obligationId,list)}
    const obligations=[];
    for(const x of items){
      if(x.type!==`expense`||x.obligationId||(!x.recurring&&x.obligationTotal===undefined&&x.completed===true))continue;
      const target=fs.salaryOccurrenceMonth(st,x),linked=fs.salaryLinked(st,x);
      if(linked&&(!target||target>month))continue;
      if(!linked&&(!valid(x.date)|| (closed?x.date>=next.date:x.date>=expected&&x.date>today)))continue;
      let total=cents(x.obligationTotal??x.amount);
      if(closed&&x.originalObligationTotal!==undefined&&x.remainderClosedAt&&x.remainderClosedAt.slice(0,10)>=next.date)total=cents(x.originalObligationTotal);
      let p=payments.get(x.id)||[],paidValue=sum(p,y=>cents(y.amount));
      if(x.obligationTotal===undefined&&x.completed===true&&beforeEnd(x)){paidValue=total;p=[x]}
      const remaining=Math.max(0,total-paidValue);
      const belongs=target===month||(!linked&&valid(x.date)&&x.date>=anchor.date)||p.some(y=>cmp(y,anchor)>=0);
      if(!belongs&&remaining<=0)continue;
      if(total<=0&&x.invoiceConfirmed!==false)continue;
      obligations.push({id:x.id,name:x.name,account:x.account,category:x.category||`غير مصنف`,date:x.originalPlannedDate||x.date||``,target:target||``,total,paid:paidValue,remaining,estimated:x.invoiceConfirmed===false,linked,settled:remaining===0&&x.invoiceConfirmed!==false});
    }
    obligations.sort((a,b)=>b.remaining-a.remaining||String(a.date).localeCompare(String(b.date)));
    const outstanding=obligations.filter(x=>!x.settled),totalRemaining=sum(outstanding,x=>x.remaining),obTotal=sum(obligations,x=>x.total),obPaid=sum(obligations,x=>Math.min(x.total,x.paid));
    const openingTotal=Object.values(opening).reduce((a,b)=>a+b,0),actual=Object.values(balances).reduce((a,b)=>a+b,0);
    const salaryTotal=sum(salaryRows),anchorValue=cents(anchor.amount),supplement=salaryTotal-anchorValue,extraTotal=sum(extra),expenseTotal=sum(paid),adjustTotal=sum(adjust),projected=actual-totalRemaining;
    const formula=openingTotal+salaryTotal+extraTotal+adjustTotal-expenseTotal;
    const days=closed?null:Math.max(0,Math.round((Date.parse(`${expected}T00:00:00Z`)-Date.parse(`${today}T00:00:00Z`))/86400000));
    const categoryMap=new Map();for(const p of paid){const cat=p.category||`غير مصنف`;categoryMap.set(cat,(categoryMap.get(cat)||0)+p.amount)}
    const categories=[...categoryMap].map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount);
    // A zero closing balance does not mean an account had no impact during this salary period.
    const touchedAccounts=new Set();
    for(const x of during){if(!cents(x.amount))continue;if(x.account)touchedAccounts.add(x.account);if(x.type===`transfer`&&x.toAccount)touchedAccounts.add(x.toAccount)}
    for(const x of outstanding)if(x.account)allAccounts.add(x.account);
    const accountRows=[...allAccounts].map(a=>({name:a,opening:opening[a]||0,afterSalary:afterSalary[a]||0,actual:balances[a]||0,obligation:sum(outstanding.filter(x=>x.account===a),x=>x.remaining),estimatedObligation:outstanding.some(x=>x.account===a&&x.estimated),archived:st.accounts?.[a]?.active===false})).filter(x=>x.opening!==0||x.afterSalary!==0||x.actual!==0||x.obligation!==0||x.estimatedObligation||touchedAccounts.has(x.name)).sort((a,b)=>b.actual-a.actual);
    const unknownDates=movementRows.filter(x=>!valid(x.date)).length,unknownTimes=ledger.filter(x=>!x.time).length;
    const missingAccounts=ledger.filter(x=>!x.account||!st.accounts?.[x.account]||x.type===`transfer`&&(!x.toAccount||!st.accounts?.[x.toAccount])).length;
    const unknownObligations=items.filter(x=>x.type===`expense`&&!x.obligationId&&x.completed!==true&&fs.salaryLinked(st,x)&&!fs.salaryOccurrenceMonth(st,x)).length;
    const unknownInvoices=outstanding.filter(x=>x.estimated).length;
    const steps=[{label:`قبل الراتب`,total:openingTotal},{label:`الراتب`,delta:anchorValue},...(supplement?[{label:`دفعات راتب`,delta:supplement}]:[]),...(extraTotal?[{label:`دخل إضافي`,delta:extraTotal}]:[]),...(adjustTotal?[{label:`تسويات`,delta:adjustTotal}]:[]),{label:`مصاريف مدفوعة`,delta:-expenseTotal},{label:`الرصيد الفعلي`,total:actual},{label:`التزامات متبقية`,delta:-totalRemaining},{label:`بعد الالتزامات`,total:projected}];
    const prev=periods[periods.findIndex(x=>x.id===period.id)-1];
    return {period,periods,prev,label,month,closed,asOf,cutoff,expected,days,openingTotal,anchorValue,salaryTotal,supplement,extraTotal,expenseTotal,adjustTotal,actual,formula,difference:actual-formula,projected,safe:Math.max(0,projected),daily:days>0?Math.floor(Math.max(0,projected)/days):null,obTotal,obPaid,totalRemaining,obligations,outstanding,paid,extra,adjust,internal,salaryRows,accountRows,categories,steps,unknownDates,unknownTimes,missingAccounts,unknownObligations,unknownInvoices,currency:st.settings?.currency||`د.أ`};
  }
  return {build,options,cents,stamp,cmp,nextDate};
})();