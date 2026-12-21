/* Username entry and an explicit, UID-preserving upgrade for existing accounts. */
(()=>{`use strict`;
 const $=id=>document.getElementById(id);
 let busy=false;
 const messages={
  'auth/operation-not-allowed':`طريقة الدخول بكلمة السر غير مفعلة بعد في Firebase. حسابك الحالي وبياناته لم يحذفا.`,
  'auth/admin-restricted-operation':`انشاء الحسابات غير مفعل في اعدادات المشروع.`,
  'auth/invalid-credential':`اسم المستخدم او كلمة السر غير صحيحة`,
  'auth/wrong-password':`اسم المستخدم او كلمة السر غير صحيحة`,
  'auth/user-not-found':`اسم المستخدم او كلمة السر غير صحيحة`,
  'auth/invalid-email':`تحقق من اسم المستخدم`,
  'auth/email-already-in-use':`اسم المستخدم مستخدم بالفعل، اختر اسما اخر`,
  'auth/credential-already-in-use':`اسم المستخدم مرتبط بحساب اخر، اختر اسما مختلفا`,
  'auth/provider-already-linked':`طريقة الدخول مفعلة لهذا الحساب بالفعل`,
  'auth/weak-password':`كلمة السر لا تطابق متطلبات الحماية في المشروع`,
  'auth/requires-recent-login':`يلزم تسجيل الدخول الى حسابك الحالي مجددا قبل تفعيل اسم المستخدم`,
  'auth/too-many-requests':`محاولات كثيرة، انتظر قليلا ثم حاول مجددا`,
  'permission-denied':`تعذر الوصول الى بيانات حسابك في السحابة. تحقق من صلاحيات Firebase.`,
  'unavailable':`تعذر الاتصال بالسحابة، حاول مجددا`,
  'auth/network-request-failed':`تعذر الاتصال، تحقق من الانترنت وحاول مجددا`,
  'auth/popup-closed-by-user':`لم يكتمل فتح الحساب الحالي`,
  'auth/popup-blocked':`المتصفح منع نافذة الدخول، اسمح بفتحها ثم حاول مجددا`
 };
 function message(error){return messages[error?.code]||(!error?.code&&error?.message)||`تعذر اكمال العملية. حسابك الحالي ما زال متاحا.`}
 async function operation(form,errorId,action){
  if(busy)return;
  busy=true;$(errorId).textContent=``;
  const buttons=[...form.querySelectorAll(`button`)];buttons.forEach(button=>button.disabled=true);
  form.setAttribute(`aria-busy`,`true`);
  try{await action()}catch(error){$(errorId).textContent=message(error)}
  finally{busy=false;buttons.forEach(button=>button.disabled=false);form.removeAttribute(`aria-busy`);refreshAccount()}
 }
 function addPasswordEyes(root=document){
  root.querySelectorAll(`input[type="password"]`).forEach(input=>{
   if(input.dataset.passwordEye)return;input.dataset.passwordEye=`1`;
   const wrap=document.createElement(`div`);wrap.style.cssText=`position:relative;display:flex;align-items:center;width:100%`;
   input.before(wrap);wrap.append(input);input.style.width=`100%`;input.style.paddingInlineEnd=`48px`;
   const button=document.createElement(`button`);button.type=`button`;button.style.cssText=`position:absolute;inset-inline-end:4px;top:50%;transform:translateY(-50%);width:40px;height:40px;display:grid;place-items:center;background:transparent;border:0;color:inherit;cursor:pointer`;
   const draw=()=>{const shown=input.type===`text`;button.setAttribute(`aria-label`,shown?`اخفاء كلمة السر`:`اظهار كلمة السر`);button.setAttribute(`aria-pressed`,String(shown));button.innerHTML=`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>${shown?`<path d="m3 3 18 18"/>`:``}</svg>`};
   button.onclick=()=>{input.type=input.type===`password`?`text`:`password`;draw();input.focus()};wrap.append(button);input.addEventListener(`salary:password-reset`,()=>{input.type=`password`;draw()});draw();
  });
 }
 addPasswordEyes();
 function rememberUsername(value){try{localStorage.setItem(`money.salary.last-username`,String(value).trim().toLowerCase())}catch{}}
 function openApp(){window.dispatchEvent(new Event(`salary:account-open`))}
 async function login(done){
  await operation($(`loginForm`),`loginError`,async()=>{
   await window.salarySync.passwordLogin($(`usernameInput`).value,$(`passwordInput`).value);
   rememberUsername($(`usernameInput`).value);done();
  });
  $(`passwordInput`).value=``;$(`passwordInput`).dispatchEvent(new Event(`salary:password-reset`));
 }
 function refreshAccount(){
  const panel=$(`usernameAccountPanel`);if(!panel)return;
  const info=window.salarySync.accountInfo();
  $(`usernameAccountStatus`).textContent=info.linked&&info.verified?`اسم المستخدم مفعل ومفحوص: ${info.username||`حسابك الحالي`}`:info.linked?`اسم المستخدم مرتبط: ${info.username} — اكمل فحص الدخول`:info.ready?`فعل اسم مستخدم لنفس حسابك الحالي، بدون نقل او حذف حركاتك`:`بانتظار اكتمال الاتصال بحسابك الحالي`;
  $(`linkUsernameForm`).classList.toggle(`hidden`,info.linked&&info.verified);
  $(`linkUsernameSubmit`).disabled=!info.ready||busy;
 }
 function mountSettings(){
  const settings=$(`settingsPage`);if(!settings||$(`usernameAccountPanel`))return;
  const panel=document.createElement(`section`);panel.id=`usernameAccountPanel`;panel.className=`panel usernameAccountPanel`;
  panel.innerHTML=`<h2>الدخول باسم المستخدم</h2><button id="verifiedCloudBackup" class="btn ghost" type="button">تنزيل نسخة سحابية موثقة</button><div id="verifiedBackupStatus" role="status"></div><p id="usernameAccountStatus" role="status"></p><form id="linkUsernameForm"><label class="input"><span>اسم المستخدم</span><input id="linkUsername" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr" required maxlength="30" pattern="[A-Za-z][A-Za-z0-9_]{2,29}"></label><small class="fieldHelp">من 3 الى 30 حرفا انجليزيا او رقما، يبدا بحرف ويمكن استخدام _</small><label class="input"><span>كلمة السر الجديدة</span><input id="linkAccountPassword" type="password" autocomplete="new-password" minlength="8" required></label><label class="input"><span>تاكيد كلمة السر</span><input id="linkAccountPasswordConfirm" type="password" autocomplete="new-password" minlength="8" required></label><p class="fieldHelp">يربط اسم المستخدم بنفس معرف حسابك، ثم يتحقق من الدخول والبيانات قبل تاكيد النجاح. الدخول السابق يبقى متاحا للاسترجاع.</p><div id="linkUsernameError" class="error" role="alert"></div><div id="linkUsernameSuccess" role="status"></div><button id="linkUsernameSubmit" class="btn primary" type="submit">تفعيل وفحص الدخول لنفس حسابي</button></form>`;
  settings.append(panel);addPasswordEyes(panel);
  $(`linkUsername`).value=localStorage.getItem(`money.salary.last-username`)||``;
  $(`verifiedCloudBackup`).onclick=async()=>{
   const button=$(`verifiedCloudBackup`);button.disabled=true;$(`verifiedBackupStatus`).textContent=``;
   try{const payload=await window.salarySync.verifiedBackup();const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:`application/json`}));const link=document.createElement(`a`);link.href=url;link.download=`salary-verified-cloud-backup.json`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$(`verifiedBackupStatus`).textContent=`تم تنزيل نسخة مباشرة من السحابة`}
   catch(error){$(`verifiedBackupStatus`).textContent=message(error)}finally{button.disabled=false}
  };
  $(`linkUsernameForm`).onsubmit=async event=>{
   event.preventDefault();
   await operation(event.currentTarget,`linkUsernameError`,async()=>{
    const password=$(`linkAccountPassword`).value;
    if(password!==$(`linkAccountPasswordConfirm`).value)throw new Error(`كلمتا السر غير متطابقتين`);
    if(password.length<8)throw new Error(`كلمة السر يجب ان تكون 8 احرف على الاقل`);
    const result=await window.salarySync.linkUsername($(`linkUsername`).value,password);
    rememberUsername(result.username);$(`usernameInput`).value=result.username;
    $(`linkUsernameSuccess`).textContent=`تم فحص الدخول باسم ${result.username} والتاكد من نفس الحساب ونفس البيانات`;
   });
   $(`linkAccountPassword`).value=``;$(`linkAccountPasswordConfirm`).value=``;
  };
  refreshAccount();
 }
 $(`showRegistration`).onclick=()=>{$(`loginForm`).classList.add(`hidden`);$(`registrationForm`).classList.remove(`hidden`);$(`registerUsername`).focus()};
 $(`backToLogin`).onclick=()=>{$(`registrationForm`).classList.add(`hidden`);$(`loginForm`).classList.remove(`hidden`);$(`registerPassword`).value=``;$(`registerPasswordConfirm`).value=``;$(`usernameInput`).focus()};
 $(`registrationForm`).onsubmit=async event=>{
  event.preventDefault();
  await operation(event.currentTarget,`registerError`,async()=>{
   if($(`registerPassword`).value!==$(`registerPasswordConfirm`).value)throw new Error(`كلمتا السر غير متطابقتين`);
   await window.salarySync.registerAccount($(`registerUsername`).value,$(`registerPassword`).value);
   rememberUsername($(`registerUsername`).value);openApp();
  });
  $(`registerPassword`).value=``;$(`registerPasswordConfirm`).value=``;
 };
 $(`legacyAccountLogin`).onclick=()=>operation($(`loginForm`),`loginError`,async()=>{await window.salarySync.legacyLogin();openApp()});
 $(`usernameInput`).value=localStorage.getItem(`money.salary.last-username`)||``;
 window.addEventListener(`salary:render`,mountSettings);
 window.addEventListener(`salary:account-ready`,refreshAccount);
 window.addEventListener(`salary:account-changed`,()=>{
  $(`app`).classList.add(`hidden`);$(`auth`).classList.remove(`hidden`);
  $(`loginError`).textContent=`تم تغيير الحساب في نافذة اخرى، سجل الدخول مجددا`;
 });
 window.SalaryAccountUI={login};
})();

