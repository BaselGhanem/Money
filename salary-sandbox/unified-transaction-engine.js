(function(root){const api=(function transactionEngine(){
 const copy=x=>JSON.parse(JSON.stringify(x));
 const fail=(code,id)=>{const e=new Error(`${code}${id?` · ${id}`:``}`);e.name=`UnifiedTransactionError`;e.code=code;throw e};
 const records=s=>Object.entries(s.months||{}).flatMap(([month,m])=>[`items`,`transfers`].flatMap(kind=>(m[kind]||[]).map(record=>({month,kind,record}))));
 const dateOK=x=>typeof x===`string`&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(`${x}T12:00:00Z`))&&new Date(`${x}T12:00:00Z`).toISOString().slice(0,10)===x;
 const timeOK=x=>typeof x===`string`&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
 function create(E,S,F=null){
  function prepare(base,candidate,{asOf=E.nowStamp(),remote=base}={}){
   if(!base?.months||!candidate?.months||!remote?.months)fail(`INVALID_STATE`);
   if(base._sandboxMarker!==candidate._sandboxMarker||base._sandboxMarker!==remote._sandboxMarker)fail(`STATE_NAMESPACE`);
   const previous=copy(remote),next=S.equal(base,remote)?copy(candidate):S.merge(copy(base),copy(candidate),copy(remote));
   const old=new Map(records(previous).map(v=>[v.record.id,v])),incoming=new Map(records(next).map(v=>[v.record.id,v])),seen=new Set();
   const newAudit=Object.entries(next.paymentAudit||{}).filter(([id])=>!Object.hasOwn(previous.paymentAudit||{},id));
   const matchedReceipts=new Set();
   for(const id of new Set([...old.keys(),...incoming.keys()])){
    const before=old.get(id)?.record||null,after=incoming.get(id)?.record||null;
    if(!(before?.obligationId||after?.obligationId)||S.equal(before,after))continue;
    const action=!before?`create`:!after?`delete`:`edit`;
    const matching=newAudit.filter(([key,r])=>r.id===key&&r.paymentId===id&&r.action===action&&r.obligationId===(after?.obligationId||before?.obligationId)&&S.equal(r.before??null,before)&&S.equal(r.after??null,after)&&typeof r.recordedAt===`string`&&Number.isFinite(Date.parse(r.recordedAt)));
    if(matching.length!==1)fail(`PAYMENT_AUDIT_REQUIRED`,id);
    matchedReceipts.add(matching[0][0]);
    if(after?.obligationId&&after.completed===true){
     const parent=incoming.get(after.obligationId)?.record,rule=(next.recurrences||[]).find(r=>r.id===parent?.recurrenceId);
     if(parent&&(parent.invoiceConfirmed===false||rule?.valueMode===`variable`&&parent.invoiceConfirmed!==true))fail(`INVOICE_NOT_CONFIRMED`,id);
    }
   }
   for(const [id] of newAudit)if(!matchedReceipts.has(id))fail(`UNMATCHED_PAYMENT_AUDIT`,id);
   for(const {month,kind,record:x} of records(next)){
    if(!x.id||seen.has(x.id))fail(`DUPLICATE_ID`,x.id);seen.add(x.id);
    const prior=old.get(x.id);
    if(prior&&prior.month===month&&prior.kind===kind&&S.equal(prior.record,x))continue;
    if(!dateOK(x.date)||!timeOK(x.time)&&(!prior||x.time!==prior.record.time)&&!x.generatedRecurring)fail(`INVALID_DATE_TIME`,x.id);
    if(!Number.isFinite(Number(x.amount))||x.amount===null||x.amount===``)fail(`INVALID_AMOUNT`,x.id);
    if(kind===`items`&&prior?.record.completed===true&&F?.anchor?.(prior.record)&&!S.equal(prior.record,x))fail(`CONFIRMED_SALARY_IMMUTABLE`,x.id);
    if(kind===`transfers`){if(!Object.hasOwn(next.accounts||{},x.from)||!Object.hasOwn(next.accounts||{},x.to)||x.from===x.to||E.cents(x.amount)<=0)fail(`INVALID_TRANSFER`,x.id)}
    else{if(!Object.hasOwn(next.accounts||{},x.account)||![`income`,`expense`,`previous`,`adjustment`].includes(x.type))fail(`INVALID_ACCOUNT_OR_TYPE`,x.id);
     if([`income`,`expense`].includes(x.type)&&E.cents(x.amount)<0)fail(`INVALID_AMOUNT`,x.id);
     if(x.obligationId&&x.completed===true&&E.create(next,{asOf}).records().find(r=>r.id===x.id)?.at>asOf)fail(`FUTURE_PAYMENT`,x.id);
     if(x.completed===true&&(x.salaryInstallmentOf||F?.anchor?.(x))&&E.create(next,{asOf}).records().find(r=>r.id===x.id)?.at>asOf)fail(`FUTURE_SALARY`,x.id);
    }
   }
   for(const [id,p] of old)if(!seen.has(id)&&p.record.completed===true&&F?.anchor?.(p.record))fail(`CONFIRMED_SALARY_IMMUTABLE`,id);
   // Core validation operates on a copy; retain original stored schema and derive only open parent balances.
   const checked=S.validateAndRecompute(copy(next));
   const derived=new Map(records(checked).map(v=>[v.record.id,v.record]));
   for(const {kind,record:x} of records(next))if(kind===`items`&&x.obligationTotal!==undefined){const y=derived.get(x.id);x.amount=y.amount;x.completed=y.completed}
   const oldEngine=E.create(previous,{asOf}),result=oldEngine.validateTransition(next);
   // No new corruption, no removal of payment receipts and no rewriting closed history.
   if(!result.ok)fail(result.issues[0].code,result.issues[0].id);
   if(F?.validateLockedChanges&&!F.validateLockedChanges(previous,next))fail(`LEGACY_HISTORY_LOCK`);
   const snap=E.create(next,{asOf}).snapshot();if(snap.reconciliation!==0)fail(`UNBALANCED_LEDGER`);
   return {state:next,certification:snap.certification,changes:records(next).filter(v=>!S.equal(old.get(v.record.id),v)).length,changed:!S.equal(previous,next)};
  }
  function stage(state,command,{asOf=E.nowStamp(),createdAt=new Date().toISOString()}={}){
   const draft=copy(state),find=id=>records(draft).find(x=>x.record.id===id);
   const add=(kind,x)=>{const month=x.date.slice(0,7);draft.months[month]||={items:[],transfers:[]};draft.months[month][kind].push(copy(x))};
   const remove=v=>{draft.months[v.month][v.kind]=draft.months[v.month][v.kind].filter(x=>x.id!==v.record.id)};
   function receipt(action,payment,before,eventId){if(!eventId||draft.paymentAudit?.[eventId])fail(`INVALID_AUDIT_ID`,eventId);draft.paymentAudit||={};draft.paymentAudit[eventId]={id:eventId,action,paymentId:payment.id,obligationId:payment.obligationId||before?.obligationId,recordedAt:createdAt,method:payment.paymentMethod||`legacy`,before:before?copy(before):null,after:action===`delete`?null:copy(payment)}}
   const kind=command.kind;
   if(kind===`upsert`){const x=command.record,prior=find(x.id);if(![`items`,`transfers`].includes(command.collection))fail(`INVALID_COLLECTION`,x.id);if(!dateOK(x.date))fail(`INVALID_DATE_TIME`,x.id);if(prior&&prior.kind!==command.collection)fail(`MOVEMENT_KIND_CHANGED`,x.id);if(prior&&command.createOnly){if(S.equal(prior.record,x))return draft;fail(`DUPLICATE_ID`,x.id)}if(prior)remove(prior);add(command.collection,x);if(x.obligationId||prior?.record.obligationId)receipt(prior?`edit`:`create`,x,prior?.record,command.auditId)}
   else if(kind===`delete`){const prior=find(command.id);if(!prior)fail(`NOT_FOUND`,command.id);if(records(draft).some(v=>v.record.obligationId===command.id))fail(`PARENT_HAS_PAYMENTS`,command.id);if(prior.record.obligationId)receipt(`delete`,prior.record,prior.record,command.auditId);const rule=(draft.recurrences||[]).find(r=>r.id===prior.record.recurrenceId);if(rule){rule.skippedMonths=[...new Set([...(rule.skippedMonths||[]),prior.record.recurrenceMonth||prior.month])]}remove(prior)}
   else if(kind===`pay`){const x=command.record,prior=find(x.id),parent=find(x.obligationId)?.record;if(prior){if(S.equal(prior.record,x))return draft;fail(`DUPLICATE_ID`,x.id)}if(!dateOK(x.date)||!timeOK(x.time)||x.completed!==true||x.type!==`expense`||x.recurring||!parent||parent.type!==`expense`||parent.obligationId)fail(`INVALID_PAYMENT`,x.id);const engine=E.create(draft,{asOf}),o=engine.obligation(parent.id);if(!o||o.estimated||E.cents(x.amount)<=0||E.cents(x.amount)>o.available)fail(`PAYMENT_LIMIT`,x.id);if(`${x.date}T${x.time}`>asOf)fail(`FUTURE_PAYMENT`,x.id);if(parent.obligationTotal===undefined){parent.obligationTotal=parent.amount;parent.obligationCreatedAt||=x.createdAt||createdAt}add(`items`,x);receipt(`create`,x,null,command.auditId);draft.settings||={};draft.settings.lastAccount=x.account}
   else if(kind===`link`){const prior=find(command.id);if(!prior||prior.kind!==`items`)fail(`NOT_FOUND`,command.id);const payment=prior.record,engine=E.create(draft,{asOf}),match=engine.matchPayment(payment);if(match.action!==`link`||match.ids[0]!==command.parentId)fail(`AMBIGUOUS_OR_INVALID_LINK`,command.id);const o=engine.obligation(command.parentId),before=copy(payment);payment.obligationId=command.parentId;payment.paymentMethod=E.cents(payment.amount)===o.remaining?`remaining`:`partial`;receipt(`edit`,payment,before,command.auditId)}
   else if(kind===`generate`){const engine=E.create(draft,{asOf}),rules=new Map((draft.recurrences||[]).map(r=>[r.id,r]));for(const p of engine.recurrencePreview(command.month)){if(p.action!==`propose`||command.ruleIds&&!command.ruleIds.includes(p.ruleId))continue;const rule=rules.get(p.ruleId);if(find(p.id))fail(`DUPLICATE_ID`,p.id);const amount=p.amount/100;const x={...copy(rule.template),amount,id:p.id,recurring:true,recurrenceId:rule.id,recurrenceMonth:command.month,generatedRecurring:true,date:p.date,completed:false,createdAt,...(p.estimated?{invoiceConfirmed:false,estimatedAmount:amount,obligationTotal:amount}:{})};draft.months[command.month]||={items:[],transfers:[]};draft.months[command.month].items.push(x)}}
   else fail(`UNKNOWN_COMMAND`,kind);
   return draft;
  }
  function execute(state,command,options={}){return prepare(state,stage(state,command,options),options)}
  return Object.freeze({prepare,stage,execute});
 }
 return Object.freeze({VERSION:`0.1.0-sandbox`,create});
})();if(typeof module!==`undefined`&&module.exports)module.exports=api;else root.UnifiedTransactionEngine=api})(typeof window!==`undefined`?window:globalThis);
