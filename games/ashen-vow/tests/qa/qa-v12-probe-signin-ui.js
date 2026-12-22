'use strict';
const H=require('/tmp/qa-v12-fix/tests/e2e/harness');
(async()=>{
  const srv=await H.startFileServer('/tmp/qa-v12-fix',8270);
  const cdp=await H.launch({port:8270,debugPort:9530,width:844,height:390,mobile:false,dpr:1,clearStorage:true,shotsDir:'/tmp/qa-v12-fix-probes/shots'});
  try{
    await cdp.send('Page.navigate',{url:'http://127.0.0.1:8270/index.html'});
    await cdp.waitFor('window.__ASHEN_READY__===true',15000,'boot'); await H.sleep(300);
    await cdp.mouseClick('#btn-consent-no'); await H.sleep(200);
    // set broken state: last claim 3 days ago, souls 100 (<200), then open camp activity
    await cdp.eval(`(()=>{const a=AshenVow; const d=new Date(Date.now()-3*86400000); const p=a.save.progress; const k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); p.signIn.lastDate=k; p.signIn.streak=2; p.souls=100; a.openOverlay('camp'); a.renderCamp('activity'); return true;})()`);
    await H.sleep(300);
    const m=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const b=document.getElementById('camp-body'); const btn=b.querySelector('[data-camp-action="signin-makeup"]'); const txt=b.innerText; var broken=txt.indexOf('连续签到已中断')>=0, reason=txt.indexOf('余火不足，需要 200')>=0, pay=['付费','充值','内购'].some(function(w){return txt.indexOf(w)>=0;}); var bi=txt.indexOf('连续签到已中断'); var ri=txt.indexOf('余火不足，需要 200'); return {broken:broken, brokenText:bi>=0?txt.slice(bi,bi+40):'', hasMakeup:!!btn, disabled:btn?btn.disabled:null, reason:reason, reasonText:ri>=0?txt.slice(ri,ri+30):'', adBtn:!!b.querySelector('[data-camp-action*="ad"],[data-placement]'), pay:pay};})())`));
    console.log(JSON.stringify(m));
  } catch(e){console.error('ERR',e.message);}
  finally{cdp.close();cdp.cleanup();srv.close();}
})();
