'use strict';
const H=require('/tmp/qa-v12-final/tests/e2e/harness');
(async()=>{
  const vps=[{w:844,h:390,port:8240,dbg:9500,mobile:false,dpr:1},{w:667,h:375,port:8241,dbg:9501,mobile:false,dpr:1},{w:1280,h:720,port:8242,dbg:9502,mobile:false,dpr:1}];
  for(const vp of vps){
    const srv=await H.startFileServer('/tmp/qa-v12-final',vp.port);
    const cdp=await H.launch({port:vp.port,debugPort:vp.dbg,width:vp.w,height:vp.h,mobile:vp.mobile,dpr:vp.dpr,clearStorage:true,shotsDir:'/tmp/qa-v12-probes/shots'});
    try{
      await cdp.send('Page.navigate',{url:'http://127.0.0.1:'+vp.port+'/index.html'});
      await cdp.waitFor('window.__ASHEN_READY__===true',15000,'boot'); await H.sleep(300);
      await cdp.mouseClick('#btn-consent-no'); await H.sleep(200);
      await cdp.mouseClick('#btn-title-camp'); await cdp.waitFor("AshenVow.overlay==='camp'",3000,'camp'); await H.sleep(250);
      const m=JSON.parse(await cdp.eval(`JSON.stringify((()=>{const b=document.getElementById('camp-body'); const br=b.getBoundingClientRect(); const cards=Array.from(document.querySelectorAll('#camp-body .camp-card[data-chapter]')); const vis=cards.filter(c=>{const r=c.getBoundingClientRect(); return r.top>=br.top-1 && r.top<br.bottom-1;}).length; const p=document.querySelector('#panel-camp .panel').getBoundingClientRect(); return {panel:[Math.round(p.width),Math.round(p.height)],bodyH:Math.round(br.height),scrollH:b.scrollHeight,visibleCards:vis,totalCards:cards.length,tabs:Array.from(document.querySelectorAll('#camp-tabs [data-camp-tab]')).map(t=>Math.round(t.getBoundingClientRect().height))};})())`));
      console.log(vp.w+'x'+vp.h, JSON.stringify(m));
    } catch(e){console.error(vp.w+'x'+vp.h,'ERR',e.message);}
    finally{cdp.close();cdp.cleanup();srv.close();}
  }
})();
