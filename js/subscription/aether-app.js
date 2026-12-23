/* Extracted from js/subscription/aether-app.js. Classic browser script; keep script order in index.html. */
"use strict";

/* ============ init ============ */
async function bootstrapReaderData(){
  let authTimedOut = false;
  authState.authPending = true;
  const authPromise = Promise.resolve().then(()=>initAuth()).catch(err=>{
    authState.ready = true;
    authState.error = err;
    console.error("Auth initialization failed; continuing with the public library.", err);
  }).finally(()=>{
    authState.authPending = false;
    if (typeof updateMembershipWidget === "function") updateMembershipWidget();
  });
  await Promise.race([
    authPromise,
    new Promise(resolve => window.setTimeout(() => {
      if (authState.ready) return resolve();
      authTimedOut = true;
      authState.ready = true;
      const error = new Error("Account verification took too long. The public library will load while sign-in recovery continues.");
      error.code = "reader_auth_timeout";
      authState.error = error;
      resolve();
    }, 12000))
  ]);
  const startupTasks = [];
  if (!backendState.loaded || backendState.error) {
    startupTasks.push(loadBackendLibrary());
  }
  if (typeof loadPublicAccessTiers === "function") {
    startupTasks.push(loadPublicAccessTiers());
  }
  if (startupTasks.length) await Promise.all(startupTasks);
  if (typeof startReaderNotificationPolling === "function") startReaderNotificationPolling();
  startReaderAccessRefresh();
  saveStore();
  render();
  if (authState.passwordRecovery && authState.user) setTimeout(() => openSheet(sheetUpdatePassword), 0);
  else if (!authTimedOut) setTimeout(maybeShowMembershipWelcome, 0);
  if (authTimedOut) {
    authPromise.then(async () => {
      if (authState.error?.code === "reader_auth_timeout") authState.error = null;
      await loadBackendLibrary({ force:true });
      saveStore();
      render();
      if (typeof refreshMembershipJourney === "function") refreshMembershipJourney();
      maybeShowMembershipWelcome();
    }).catch(err => console.error("Delayed auth recovery failed", err));
  }
}
function init(){
  if (window.SITE_CONFIGURATION_STATUS?.ok !== true) return;
  // containers
  if(!document.querySelector(".scrim")){ const d=document.createElement("div"); d.className="scrim"; document.body.appendChild(d); }
  if(!document.querySelector(".toasts")){ const d=document.createElement("div"); d.className="toasts"; document.body.appendChild(d); }
  document.querySelector(".scrim").addEventListener("click",()=>closeSheet());
  delegate();
  window.addEventListener("hashchange", render);
  render();
  bootstrapReaderData().catch(err=>{
    console.error("Reader data bootstrap failed", err);
    backendState.error = err;
    backendState.loaded = false;
    render();
  });
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", init); else init();
