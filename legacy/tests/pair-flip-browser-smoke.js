const {spawn}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const net=require('node:net');
const assert=require('node:assert/strict');
const http=require('node:http');
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const n=s.address().port;await new Promise(r=>s.close(r));return n;}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const p=await port();
  const web=http.createServer((request,response)=>{
    const pathname=new URL(request.url,'http://127.0.0.1').pathname;
    const asset=/^\/(?:old-editor\/)?(?:index\.html|(?:css|js)\/(?:[\w-]+\/)*[\w.-]+\.(?:css|js|ttf))$/;
    if(!asset.test(pathname)){response.writeHead(404).end();return;}
    fs.readFile(path.join(__dirname,'..',pathname), (error,body)=>{
      if(error){response.writeHead(404).end();return;}
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf'};
      response.writeHead(200,{'Content-Type':types[path.extname(pathname)]}).end(body);
    });
  });
  await new Promise(resolve=>web.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${web.address().port}`;
  const url=origin+'/index.html';
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'pair-flip-smoke-'));
  const chrome=spawn(process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    ['--headless=new','--disable-gpu','--no-sandbox','--no-first-run','--disable-extensions','--window-size=1440,900',`--remote-debugging-port=${p}`,'--remote-allow-origins=*',`--user-data-dir=${profile}`,url],
    {windowsHide:true,stdio:'ignore'});
  let ws;
  try{
    let page;
    for(let i=0;i<60;i++){
      try{page=(await(await fetch(`http://127.0.0.1:${p}/json/list`)).json()).find(x=>x.url===url);if(page)break;}catch{}
      await pause(100);
    }
    assert.ok(page,'page did not load');
    ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
    let id=0;const waiting=new Map();
    ws.onmessage=e=>{const v=JSON.parse(e.data);if(waiting.has(v.id)){waiting.get(v.id)(v);waiting.delete(v.id);}};
    const cdp=(method,params)=>new Promise((resolve,reject)=>{
      const next=++id;
      waiting.set(next,v=>v.error||v.result?.exceptionDetails
        ?reject(new Error(v.error?.message||v.result.exceptionDetails.exception?.description||v.result.exceptionDetails.text))
        :resolve(v.result));
      ws.send(JSON.stringify({id:next,method,params}));
    });
    const evalJs=async (expression,userGesture=false)=>(await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture})).result?.value;
    for(let i=0;i<50;i++){if(await evalJs('document.readyState==="complete" && typeof placePair==="function"'))break;await pause(100);}
    {
      const output=process.env.CHART_2D_OUTPUT;
      await cdp('Page.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
      const actual=await evalJs(`(()=>{
        document.getElementById('btnFileMenu').click();
        document.getElementById('btnNew').click();
        const legacyTools=[...el.typeButtons].filter(b=>getComputedStyle(b).display==='none').map(b=>b.dataset.type);
        const mouse=(event,tick,slot)=>{const rect=el.gridCanvas.getBoundingClientRect();(event==='mousedown'?el.gridCanvas:window).dispatchEvent(new MouseEvent(event,{bubbles:true,button:0,clientX:rect.left+RULER_W+LANE_W*(slot+.5),clientY:rect.top+tickToY(tick)-el.scrollWrap.scrollTop}));};
        const tool=type=>document.querySelector('[data-type="'+type+'"]').click();
        tool('hold');mouse('mousedown',240,4);mouse('mousemove',720,4);mouse('mouseup',720,4);
        tool('tap');mouse('mousedown',960,1);
        tool('flip');mouse('mousedown',960,0);mouse('mousedown',960,1);
        mouse('mousedown',1440,1);mouse('mousedown',1440,2);
        tool('pair_swap');mouse('mousedown',1920,0);mouse('mousedown',1920,5);
        tool('trace');mouse('mousedown',1920,3);
        document.getElementById('btnChartMenu').click();el.btnTiming.click();
        document.getElementById('timingAddBpm').click();
        document.getElementById('timingAddScroll').click();
        for(const [kind,tick,value] of [['bpms',1200,150],['scrolls',1680,1.5]]){
          const row=[...el.timingRows.querySelectorAll('.timing-row[data-kind="'+kind+'"]')].at(-1);
          row.querySelector('.timing-tick').value=tick;row.querySelector('.timing-value').value=value;
        }
        document.getElementById('timingSave').click();
        document.getElementById('btnChartMenu').click();el.btnMeta.click();
        document.getElementById('m_title').value='NoteEditor 2D export verification';
        document.getElementById('m_duration').value=4;
        el.m_audioOffset.value=-12.5;el.metaSave.click();
        const slots=chart.notes.map(n=>[n.id,getRuntimeVisualLane(n)]);
        const issues=exportIssues();
        el.btnExport.click();
        return {legacyTools,slots,issues};
      })()`);
      assert.deepEqual(actual.legacyTools,['shift','scramble']);
      assert.deepEqual(actual.issues,[]);
      assert.deepEqual(actual.slots,[[1,4],[2,1],[3,0],[4,1],[5,0],[6,5],[7,3]]);
      const downloaded=path.join(profile,'new_chart.json');
      for(let i=0;i<50&&!fs.existsSync(downloaded);i++)await pause(100);
      const json=fs.readFileSync(downloaded,'utf8');
      const data=JSON.parse(json);
      assert.equal(data.format,'re-inverse-2d');
      assert.equal(data.version,1);
      assert.equal(data.audioOffsetMs,-12.5);
      assert.equal(data.durationSeconds,4);
      assert.deepEqual(data.bpms,[{tick:0,bpm:120},{tick:1200,bpm:150}]);
      assert.deepEqual(data.scrolls,[{tick:1680,speed:1.5}]);
      assert.deepEqual(data.notes.map(n=>[n.type,n.tick,n.lane]),[
        ['hold',240,4],['tap',960,1],['flip',960,0],['flip',1440,0],
        ['swap',1920,1],['swap',1920,5],['trace',1920,3]
      ]);
      assert.equal(data.notes[0].endTick,720);
      assert.equal(data.notes[4].pair,data.notes[5].pair);
      const extensions={legacyAdaptation:{originalLevel:17},custom:{value:[1,null]}};
      const roundTrip=await evalJs(`(async()=>{
        const transfer=new DataTransfer();
        transfer.items.add(new File([${JSON.stringify(JSON.stringify({...data,extensions}))}],'round-trip.json',{type:'application/json'}));
        el.fileInput.files=transfer.files;el.fileInput.dispatchEvent(new Event('change'));
        for(let i=0;i<50&&filename!=='round-trip.json';i++)await new Promise(resolve=>setTimeout(resolve,20));
        return JSON.parse(chartExportJson());
      })()`);
      assert.deepEqual(roundTrip,{...data,extensions});
      if(output)fs.copyFileSync(downloaded,output);
      console.log('2D create/edit, browser download, and file-input round trip passed:', output?path.resolve(output):path.basename(downloaded));
    }
    const shortcuts=await evalJs(`(()=>{
      createNewChart();
      document.activeElement.blur();
      const key=(name,type='keydown',opts={})=>document.body.dispatchEvent(new KeyboardEvent(type,{
        key:name,bubbles:true,cancelable:true,...opts
      }));
      const click=(tick,slot)=>{
        const rect=el.gridCanvas.getBoundingClientRect();
        el.gridCanvas.dispatchEvent(new MouseEvent('mousedown',{
          bubbles:true,button:0,clientX:rect.left+RULER_W+LANE_W*(slot+.5),
          clientY:rect.top+tickToY(tick)-el.scrollWrap.scrollTop
        }));
        window.dispatchEvent(new MouseEvent('mouseup'));
      };
      placeNote('tap',240,0);
      placePair(480,1,3,false);
      placeFlip(720,4,'right',1,false);
      key('4');click(240,0);
      const tapSelected=selectedIds.has(1)&&pendingGimmick===null;
      click(480,1);
      const pairSelected=selectedIds.has(2)&&selectedIds.has(3)&&pendingGimmick===null;
      key('5');click(720,4);
      const flipSelected=selectedType==='flip'&&selectedIds.has(4)&&pendingGimmick===null;
      const modeIs=mode=>pointerMode===mode&&document.getElementById(mode==='place'?'modePlace':'modeSelect').getAttribute('aria-pressed')==='true';
      key('1');
      key('Alt','keydown',{altKey:true});
      const temporarySelect=modeIs('select');
      click(960,0);
      const noPlacement=chart.notes.length===4;
      click(240,0);
      const selectedWithAlt=selectedIds.size===1&&selectedIds.has(1);
      key('Alt','keyup');
      const restoredPlace=modeIs('place');
      key('Alt','keydown',{altKey:true});
      window.dispatchEvent(new Event('blur'));
      const blurRestoredPlace=modeIs('place');
      document.getElementById('modeSelect').click();
      key('Alt','keydown',{altKey:true});
      const temporary=pointerMode==='place'&&document.getElementById('modePlace').getAttribute('aria-pressed')==='true';
      click(960,0);
      key('Alt','keyup');
      const restored=pointerMode==='select'&&document.getElementById('modeSelect').getAttribute('aria-pressed')==='true';
      key('Alt','keydown',{altKey:true});
      window.dispatchEvent(new Event('blur'));
      const blurRestored=pointerMode==='select';
      document.getElementById('modePlace').click();
      return {tapSelected,pairSelected,flipSelected,temporarySelect,noPlacement,selectedWithAlt,restoredPlace,blurRestoredPlace,temporary,restored,
        placed:chart.notes.some(n=>n.type==='tap'&&n.tick===960),blurRestored};
    })()`);
    for(const [name,ok] of Object.entries(shortcuts))assert.equal(ok,true,name);
    console.log('2D keyboard shortcuts, Alt mode, and Swap/Flip selection passed');

    const audioSync=await evalJs(`(async()=>{
      createNewChart();
      const file=()=>{
        const rate=8000,frames=rate*2,buffer=new ArrayBuffer(44+frames*2),wav=new DataView(buffer);
        for(const [offset,text] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']]){
          for(let i=0;i<text.length;i++) wav.setUint8(offset+i,text.charCodeAt(i));
        }
        wav.setUint32(4,36+frames*2,true); wav.setUint32(16,16,true);
        wav.setUint16(20,1,true); wav.setUint16(22,1,true);
        wav.setUint32(24,rate,true); wav.setUint32(28,rate*2,true);
        wav.setUint16(32,2,true); wav.setUint16(34,16,true); wav.setUint32(40,frames*2,true);
        wav.setInt16(44+Math.round(.623*rate)*2,30000,true);
        return new File([buffer],'click.wav',{type:'audio/wav'});
      };
      const waitFor=async condition=>{
        for(let i=0;i<75;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,20));}
        throw Error('Audio state did not settle');
      };
      const load=async()=>{
        const transfer=new DataTransfer();transfer.items.add(file());
        el.audioInput.files=transfer.files;el.audioInput.dispatchEvent(new Event('change'));
        await waitFor(()=>Number.isFinite(audio.duration)&&waveformData?.length);
      };
      await load();
      const peak=waveformData.reduce((a,b)=>a.max>b.max?a:b).time;
      seekAudioTime(.623);
      await waitFor(()=>!audio.seeking);
      const slider=Number(el.seekBar.value);
      el.seekBar.dispatchEvent(new Event('input'));
      await waitFor(()=>!audio.seeking);
      const seek=audio.currentTime;
      document.activeElement.blur();
      const space=(repeat=false)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{
        key:' ',code:'Space',bubbles:true,cancelable:true,repeat
      }));
      openAppModal(el.previewModalOverlay);
      space();
      await waitFor(()=>!audio.paused&&currentAudioTime>seek);
      const clockError=playbackFrameTime()-audio.currentTime;
      space(true);
      const repeatIgnored=!audio.paused;
      space();
      await waitFor(()=>audio.paused);
      closeAppModal(el.previewModalOverlay);
      await load();
      return {peak,slider,seek,clockError,repeatIgnored,media:audio.currentTime,display:currentAudioTime};
    })()`,true);
    assert.ok(Math.abs(audioSync.peak-.623)<.0002,JSON.stringify(audioSync));
    assert.equal(audioSync.slider,623);
    assert.ok(Math.abs(audioSync.seek-.623)<.001);
    assert.equal(audioSync.clockError,0);
    assert.equal(audioSync.repeatIgnored,true);
    assert.equal(audioSync.media,0);
    assert.equal(audioSync.display,0);
    console.log('623 ms waveform/seek, Space in preview, and audio replacement passed',audioSync);

    if(process.env.SCREENSHOT_PATH)await evalJs('window.__keepGhost=true');
    const result=await evalJs(`(()=>{
      createLegacyChart();chart.metadata.charter='QA';
      const pair=placePair(960,0,1,false);
      const flip=placeFlip(960,2,'right',2,false);
      const conflict=placeFlip(960,3,'right',1,false);
      const illegal=placeFlip(1920,5,'right',1,false);
      const exported=JSON.parse(chartExportJson());
      const slots=PairFlipRules.timeline(chart.notes).history.at(-1).after.join(',');
      const click=(tick,slot)=>{const y=tickToY(tick);el.scrollWrap.scrollTop=y-el.scrollWrap.clientHeight/2;const rect=el.gridCanvas.getBoundingClientRect();el.gridCanvas.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,clientX:rect.left+RULER_W+LANE_W*(slot+.5),clientY:rect.top+y-el.scrollWrap.scrollTop}));};
      selectType('pair_swap');click(2880,0);click(2880,1);
      const uiPair=chart.notes.filter(n=>n.tick===2880&&n.type==='pair_swap').length===2;
      selectType('flip');click(3840,2);click(3840,4);
      const uiFlip=chart.notes.some(n=>n.tick===3840&&n.type==='flip'&&n.steps===1);
      selectType('pair_swap');
      const ghostTick=4320,ghostY=tickToY(ghostTick);
      el.scrollWrap.scrollTop=ghostY-el.scrollWrap.clientHeight/2;draw();
      const ghostX=laneToX(1)+LANE_W/2;
      const emptyGhost=[...ctx.getImageData(0,0,el.gridCanvas.width,el.gridCanvas.height).data].reduce((a,b)=>a+b,0);
      const firstRect=el.gridCanvas.getBoundingClientRect();
      window.dispatchEvent(new MouseEvent('mousemove',{clientX:firstRect.left+laneToX(0)+LANE_W/2,clientY:firstRect.top+ghostY-el.scrollWrap.scrollTop}));
      draw();
      const startGhost=[...ctx.getImageData(0,0,el.gridCanvas.width,el.gridCanvas.height).data].reduce((a,b)=>a+b,0);
      const beforeGhost=startGhost;
      click(ghostTick,0);
      const ghostRect=el.gridCanvas.getBoundingClientRect();
      window.dispatchEvent(new MouseEvent('mousemove',{clientX:ghostRect.left+ghostX,clientY:ghostRect.top+ghostY-el.scrollWrap.scrollTop}));
      draw();
      const afterGhost=[...ctx.getImageData(0,0,el.gridCanvas.width,el.gridCanvas.height).data].reduce((a,b)=>a+b,0);
      const ghostState={pending:!!pendingGimmick,hoverLane:hoverPos?.lane,beforeGhost,afterGhost,ghostX,ghostY,width:el.gridCanvas.width,height:el.gridCanvas.height};
      const ghostVisible=ghostState.pending&&ghostState.hoverLane===1&&emptyGhost!==startGhost&&beforeGhost!==afterGhost;
      if(!window.__keepGhost){pendingGimmick=null;hoverPos=null;draw();}
      selectType('flip');hoverPos=null;draw();
      const beforeFlipGhost=[...ctx.getImageData(0,0,el.gridCanvas.width,el.gridCanvas.height).data].reduce((a,b)=>a+b,0);
      click(ghostTick,2);
      const flipRect=el.gridCanvas.getBoundingClientRect();
      window.dispatchEvent(new MouseEvent('mousemove',{clientX:flipRect.left+laneToX(3)+LANE_W/2,clientY:flipRect.top+ghostY-el.scrollWrap.scrollTop}));
      draw();
      const afterFlipGhost=[...ctx.getImageData(0,0,el.gridCanvas.width,el.gridCanvas.height).data].reduce((a,b)=>a+b,0);
      const flipGhostState={type:pendingGimmick?.type,hoverLane:hoverPos?.lane,beforeFlipGhost,afterFlipGhost};
      const flipGhostVisible=flipGhostState.type==='flip'&&flipGhostState.hoverLane===3&&beforeFlipGhost!==afterFlipGhost;
      if(!window.__keepGhost){pendingGimmick=null;hoverPos=null;draw();}
      return {pair,flip,conflict,illegal,version:exported.version,count:exported.notes.length,slots,
        uiPair,uiFlip,ghostVisible,flipGhostVisible,ghostState,flipGhostState,
        pairCount:exported.notes.filter(n=>n.type==='pair_swap').length,
        flipSteps:exported.notes.find(n=>n.type==='flip')?.steps};
    })()`);
    assert.equal(result.pair,true);assert.equal(result.flip,true);
    assert.equal(result.conflict,false);assert.equal(result.illegal,false);
    assert.equal(result.version,2);assert.equal(result.count,3);
    assert.equal(result.pairCount,2);assert.equal(result.flipSteps,2);
    assert.equal(result.uiPair,true,JSON.stringify(result));assert.equal(result.uiFlip,true,JSON.stringify(result));
    if(!process.env.SCREENSHOT_PATH)assert.equal(result.ghostVisible,true,JSON.stringify(result.ghostState));
    assert.equal(result.flipGhostVisible,true,JSON.stringify(result.flipGhostState));
    assert.equal(result.slots,'1,0,3,4,2,5');
    if(process.env.SCREENSHOT_PATH){
      await evalJs("document.getElementById('appDialogOverlay')?.classList.remove('open');draw();true");
      const shot=await new Promise(resolve=>{const next=++id;waiting.set(next,resolve);ws.send(JSON.stringify({id:next,method:'Page.captureScreenshot',params:{format:'png',captureBeyondViewport:false}}));});
      fs.writeFileSync(process.env.SCREENSHOT_PATH,Buffer.from(shot.result.data,'base64'));
    }
    const interaction=await evalJs(`(()=>{
      const flipNote=chart.notes.find(n=>n.type==='flip'&&n.tick===3840);
      isSwapVisualizeMode=false;rebuildLaneStates();const logicalRoute=flipDisplayRoute(flipNote);
      isSwapVisualizeMode=true;const physicalRoute=flipDisplayRoute(flipNote);isSwapVisualizeMode=false;
      const key=(type)=>window.dispatchEvent(new KeyboardEvent(type,{key:'Shift',bubbles:true}));
      const checked=()=>el.preserveVisualToggle.checked;
      selectType('pair_swap');key('keydown');const pairHeld=checked();
      selectType('flip');const flipHeld=checked();
      selectType('scramble');const scrambleHeld=checked();
      selectType('tap');const tapHeld=checked();
      selectType('pair_swap');key('keyup');const released=checked();
      el.preserveVisualToggle.checked=true;el.preserveVisualToggle.dispatchEvent(new Event('change'));
      key('keydown');key('keyup');const pinned=checked();
      el.preserveVisualToggle.checked=false;el.preserveVisualToggle.dispatchEvent(new Event('change'));
      el.modeButtons.find(b=>b.dataset.mode==='select').click();key('keydown');const selectHeld=checked();key('keyup');
      el.modeButtons.find(b=>b.dataset.mode==='place').click();
      selectType('scramble');hoverPos={lane:2,snappedTick:4320};draw();
      const scrambleGhost=[...ctx.getImageData(0,0,el.gridCanvas.width,el.gridCanvas.height).data].reduce((a,b)=>a+b,0);
      hoverPos=null;draw();
      const withoutScrambleGhost=[...ctx.getImageData(0,0,el.gridCanvas.width,el.gridCanvas.height).data].reduce((a,b)=>a+b,0);
      return {logicalRoute,physicalRoute,pairHeld,flipHeld,scrambleHeld,tapHeld,released,pinned,selectHeld,scrambleGhostVisible:scrambleGhost!==withoutScrambleGhost};
    })()`);
    assert.deepEqual([interaction.logicalRoute.fromDisplay,interaction.logicalRoute.toDisplay],[2,4]);
    assert.deepEqual([interaction.physicalRoute.fromDisplay,interaction.physicalRoute.toDisplay],[4,3]);
    assert.deepEqual([interaction.pairHeld,interaction.flipHeld,interaction.scrambleHeld,interaction.tapHeld,interaction.released,interaction.pinned,interaction.selectHeld,interaction.scrambleGhostVisible],[true,true,true,false,false,true,false,true],JSON.stringify(interaction));
    const pasteMetadata=await evalJs(`(()=>{
      drag={mode:'paste',snapTick:4800,lane:1,sourceAnchorLane:1,flipped:false,items:[
        {type:'tap',visualLane:1,dTick:0,dVisualLane:0,size:1,mutatorData:{tag:'retained'}}
      ]};
      commitPaste();
      return chart.notes.find(n=>n.tick===4800&&n.type==='tap')?.mutatorData?.tag;
    })()`);
    assert.equal(pasteMetadata,'retained');
    {
      await evalJs(`(async()=>{
        while(appDialogState.active){
          finishAppDialog(false);
          await Promise.resolve();
        }
        void loadChart({version:1,metadata:{charter:'QA',difficulty:{level:1},laneCount:7,resolution:960,audio:{offset:0}},
          timing:{bpms:[{tick:0,bpm:120}],scrolls:[],timeSignatures:[],stops:[]},events:[],
          notes:[{id:1,tick:960,lane:2,type:'tap',size:1}]},'legacy.json');
      })()`);
      assert.equal(await evalJs("document.getElementById('appDialogTitle').textContent"),'旧譜面');
      await evalJs("document.getElementById('appDialogAccept').click()",true);
      const oldUrl=origin+'/old-editor/index.html';
      let old, targets;
      for(let i=0;i<50;i++){
        targets=await(await fetch(`http://127.0.0.1:${p}/json/list`)).json();
        old=targets.find(x=>x.url===oldUrl);
        if(old)break;
        await pause(100);
      }
      assert.ok(old,old?undefined:`Legacy browser window did not open. Targets: ${targets.map(x=>x.url).join(', ')}. Dialog: ${await evalJs("document.getElementById('appDialogMessage').textContent")}`);
      const other=new WebSocket(old.webSocketDebuggerUrl);await new Promise((r,j)=>{other.onopen=r;other.onerror=j;});
      let oldId=0;const oldWaiting=new Map();
      other.onmessage=e=>{const v=JSON.parse(e.data);if(oldWaiting.has(v.id)){oldWaiting.get(v.id)(v);oldWaiting.delete(v.id);}};
      const oldEval=expr=>new Promise((resolve,reject)=>{const next=++oldId;oldWaiting.set(next,v=>v.result?.exceptionDetails?reject(new Error(v.result.exceptionDetails.text)):resolve(v.result?.result?.value));other.send(JSON.stringify({id:next,method:'Runtime.evaluate',params:{expression:expr,returnByValue:true,awaitPromise:true}}));});
      let loaded=false;for(let i=0;i<30;i++){loaded=await oldEval('typeof chart!=="undefined" && chart?.version===1 && chart.notes?.length===1');if(loaded)break;await pause(100);}
      assert.equal(loaded,true,'legacy chart was not delivered');
      await oldEval("selectedIds.add(1); [...document.querySelectorAll('button')].find(b=>b.textContent==='選択を新エディタへコピー').click()");
      let received=false;for(let i=0;i<30;i++){received=await evalJs('clipboard?.length===1 && clipboard[0].type==="tap"');if(received)break;await pause(100);}
      assert.equal(received,true,'selection was not returned to new editor');
      await evalJs("window.open('', 'noteeditor-old').close(); finishAppDialog(true);");
      other.close();
      console.log('Legacy chart popup and selection transfer passed');
    }
    if(process.env.HIGH_FIXTURE==='1'){
      const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/high.json'),'utf8'));
      await evalJs(`loadChart(${JSON.stringify(fixture)},'high.json')`);
      const high=await evalJs(`(()=>{
        draw();const before=exportIssues();
        const tick=Math.max(...chart.notes.map(n=>n.endTick||n.tick))+1920;
        const pair=placePair(tick,0,1,false),flip=placeFlip(tick,2,'right',1,false);
        const after=exportIssues(),saved=JSON.parse(chartExportJson());
        return {version:chart.version,notes:chart.notes.length,before:before.length,after:after.length,pair,flip,
          savedVersion:saved.version,savedNotes:saved.notes.length};
      })()`);
      assert.equal(high.version,2);assert.equal(high.notes,1623);
      assert.equal(high.before,0);assert.equal(high.after,0);
      assert.equal(high.pair,true);assert.equal(high.flip,true);
      assert.equal(high.savedVersion,2);assert.equal(high.savedNotes,1623);
      process.stdout.write('high.json loaded, rendered, and accepted Pair/Flip; no save-blocking issues\n');
    }
    if(process.env.HIGH_ORIGINAL==='1'){
      const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/high.original.json'),'utf8'));
      await evalJs(`loadChart(${JSON.stringify(fixture)},'high.original.json')`);
      const original=await evalJs(`(()=>{
        const before=exportIssues().length,tick=Math.max(...chart.notes.map(n=>n.endTick||n.tick))+1920;
        const pair=placePair(tick,0,1,false),flip=placeFlip(tick,2,'right',1,false);
        return {before,after:exportIssues().length,pair,flip};
      })()`);
      assert.equal(original.before,16);assert.equal(original.after,16);
      assert.equal(original.pair,true);assert.equal(original.flip,true);
      process.stdout.write('original high.json accepted new Pair/Flip despite unrelated existing issues\n');
    }
    const legacySave=await evalJs(`(async()=>{
      document.getElementById('btnNewLegacy').click();
      chart.metadata.charter='QA';
      placeNote('shift',960,1);
      placeNote('scramble',1920,6);
      let saved,path;
      packageContext={packageKey:'smoke-test',songdata:{format_version:3},rootHandle:{
        async getDirectoryHandle(directory){
          return {async getFileHandle(file){
            path=directory+'/'+file;
            return {async createWritable(){
              createNewChart();
              return {async write(json){saved=JSON.parse(json);},async close(){}};
            }};
          }};
        }
      }};
      await exportChart();
      return {saved,path,currentFormat:chart.format,filename};
    })()`);
    assert.equal(legacySave.path,'charts/high.json');
    assert.equal(legacySave.saved.version,2);
    assert.deepEqual(legacySave.saved.notes.map(n=>n.type),['shift','scramble']);
    assert.equal(legacySave.currentFormat,'re-inverse-2d');
    assert.equal(legacySave.filename,'new_chart.json');
    process.stdout.write('Pair/Flip browser smoke passed (including legacy MusicPackage write)\n');
  }finally{ws?.close();chrome.kill();web.close();if(path.resolve(profile).startsWith(path.resolve(os.tmpdir())+path.sep+'pair-flip-smoke-')){try{fs.rmSync(profile,{recursive:true,force:true});}catch{}}}
})().catch(e=>{console.error(e);process.exitCode=1;});
