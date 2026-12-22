/* Ratibi's shared contextual action dock. Preferences use the existing cloud settings
   flow; usage counts are session-only, and no financial action is executed implicitly. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const root=$('quickFab'),main=$('fabToggle'),more=$('fabExpand'),menu=$('fabMenu'),list=$('fabActionList'),move=$('fabMove'),custom=$('fabCustomize'),payments=$('fabPaymentChoices');
 if(!root||!main||!more||!menu||!list||!move)return;
 const app=$('app'),nodes=Array.from(list.children),key=el=>el.dataset.fabAction||el.dataset.go;
 const ids=nodes.map(key),labels=Object.fromEntries(nodes.map(el=>[key(el),el.lastElementChild.textContent]));
 const context={
  dashboard:['نظرة عامة','expense','income','transfer','pending'],
  transactions:['الحركات','expense','income','transfer'],accounts:['الحسابات','transfer','account','expense'],
  obligations:['الالتزامات','payment','obligation','pending'],pending:['المتابعة','payment','pending','obligation'],
  categories:['التصنيفات','category','expense','income'],dates:['ادارة التواريخ','expense','dates','pending'],
  planner:['تخطيط الراتب','obligation','expense','income'],salaryJourney:['رحلة الراتب','expense','pending','payment'],
  financialStory:['دورة الراتب','expense','pending','payment'],reports:['التقارير','expense','reports','dates'],
  settings:['الاعدادات','expense','account','category']
 };
 let bridge={},run=()=>{},gesture=null,timer=null,highlight=null,suppressUntil=0,route='dashboard',drag=null,draft=null,scrollTimer=null,lastScroll=0,prefs={},saving=false;
 const counts=new Map();
 const defaults={order:ids,hidden:[],contextual:true,frequent:true,position:null};
 function normalize(x={}){
  const unique=a=>[...new Set(Array.isArray(a)?a.filter(v=>ids.includes(v)):[])];
  const pos=x.position;
  return {order:[...new Set([...unique(x.order),...ids])],hidden:unique(x.hidden).filter(v=>v!=='expense'),contextual:x.contextual!==false,frequent:x.frequent!==false,position:pos&&['left','right'].includes(pos.side)&&Number.isFinite(pos.ratio)?{side:pos.side,ratio:Math.max(0,Math.min(1,pos.ratio))}:null};
 }
 prefs=normalize(defaults);
 const opened=()=>root.classList.contains('expanded');
 const usable=()=>!app.classList.contains('hidden')&&!document.body.classList.contains('menuOpen')&&!document.querySelector('.modal:not(.hidden)');
 const actions=()=>Array.from(menu.querySelectorAll('button, a[href], input')).filter(el=>!el.disabled&&!!el.getClientRects().length);
 const vibrate=n=>{try{navigator.vibrate?.(n)}catch{}};
 const visibleOrder=()=>{
  const favored=prefs.contextual?(context[route]||context.dashboard).slice(1):[];
  const available=prefs.order.filter(id=>!prefs.hidden.includes(id));
  const first=favored.filter(id=>available.includes(id));
  const rest=available.filter(id=>!first.includes(id));
  if(prefs.frequent)rest.sort((a,b)=>(counts.get(b)||0)-(counts.get(a)||0));
  return [...first,...rest];
 };
 function primary(){return visibleOrder()[0]||'expense'}
 function refreshLabel(){
  const name=labels[primary()]||'حركة جديدة';
  main.setAttribute('aria-label',opened()?'اغلاق الاجراءات السريعة':name);
  main.title=name+' · اضغط مطولا للاختصارات';
  $('fabContext').textContent=(context[route]||context.dashboard)[0];
 }
 function rearrange(){
  const order=visibleOrder();
  for(const id of [...order,...ids.filter(id=>!order.includes(id))]){
   const node=nodes.find(el=>key(el)===id);
   node.hidden=!order.includes(id);list.append(node);
   node.classList.toggle('fab-primary',id===order[0]);
  }
  refreshLabel();
 }
 function position(pos=prefs.position){
  if(!pos){root.style.removeProperty('--fab-side');root.style.removeProperty('--fab-offset');root.classList.remove('fab-left','fab-positioned','fab-down');return}
  const mobile=innerWidth<=760,top=18,bottom=mobile?96:24,notice=document.getElementById('salaryUpdateNotice')?140:0;
  const floor=Math.max(bottom,notice),max=Math.max(top,innerHeight-floor-64),y=Math.round(top+(max-top)*pos.ratio);
  root.classList.add('fab-positioned');root.classList.toggle('fab-left',pos.side==='left');
  root.style.setProperty('--fab-offset',y+'px');root.classList.toggle('fab-down',y<innerHeight*.48);
  root.style.setProperty('--fab-menu-space',Math.max(100,y<innerHeight*.48?innerHeight-floor-y-78:y-24)+'px');
 }
 async function persist(next){
  if(saving)return false;
  const previous=prefs;prefs=normalize(next);saving=true;rearrange();position();
  let ok=false;try{ok=await bridge.savePrefs?.(prefs)===true}catch{}
  saving=false;
  if(!ok){prefs=previous;rearrange();position()}
  return ok;
 }
 function badge(){
  const count=Number(bridge.pendingCount?.()||0),el=$('fabBadge');
  el.hidden=!(count>0);el.textContent=count>99?'99+':String(count);
  el.setAttribute('aria-label',count+' حركة تحتاج متابعة');
 }
 function setHighlight(el){highlight?.classList.remove('fab-targeted');if(el&&el!==highlight)vibrate(8);highlight=el;highlight?.classList.add('fab-targeted')}
 function showList(){list.hidden=false;custom.hidden=true;payments.hidden=true;draft=null;$('fabSettings').hidden=false;rearrange()}
 function open(focus=false){
  if(!usable()||opened())return;
  root.classList.remove('fab-compact');showList();menu.hidden=false;
  root.classList.add('expanded');more.setAttribute('aria-expanded','true');main.setAttribute('aria-expanded','true');refreshLabel();
  more.setAttribute('aria-label','اغلاق الاختصارات');vibrate(12);
  if(focus)list.querySelector(':scope > :not([hidden])')?.focus({preventScroll:true});
 }
 function close(focus=false){
  if(!opened())return;
  root.classList.remove('expanded');menu.hidden=true;setHighlight(null);
  more.setAttribute('aria-expanded','false');main.setAttribute('aria-expanded','false');more.setAttribute('aria-label','فتح الاختصارات');
  showList();if(focus)main.focus({preventScroll:true});
 }
 function stop(){clearTimeout(timer);timer=null;gesture=null;root.classList.remove('fab-holding');setHighlight(null)}
 function hit(x,y){const el=document.elementFromPoint(x,y)?.closest('[data-fab-action],[data-go]');return el&&list.contains(el)&&!el.hidden?el:null}
 function choosePayment(){
  selectPanel(payments);payments.replaceChildren();
  const heading=document.createElement('strong');heading.textContent='اختر الالتزام لتسجيل الدفعة';payments.append(heading);
  const entries=bridge.payments?.()||[];
  for(const item of entries){const b=document.createElement('button');b.type='button';b.textContent=item.name;b.onclick=()=>{close();run('pay:'+item.id)};payments.append(b)}
  const all=document.createElement('button');all.type='button';all.textContent=entries.length?'عرض كل الالتزامات':'لا توجد التزامات غير مسددة · عرض الالتزامات';all.onclick=()=>{close();run('payment')};payments.append(all);
  payments.append(backButton());payments.querySelector('button')?.focus({preventScroll:true});
 }
 function selectPanel(panel){list.hidden=true;custom.hidden=panel!==custom;payments.hidden=panel!==payments;$('fabSettings').hidden=true;}
 function backButton(){const b=document.createElement('button');b.type='button';b.textContent='رجوع للاختصارات';b.onclick=showList;return b}
 function configure(){
  draft=normalize(prefs);selectPanel(custom);drawSettings();custom.querySelector('input')?.focus({preventScroll:true});
 }
 function drawSettings(){
  custom.replaceChildren();
  const h=document.createElement('strong');h.textContent='رتب اختصاراتك';custom.append(h);
  for(const [prop,label] of [['contextual','اختصارات حسب الصفحة'],['frequent','تقديم الاكثر استخداما']]){
   const row=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=draft[prop];input.onchange=()=>draft[prop]=input.checked;row.append(input,document.createTextNode(label));custom.append(row);
  }
  draft.order.forEach((id,i)=>{
   const row=document.createElement('div');row.className='fabEditRow';
   const name=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=!draft.hidden.includes(id);input.disabled=id==='expense';input.onchange=()=>{draft.hidden=input.checked?draft.hidden.filter(x=>x!==id):[...draft.hidden,id]};
   name.append(input,document.createTextNode(labels[id]));row.append(name);
   for(const [delta,mark] of [[-1,'↑'],[1,'↓']]){const b=document.createElement('button');b.type='button';b.textContent=mark;b.disabled=i+delta<0||i+delta>=draft.order.length;b.setAttribute('aria-label',(delta<0?'رفع ':'خفض ')+labels[id]);b.onclick=()=>{[draft.order[i],draft.order[i+delta]]=[draft.order[i+delta],draft.order[i]];drawSettings()};row.append(b)}
   custom.append(row);
  });
  const reset=document.createElement('button');reset.type='button';reset.textContent='اعادة الضبط';reset.onclick=()=>{draft=normalize(defaults);drawSettings()};custom.append(reset);
  const save=document.createElement('button');save.type='button';save.className='fabSave';save.textContent='حفظ التخصيص';save.onclick=async()=>{save.disabled=true;if(await persist(draft)){showList();list.querySelector(':scope > :not([hidden])')?.focus()}else save.disabled=false};custom.append(save,backButton());
 }
 function action(id){
  if(!usable())return;counts.set(id,(counts.get(id)||0)+1);vibrate(10);
  if(id==='payment'){if(!opened())open();choosePayment();return}
  const node=nodes.find(el=>key(el)===id);close();
  if(node?.tagName==='A'){node.click();return}run(id);
 }
 main.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||opened()||!usable())return;
  suppressUntil=0;gesture={id:e.pointerId,x:e.clientX,y:e.clientY,held:false};
  main.setPointerCapture?.(e.pointerId);root.classList.add('fab-holding');
  timer=setTimeout(()=>{if(!gesture||!usable())return;gesture.held=true;root.classList.remove('fab-holding');open()},450);
 });
 main.addEventListener('pointermove',e=>{
  if(gesture?.id!==e.pointerId)return;
  if(gesture.held){setHighlight(hit(e.clientX,e.clientY));return}
  if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>12){clearTimeout(timer);timer=null;gesture.cancelled=true;root.classList.remove('fab-holding')}
 });
 main.addEventListener('pointerup',e=>{
  if(gesture?.id!==e.pointerId)return;
  const {held,cancelled}=gesture,choice=held?hit(e.clientX,e.clientY):null;
  if(held||cancelled)suppressUntil=performance.now()+650;stop();if(choice)choice.click();
 });
 main.addEventListener('pointercancel',stop);main.addEventListener('lostpointercapture',stop);
 main.addEventListener('contextmenu',e=>{e.preventDefault();if(!gesture&&!opened())open(true)});
 main.addEventListener('click',e=>{if(e.detail>0&&performance.now()<suppressUntil){e.preventDefault();return}if(!usable())return;if(opened())close(true);else action(primary())});
 more.addEventListener('click',()=>opened()?close(true):open(true));$('fabSettings').onclick=configure;
 main.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||(e.key==='Enter'&&e.shiftKey)){e.preventDefault();open(true)}});
 menu.addEventListener('keydown',e=>{
  if(!custom.hidden)return;
  const list=actions(),index=list.indexOf(document.activeElement);let next;
  if(e.key==='ArrowDown')next=(index+1)%list.length;if(e.key==='ArrowUp')next=(index-1+list.length)%list.length;
  if(e.key==='Home')next=0;if(e.key==='End')next=list.length-1;
  if(next!==undefined){e.preventDefault();list[next]?.focus({preventScroll:true})}
 });
 list.addEventListener('click',e=>{const button=e.target.closest('[data-fab-action]');if(button)action(button.dataset.fabAction);else if(e.target.closest('a[href]')){const id=key(e.target.closest('a[href]'));counts.set(id,(counts.get(id)||0)+1);close()}});
 const dragPosition=e=>{const floor=Math.max(innerWidth<=760?96:24,document.getElementById('salaryUpdateNotice')?140:0);return {side:e.clientX<innerWidth/2?'left':'right',ratio:Math.max(0,Math.min(1,(e.clientY-32-18)/Math.max(1,innerHeight-floor-64-18)))}};
 move.addEventListener('pointerdown',e=>{if(e.button!==0||!usable()||saving)return;close();root.classList.remove('fab-compact');drag={id:e.pointerId,x:e.clientX,y:e.clientY};move.setPointerCapture(e.pointerId);root.classList.add('fab-dragging')});
 move.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8)drag.moved=true;if(drag.moved)position(dragPosition(e))});
 move.addEventListener('pointerup',e=>{if(drag?.id!==e.pointerId)return;const moved=drag.moved;drag=null;root.classList.remove('fab-dragging');if(moved)persist({...prefs,position:dragPosition(e)});else{open();configure()}});
 move.addEventListener('pointercancel',()=>{drag=null;root.classList.remove('fab-dragging');position()});
 move.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const pos=prefs.position||{side:'right',ratio:1};persist({...prefs,position:{side:e.key==='ArrowLeft'?'left':e.key==='ArrowRight'?'right':pos.side,ratio:Math.max(0,Math.min(1,pos.ratio+(e.key==='ArrowUp'?-.12:e.key==='ArrowDown'?.12:0)))}})}else if(e.key==='Enter'||e.key===' '){e.preventDefault();open();configure()}});
 document.addEventListener('scroll',e=>{if(opened()||drag||!usable()||menu.contains(e.target))return;const top=e.target===document?window.scrollY:e.target.scrollTop;if(top===lastScroll)return;lastScroll=top;root.classList.add('fab-compact');clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>root.classList.remove('fab-compact'),220)},true);
 document.addEventListener('pointerdown',e=>{if(opened()&&!root.contains(e.target))close()});
 document.addEventListener('focusin',e=>{if(opened()&&!root.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened()){e.preventDefault();e.stopPropagation();close(true)}},true);
 window.addEventListener('salary:page',e=>{stop();close();route=e.detail||'dashboard';lastScroll=0;rearrange();badge();position()});
 window.addEventListener('salary:render',()=>{if(!saving&&!draft&&!drag){prefs=normalize(bridge.getPrefs?.());if(!opened())rearrange();position()}badge()});
 window.addEventListener('resize',()=>position());window.addEventListener('blur',()=>{stop();close()});
 window.SalaryQuickFab={connect(handler,api={}){run=handler;bridge=api;main.disabled=false;more.disabled=false;rearrange()},close};
})();
