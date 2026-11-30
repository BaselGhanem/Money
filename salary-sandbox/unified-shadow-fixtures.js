(function(root){const api=(function shadowFixtures(){
 const salary=(id,date,amount=1000,extra={})=>({id,name:`إيداع الراتب من شركتي إلى بنكي`,type:`income`,account:`Bank`,amount,date,time:`12:00`,completed:true,...extra});
 const e=(id,date,amount,extra={})=>({id,name:id,type:`expense`,account:`Bank`,date,time:`13:00`,amount,completed:true,...extra});
 const state=(rows,transfers=[],rules=[])=>{const s={accounts:{Bank:{opening:100},Wallet:{opening:50},Zero:{opening:0}},settings:{currency:`د.أ`},months:{},recurrences:rules,paymentAudit:{}};for(const [list,kind] of [[rows,`items`],[transfers,`transfers`]])for(const x of list){const m=x.date?.slice(0,7)||`2025-11`;s.months[m]||={items:[],transfers:[]};s.months[m][kind].push(x)}return s};
 const a=salary(`oct`,`2025-10-26`,800),b=salary(`nov`,`2025-11-26`),old=e(`old`,`2025-11-25`,650),spend=e(`spend`,`2025-11-26`,120),parent=e(`bill`,`2025-11-27`,70,{name:`Bill`,completed:false,obligationTotal:100,salaryMonth:`2025-11`}),pay=e(`pay`,`2025-11-27`,30,{account:`Wallet`,obligationId:`bill`}),future=e(`next-bill`,`2025-12-28`,90,{completed:false,obligationTotal:90,salaryMonth:`2025-12`}),transfer={id:`t`,from:`Bank`,to:`Wallet`,amount:50,date:`2025-11-26`,time:`14:00`,completed:true};
 const base=[a,b,old,spend,parent,pay,future],asOf=`2025-11-30T18:00`;
 return [
 {name:`baseline`,state:state(base,[transfer]),asOf,expected:{totalOpening:30000,totalActual:115000,income:100000,expense:15000,remaining:7000,totalProjected:108000}},
 {name:`partial-cross-account`,state:state([...base,e(`pay2`,`2025-11-28`,20,{account:`Wallet`,obligationId:`bill`})],[transfer]),asOf,expected:{totalActual:113000,remaining:5000,totalProjected:108000}},
 {name:`closed-cycle`,state:state([...base,salary(`dec`,`2025-12-26`)],[transfer]),asOf:`2025-12-30T18:00`,cycle:`nov`,expected:{totalOpening:30000,totalActual:115000,remaining:7000,totalProjected:108000}},
 {name:`payday-time`,state:state([a,b,e(`morning`,`2025-11-26`,100,{time:`08:00`}),e(`evening`,`2025-11-26`,200,{time:`13:00`})]),asOf,expected:{totalOpening:85000,totalActual:165000,expense:20000}},
 {name:`signed-adjustment`,state:state([b,{id:`adjust`,type:`adjustment`,account:`Bank`,amount:-25,date:`2025-11-27`,time:`10:00`,completed:true}]),asOf,expected:{totalOpening:15000,totalActual:112500,adjustment:-2500}},
 {name:`future-completed-payment`,state:state([...base,e(`future-pay`,`2099-12-31`,70,{obligationId:`bill`})],[transfer]),asOf,expected:{totalActual:115000,remaining:7000,totalProjected:108000}},
 {name:`early-salary-installment`,state:state([salary(`install`,`2025-11-25`,100,{salaryInstallmentOf:`nov`,recurrenceMonth:`2025-11`}),b]),asOf,expected:{totalOpening:25000,totalActual:125000,income:100000}},
 {name:`undated-completed`,state:state([b,e(`no-date`,null,50)]),asOf,expected:{totalActual:115000}},
 {name:`orphan-account`,state:state([b,e(`bad-account`,`2025-11-27`,50,{account:`Unknown`})]),asOf,expected:{totalActual:115000}},
 {name:`same-minute`,state:state([a,{...b,createdAt:`2025-11-26T12:00:10+03:00`},e(`pre`,`2025-11-26`,10,{time:`12:00`,createdAt:`2025-11-26T12:00:01+03:00`}),e(`post`,`2025-11-26`,20,{time:`12:00`,createdAt:`2025-11-26T12:00:20+03:00`})]),asOf,expected:{totalOpening:94000,totalActual:192000,expense:2000}},
 {name:`future-unlinked`,state:state([b,e(`plan`,`2025-12-01`,45,{completed:false,obligationTotal:45,salaryLinked:false})]),asOf,expected:{totalActual:115000,remaining:4500,totalProjected:110500}},
 {name:`overpayment`,state:state([b,parent,e(`over`,`2025-11-28`,110,{obligationId:`bill`})]),asOf,expected:{remaining:0,totalActual:104000}}
 ];
});if(typeof module!==`undefined`&&module.exports)module.exports=api;else root.UnifiedShadowFixtures=api})(typeof window!==`undefined`?window:globalThis);
