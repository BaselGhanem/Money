/* Exact read-only function excerpts from 6979c4547997f06fd9d70ad0008ce3f61036cabc; no UI startup or persistence. */
(function(root){function view(st,asOf,id,window){const n=v=>Number.isFinite(+v)?+v:0,localToday=()=>asOf.slice(0,10),localTimeNow=()=>asOf.slice(11),byMovement=(a,b)=>(movementStamp(b)||``).localeCompare(movementStamp(a)||``)||(b.createdAt||``).localeCompare(a.createdAt||``);let salaryCycleCache=null;
function validTime(value){return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value||``))}
function movementTime(x){if(validTime(x?.time))return x.time;const d=x?.createdAt?new Date(x.createdAt):null;return d&&Number.isFinite(+d)?`${String(d.getHours()).padStart(2,`0`)}:${String(d.getMinutes()).padStart(2,`0`)}`:`00:00`}
function movementStamp(x){return validDate(x?.date)?`${x.date}T${movementTime(x)}`:``}
function validDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const parsed=new Date(`${value}T12:00:00`);return Number.isFinite(+parsed)&&parsed.getFullYear()===Number(value.slice(0,4))&&parsed.getMonth()+1===Number(value.slice(5,7))&&parsed.getDate()===Number(value.slice(8,10))}
function roundMoney(value){return Math.round((n(value)+Number.EPSILON)*100)/100}
function obligationEntries(){return Object.entries(st.months).flatMap(([month,data])=>data.items.map(item=>({month,item})))}
function obligationPayments(i){return obligationEntries().filter(x=>x.item.obligationId===i).sort((a,b)=>byMovement(a.item,b.item))}
function isInactivePayment(x){return Boolean(x.obligationId)&&x.completed!==true}
function obligationPaid(i){return roundMoney(obligationPayments(i).filter(x=>x.item.completed===true).reduce((sum,x)=>sum+n(x.item.amount),0))}
function obligationSummary(x){const total=x.obligationTotal??n(x.amount),recorded=obligationPaid(x.id),paid=roundMoney(obligationPayments(x.id).filter(v=>v.item.completed===true&&!window.FinancialStory.isFutureMovement(v.item)).reduce((sum,v)=>sum+n(v.item.amount),0)),remaining=roundMoney(Math.max(0,total-paid));return {total,paid,remaining,available:roundMoney(Math.max(0,total-recorded)),futurePaid:roundMoney(Math.max(0,recorded-paid))}}
function all(){const r=[];Object.entries(st.months).forEach(([month,m])=>{m.items.filter(x=>!isInactivePayment(x)&&!(x.obligationId&&window.FinancialStory.isFutureMovement(x))&&!(x.type===`expense`&&!x.obligationId&&x.obligationTotal!==undefined&&obligationSummary(x).remaining<.005)).forEach(x=>{const unpaid=x.type===`expense`&&!x.obligationId&&x.obligationTotal!==undefined?obligationSummary(x).remaining:null;r.push({...x,...(unpaid!==null?{amount:unpaid,completed:unpaid<.005}:{}),month,toAccount:``})});m.transfers.forEach(x=>r.push({id:x.id,name:x.notes||`حوالة داخلية`,amount:n(x.amount),type:`transfer`,account:x.from,toAccount:x.to,category:`حوالة`,date:x.date||``,time:x.time,completed:x.completed===true,month,createdAt:x.createdAt}))});return r}
function compareLedgerMovements(a,b){return movementStamp(a).localeCompare(movementStamp(b))||String(a.createdAt||``).localeCompare(String(b.createdAt||``))||String(a.id||``).localeCompare(String(b.id||``))}
function salaryCycleRanges(){if(salaryCycleCache)return salaryCycleCache;const candidates=all().filter(x=>x.completed===true&&!x.salaryInstallmentOf&&window.FinancialStory.anchor(x)&&validDate(x.date)&&movementStamp(x)<=`${localToday()}T${localTimeNow()}`).sort((a,b)=>movementStamp(a).localeCompare(movementStamp(b))||(a.createdAt||``).localeCompare(b.createdAt||``)||String(a.id).localeCompare(String(b.id)));const groups=new Map();for(const salary of candidates){const month=salary.recurrenceMonth||salary.date.slice(0,7);if(!groups.has(month))groups.set(month,salary)}const salaries=[...groups.values()];salaryCycleCache=salaries.map((salary,index)=>{const next=salaries[index+1]||null,startStamp=movementStamp(salary),endStamp=next?movementStamp(next):`${localToday()}T${localTimeNow()}`,expectedDate=next?.date||window.SalaryJourneyCore.nextDate(st,salary);return{key:salary.id,anchor:salary,nextAnchor:next,start:salary.date,startTime:movementTime(salary),startStamp,nextStamp:next?movementStamp(next):``,endStamp,expectedDate,label:`راتب ${Number(salary.date.slice(5,7))} / ${salary.date.slice(0,4)}`}});return salaryCycleCache}
function accountLedger(account){let balance=n(st.accounts[account]?.opening);return all().filter(x=>x.account===account||x.toAccount===account).sort((x,y)=>(movementStamp(x)||``).localeCompare(movementStamp(y)||``)||(x.createdAt||``).localeCompare(y.createdAt||``)||String(x.id).localeCompare(String(y.id))).map(x=>{const delta=x.type===`transfer`?(x.toAccount===account?n(x.amount):-n(x.amount)):x.type===`expense`?-n(x.amount):n(x.amount);if(x.completed===true)balance=roundMoney(balance+delta);return {...x,kind:x.type===`transfer`?`transfer`:`item`,ledgerAccount:account,ledgerDelta:delta,balanceAfter:balance}})}
function balanceAtDate(account,date,time=`23:59`){let balance=n(st.accounts[account]?.opening);const cutoff=`${date}T${time}`;accountLedger(account).filter(x=>x.completed===true&&(x.date?movementStamp(x)<=cutoff:x.month<=date.slice(0,7))).forEach(x=>balance=roundMoney(balance+x.ledgerDelta));return balance}
function cycleOpeningBalance(account){const cycle=selectedSalaryRange();if(!cycle)return openingBalance(account,st.activeMonth);let value=n(st.accounts[account]?.opening);accountLedger(account).filter(x=>x.completed===true&&movementStamp(x)&&(cycle.anchor?compareLedgerMovements(x,cycle.anchor)<0:movementStamp(x)<cycle.startStamp)).forEach(x=>value=roundMoney(value+x.ledgerDelta));return value}
function cycleBalance(account,includePlanned=false){const cycle=selectedSalaryRange();if(!cycle)return includePlanned?bal(account,mon(),false):actualBalanceNow(account);const now=`${localToday()}T${localTimeNow()}`,active=cycle.startStamp<=now&&(!cycle.nextStamp||now<cycle.nextStamp);if(active&&!includePlanned)return actualBalanceNow(account);let value=cycleOpeningBalance(account);accountLedger(account).filter(x=>x.completed===true?salaryCycleContains(x,cycle.key,cycle):includePlanned&&salaryCycleContains(x,cycle.key,cycle)).forEach(x=>value=roundMoney(value+x.ledgerDelta));return value}
function actualBalanceNow(account,date=localToday(),time=localTimeNow()){return balanceAtDate(account,date,time)}
function salaryCycleContains(movement,key,range=null){
 if(!key||key===`all`)return true;
 const cycle=range||salaryCycleRanges().find(x=>x.key===key);if(!cycle)return false;
 if(typeof movement===`object`&&movement.completed!==true&&window.FinancialStory.salaryLinked(st,movement)){
  const target=window.FinancialStory.salaryTargetMonth(st,movement),month=cycle.start.slice(0,7);
  if(target)return cycle.nextStamp?target===month:target<=month;
 }
 const stamp=typeof movement===`string`?movementStamp({date:movement}):movementStamp(movement);
 if(!stamp)return false;
 if(typeof movement===`object`&&cycle.anchor){if(compareLedgerMovements(movement,cycle.anchor)<0)return false;if(cycle.nextAnchor)return compareLedgerMovements(movement,cycle.nextAnchor)<0;if(stamp<=cycle.endStamp)return true;return movement.completed!==true&&Boolean(cycle.expectedDate)&&movement.date<cycle.expectedDate;}
 return stamp>=cycle.startStamp&&(!cycle.nextStamp||stamp<cycle.nextStamp)&&stamp<=cycle.endStamp
}

function obligationInSalaryCycle(item,key,range,knownCycles){
 if(!key||key===`all`)return true;
 if(!range)return false;
 const fs=window.FinancialStory,month=range.start.slice(0,7),settled=obligationSummary(item).remaining<.005;
 if(fs.salaryLinked(st,item)){
  const target=settled?fs.salaryOccurrenceMonth(st,item,knownCycles):fs.salaryTargetMonth(st,item,knownCycles);
  if(target)return settled||range.nextStamp?target===month:target<=month;
 }
 if(settled){
  const payments=obligationPayments(item.id).map(v=>v.item).filter(p=>p.completed===true&&validDate(p.date)).sort(byMovement);
  if(payments.length)return salaryCycleContains(payments[0],key,range);
 }
 return salaryCycleContains({...item,completed:settled},key,range);
}

function selectedSalaryRange(){return salaryCycleRanges().find(x=>x.key===id)||salaryCycleRanges().at(-1)||null}
const c=selectedSalaryRange(),known=window.FinancialStory.cycles(st),accounts=Object.keys(st.accounts||{});if(!c)return null;return {opening:Object.fromEntries(accounts.map(a=>[a,roundMoney(cycleOpeningBalance(a))])),actual:Object.fromEntries(accounts.map(a=>[a,roundMoney(cycleBalance(a,false))])),projected:Object.fromEntries(accounts.map(a=>[a,roundMoney(cycleBalance(a,true))])),obligations:obligationEntries().filter(({item:x})=>x.type===`expense`&&!x.obligationId&&(x.completed!==true||x.obligationTotal!==undefined)&&obligationInSalaryCycle(x,c.key,c,known)).map(({item})=>({id:item.id,...obligationSummary(item)}))};}
if(typeof module!==`undefined`&&module.exports)module.exports=view;else root.UnifiedLegacyAppView=view;})(typeof window!==`undefined`?window:globalThis);
