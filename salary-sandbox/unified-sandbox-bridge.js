(function bridge(){
 const key=`money.salary.sandbox.v1.unified-mode`,api=window.UnifiedFinancialEngine;
 const param=new URLSearchParams(location.search).get(`engine`);
 if(param===`unified`||param===`legacy`)sessionStorage.setItem(key,param);
 const enabled=()=>sessionStorage.getItem(key)===`unified`;
 let cached=null,signature=null;
 function read(state){if(!enabled())return null;const at=api.nowStamp(),sig=at+JSON.stringify(state);if(sig!==signature){cached=api.create(state,{asOf:at});signature=sig}return cached}
 function snapshot(state,id){const e=read(state);return e?(id===`all`?e.allTime():e.snapshot(id||null)):null}
 function status(state){const snap=snapshot(state);const out=document.getElementById(`unifiedSandboxStatus`),toggle=document.getElementById(`unifiedSandboxToggle`);if(toggle)toggle.textContent=enabled()?`العودة للمحرك القديم`:`تجربة المحرك الموحد`;if(!out)return;out.textContent=!snap?`Legacy · المحرك الحالي`:snap.certification.approved?`Unified · قراءة تجريبية`: `Unified · نتائج غير معتمدة (${snap.certification.blockers.length} مخالفة)`;out.dataset.certified=String(!snap||snap.certification.approved);const notice=document.getElementById(`unifiedReviewNotice`);if(notice){notice.hidden=!snap||snap.certification.approved;notice.replaceChildren();if(!notice.hidden){const title=document.createElement(`strong`);title.textContent=`النتائج المالية مؤقتة وغير معتمدة؛ راجع السجلات التالية دون حذفها.`;notice.append(title);for(const b of snap.certification.blockers){const item=document.createElement(`p`);item.textContent=`${b.code} · ${b.id||`بدون معرف`}`;notice.append(item)}}}document.body.dataset.sandboxEngine=enabled()?`unified`:`legacy`}
 document.getElementById(`unifiedSandboxToggle`).onclick=()=>{sessionStorage.setItem(key,enabled()?`legacy`:`unified`);const url=new URL(location.href);url.searchParams.delete(`engine`);location.href=url.href};
 window.UnifiedSandboxBridge=Object.freeze({enabled,read,snapshot,status});
})();
