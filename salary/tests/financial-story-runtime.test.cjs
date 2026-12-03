const test=require(`node:test`);
const assert=require(`node:assert/strict`);
const fs=require(`node:fs`);
const vm=require(`node:vm`);
const path=require(`node:path`);
const parent=path.resolve(__dirname,`..`);
const source=name=>fs.readFileSync(path.join(parent,name),`utf8`);
const app=source(`app-part1.txt`)+source(`app-part2.txt`);
function load(){
 const window={};
 const document={addEventListener(){},getElementById(){return null}};
 vm.runInNewContext(source(`financial-story.js`),{window,document,console});
 vm.runInNewContext(source(`sync-core.js`),{window,console});
 return {financial:window.FinancialStory,sync:window.SalarySyncCore};
}
function fixture(){
 const {financial}=load();
 const anchor=financial.ANCHOR;
 const state={
  accounts:{Bank:{opening:100}},
  months:{
   "2026-10":{items:[
    {id:`salary-oct`,name:`Payroll`,type:`income`,recurrenceId:anchor,recurrenceMonth:`2026-10`,account:`Bank`,date:`2026-10-28`,amount:1000,completed:true},
    {id:`bill`,name:`Electricity`,type:`expense`,account:`Bank`,date:`2026-10-30`,amount:100,obligationTotal:100,completed:false}],transfers:[]},
   "2026-11":{items:[
    {id:`salary-nov`,name:`Payroll`,type:`income`,recurrenceId:anchor,recurrenceMonth:`2026-11`,account:`Bank`,date:`2026-11-26`,amount:500,completed:true},
    {id:`bill-payment`,name:`Electricity payment`,type:`expense`,account:`Bank`,date:`2026-11-29`,amount:30,obligationId:`bill`,completed:true}],transfers:[]}
  },
  recurrences:[{id:anchor,template:{type:`income`,amount:1000}}]
 };
 return {state,financial};
}
test(`salary boot defines ensure() rather than patchedEnsure()`,()=>{
 // Behavior of ensure is exercised below; do not assert its parameter spelling.
 assert.doesNotMatch(app,/function patchedEnsure\(m\)/);
 assert.doesNotThrow(()=>new Function(app));
});
test(`only the designated salary recurrence starts a cycle`,()=>{
 const {state,financial}=fixture();
 assert.equal(financial.cycles(state).length,2);
 state.months[`2026-11`].items.push({id:`other-income`,type:`income`,date:`2026-11-30`,account:`Bank`,amount:900,completed:true});
 assert.equal(financial.cycles(state).length,2);
});
test(`closed salary-cycle liability remains unchanged through sync merge`,()=>{
 const {state,financial}=fixture();
 const original=state.months[`2026-10`].items[1];
 assert.equal(financial.isLocked(state,original.date),true);
 const {sync}=load();
 const merged=sync.merge(state,state,state);
 const preserved=merged.months[`2026-10`].items.find(item=>item.id===`bill`);
 assert.equal(preserved.amount,100);
 assert.equal(preserved.completed,false);
 assert.equal(preserved.obligationTotal,100);
});
test(`history updates are rejected while current-cycle payments remain allowed`,()=>{
 const {state,financial}=fixture();
 const modified=JSON.parse(JSON.stringify(state));
 modified.months[`2026-10`].items[1].amount=1;
 assert.equal(financial.validateLockedChanges(state,modified),false);
 assert.equal(financial.isLocked(state,`2026-11-29`),false);
});

test(`settled obligations are excluded from the movement ledger while payment records stay`,()=>{
 const {state,financial}=fixture();
 const bill=state.months[`2026-10`].items.find(item=>item.id===`bill`);
 bill.obligationTotal=100;
 bill.amount=0;
 bill.completed=false; // Historical closed-cycle flag is immutable
 const payment=state.months[`2026-11`].items.find(item=>item.id===`bill-payment`);
 payment.amount=100;
 assert.equal(financial.status(state,bill,`2026-11-30`),`done`);
 assert.match(app,/obligationSummary\(x\)\.remaining<\.005/);
 assert.match(app,/مسدد بالكامل/);
 assert.match(app,/obligationCard:true/);
 assert.match(app,/data-complete-\$\{x.kind\}/);
});


test(`November salary activates commitments across the calendar boundary`,()=>{
 const {state,financial}=fixture();
 const item={id:`r-11`,type:`expense`,recurrenceMonth:`2026-12`,date:`2026-12-01`,obligationTotal:240,amount:240,completed:false};
 state.months[`2026-11`].items.push(item);
 assert.equal(financial.status(state,item,`2026-11-25`),`waitingSalary`);
 assert.equal(financial.status(state,item,`2026-11-26`),`due`);
 assert.equal(financial.status(state,item,`2026-11-27`),`due`);
 assert.equal(financial.status(state,item,`2026-12-02`),`overdue`);
 assert.equal(financial.status(state,{...item,recurrenceMonth:undefined},`2026-11-26`),`due`);
 assert.equal(financial.status(state,{...item,completed:true},`2026-11-26`),`done`);
 assert.equal(financial.status(state,{...item,salaryLinked:false},`2026-11-25`),`upcoming`);
 assert.equal(financial.status(state,{...item,recurrenceMonth:`2026-12`,date:`2026-12-29`},`2026-11-27`),`waitingSalary`);
 assert.equal(financial.cycles(state).at(-1).label,`2026-11`);
 const pendingSource=app.slice(app.indexOf(`function pendingEntries(`),app.indexOf(`function renderPending(){`));
 const pending=new Function(`all`,`window`,`st`,`salaryCycleRanges`,`salaryCycleContains`,pendingSource+';return {pendingEntries,dueNowStatus}')( ()=>[item,{...item,id:'done',completed:true},{...item,id:'different-cycle'}], {FinancialStory:financial},state,()=>[{key:'current'}], x=>x.id!=='different-cycle');
 const today=pending.pendingEntries('current','2026-11-26').filter(x=>pending.dueNowStatus(x.state));
 assert.deepEqual(today.map(x=>x.item.id),['r-11']);
 assert.equal(pending.pendingEntries('all','2026-11-26').length,2);
});


test(`salary-linked rules materialize their next due occurrence without duplicating settled history`,()=>{
 const {state,financial}=fixture();
 state.recurrences.push({id:`rana`,enabled:true,startMonth:`2026-11`,versions:[{from:`0000-01-01`,day:1}],template:{type:`expense`,name:`Rana`,amount:240,account:`Bank`}});
 const ensureSource=source(`app-part1.txt`).split(`function ensure(m,accept=null){`)[1].split(`function registerRecurrence`)[0];
 let seq=0;
 const run=new Function(`st`,`window`,`localToday`,`normalizeRecurrences`,`recurrenceDate`,`recurrenceActiveAt`,`recurrenceAmount`,`id`,`function ensure(m,accept=null){${ensureSource}\nensureSalaryCommitments();ensureSalaryCommitments();`);
 run(state,{FinancialStory:financial},()=>`2026-11-27`,()=>{},(r,m)=>`${m}-${String(r.versions[0].day).padStart(2,`0`)}`,()=>true,r=>r.template.amount,()=>`new-${++seq}`);
 const next=state.months[`2026-12`].items.filter(x=>x.recurrenceId===`rana`);
 assert.equal(next.length,1);assert.equal(next[0].completed,false);assert.equal(financial.status(state,next[0],`2026-11-27`),`due`);
});


test(`a settled November 28 occurrence funded by October salary does not block November salary commitment`,()=>{
 const {state,financial}=fixture();
 const rule={id:`cards`,enabled:true,startMonth:`2026-11`,versions:[{from:`0000-01-01`,day:28}],template:{type:`expense`,name:`Cards`,amount:25,account:`Bank`}};
 state.recurrences.push(rule);
 const old={...rule.template,id:`cards-old`,date:`2026-11-28`,recurrenceMonth:`2026-11`,recurrenceId:rule.id,recurring:true,obligationTotal:25,amount:0,completed:true};
 state.months[`2026-11`].items.push(old,{id:`cards-payment`,type:`expense`,account:`Bank`,obligationId:old.id,amount:25,date:`2026-11-20`,completed:true});
 const ensureSource=source(`app-part1.txt`).split(`function ensure(m,accept=null){`)[1].split(`function registerRecurrence`)[0];let seq=0;
 const run=new Function(`st`,`window`,`localToday`,`normalizeRecurrences`,`recurrenceDate`,`recurrenceActiveAt`,`recurrenceAmount`,`id`,`function ensure(m,accept=null){${ensureSource}\nensureSalaryCommitments();ensureSalaryCommitments();`);
 run(state,{FinancialStory:financial},()=>`2026-11-27`,()=>{},(r,m)=>`${m}-${String(r.versions[0].day).padStart(2,`0`)}`,()=>true,r=>r.template.amount,()=>`new-${++seq}`);
 const next=state.months[`2026-12`].items.filter(x=>x.recurrenceId===rule.id);
 assert.equal(financial.salaryOccurrenceMonth(state,old),`2026-10`);assert.equal(old.completed,true);
 assert.equal(next.length,1);assert.equal(next[0].salaryMonth,`2026-11`);assert.equal(next[0].amount,25);assert.equal(financial.status(state,next[0],`2026-11-27`),`due`);
});

test('recorded salary replaces the matching monthly forecast without altering either record',()=>{
 const {financial}=load(), now='2026-12-03T12:00';
 const name='إيداع الراتب من شركتي إلى بنكي';
 const actual={id:'actual',name,type:'income',date:'2026-11-24',time:'09:10',account:'Bank',amount:1425.75,completed:true,recurring:false};
 const forecast={id:'forecast',name,type:'income',date:'2026-11-29',account:'Bank',amount:1250,completed:false,recurring:true,generatedRecurring:true,recurrenceMonth:'2026-11',recurrenceId:financial.ANCHOR};
 const next={...forecast,id:'next',date:'2026-12-28',recurrenceMonth:'2026-12'};
 const unrelated={...forecast,id:'other',name:'Other income',recurrenceId:'other-income'};
 const otherAccount={...forecast,id:'different-account',account:'Wallet'};
 const manualPlan={...forecast,id:'manual-plan',generatedRecurring:false};
 const make=items=>({accounts:{Bank:{opening:0}},months:{'2026-11':{items,transfers:[]},'2026-12':{items:[next],transfers:[]}}});
 const state=make([actual,forecast,unrelated,otherAccount,manualPlan]);
 const original=JSON.stringify(state);
 const get=financial.actualSalaryKeys(state,now);
 assert.equal(financial.salaryForecastSatisfied(forecast,get),true);
 for(const item of [next,unrelated,otherAccount,manualPlan,actual])assert.equal(financial.salaryForecastSatisfied(item,get),false);
 for(const item of [{...actual,amount:900},{...actual,amount:1250},{...actual,date:'2026-11-30'}])assert.equal(financial.salaryForecastSatisfied(forecast,financial.actualSalaryKeys(make([item]),now)),true);
 for(const item of [{...actual,completed:false},{...actual,amount:0},{...actual,name:'Other income'},{...actual,date:'2026-11-31'},{...actual,date:'2026-12-04',recurrenceMonth:'2026-11'},{...actual,salaryInstallmentOf:'cycle-2026-10'}])assert.equal(financial.salaryForecastSatisfied(forecast,financial.actualSalaryKeys(make([item]),now)),false);
 const allCode=app.slice(app.indexOf('function all(){'),app.indexOf('const defaultCategories'));
 const monthCode=app.slice(app.indexOf('function monthDelta'),app.indexOf('function openingBalance'));
 const read=new Function('st','window','isInactivePayment','roundMoney','n',allCode+monthCode+';return {all,monthDelta}')(
  state,{FinancialStory:{...financial,actualSalaryKeys:s=>financial.actualSalaryKeys(s,now)}},()=>false,x=>Math.round(x*100)/100,Number);
 assert.deepEqual(read.all().map(x=>x.id),['actual','other','different-account','manual-plan','next']);
 assert.equal(read.monthDelta('Bank',state.months['2026-11'],true),1425.75);
 assert.equal(read.monthDelta('Bank',state.months['2026-11'],false),1425.75+1250*2);
 assert.equal(JSON.stringify(state),original);
});

test('recurrence generation keeps the next salary forecast but does not recreate one already fulfilled',()=>{
 const {financial}=load();
 const name='إيداع الراتب من شركتي إلى بنكي';
 const month='2026-11';
 const rule={id:financial.ANCHOR,startMonth:month,versions:[{from:'0000-01-01',day:28}],template:{name,type:'income',account:'Bank',amount:1250}};
 const st={recurrences:[rule],months:{[month]:{items:[{id:'salary',name,type:'income',amount:1425.75,completed:true,account:'Bank',date:'2026-11-24'}],transfers:[]}}};
 const code=app.slice(app.indexOf('function ensure(m,accept=null)'),app.indexOf('function ensureSalaryCommitments()'));
 const ensure=new Function('st','window','normalizeRecurrences','localToday','recurrenceDate','recurrenceActiveAt','recurrenceAmount',code+';return ensure')(
   st,{FinancialStory:{...financial,actualSalaryKeys:s=>financial.actualSalaryKeys(s,'2026-11-27T12:00')}},()=>{},()=> '2026-11-27',(_rule,month)=>month+'-28',()=>true,r=>r.template.amount);
 ensure(month);
 ensure('2026-12');
 assert.deepEqual(st.months[month].items.map(x=>x.id),['salary']);
 assert.equal(st.months['2026-12'].items[0].completed,false);
 assert.equal(st.months['2026-12'].items[0].amount,1250);
});
