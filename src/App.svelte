<script lang="ts">
  import {onMount,tick} from 'svelte';
  import EditorCanvas from './ui/EditorCanvas.svelte';
  import ScrollPanel from './ui/ScrollPanel.svelte';
  import FallingPreview from './ui/FallingPreview.svelte';
  import SelectionPanel from './ui/SelectionPanel.svelte';
  import MetadataPanel from './ui/MetadataPanel.svelte';
  import ValidationPanel from './ui/ValidationPanel.svelte';
  import CommandPalette from './ui/CommandPalette.svelte';
  import ShortcutSettings from './ui/ShortcutSettings.svelte';
  import HistoryPanel from './ui/HistoryPanel.svelte';
  import {commandSpecs,defaultBindings,readBindings,writeBindings,storageKey,chord,commandForKey,keyLabel,type Bindings,type AppCommand} from './editor/commands';
  import {SongProject} from './editor/project';
  import {readPackageFiles,readPackageZip,exportPackage,droppedPackageFiles,type PackageFile,type OpenedPackage} from './storage/packages';
  import {EditorDocument} from './editor/document';
  import {AudioPlayer} from './audio/player';
  import {Autosave,type Snapshot,type AudioAsset} from './storage/autosave';
  import {ChartError,importJson,importMcz,validateChart,validateSongDocuments,validCalibration,gridOffsetTicks,setGridOffsetTicks,type NoteKind,type Issue,type PackageIssue} from './core';
  const base=import.meta.env.BASE_URL;
  let bindings=$state<Bindings>(defaultBindings()),stretchFactor=$state(.5);
  let contextCommands=$state.raw<AppCommand[]>([]);
  const hint=(id:string)=>bindings[id]?.map(keyLabel).join(' / ')??'';
  let appCommands=$derived.by(()=>{revision;packageVersion;viewMode;ready;busy;bindings;playing;issues;return makeCommands();});
  function saveBindings(next:Bindings){bindings=next;try{localStorage.setItem(storageKey,writeBindings(next));message('ショートカットを保存しました。');}catch{message('このブラウザではショートカットを保存できません。');}}
  function stopPlayback(){player.stop();doc.cursorTick=0;bottomTick=-480;frame();revision++;}
  function togglePreview(){if(doc.floating)doc.cancelPaste();if(viewMode==='edit'&&validateChart(doc.chart,{allowEmptyNotes:true}).some(i=>i.severity==='error')){message('検証エラーを修正してから落下プレビューを開いてください。');return;}viewMode=viewMode==='edit'?'preview':'edit';}
  function makeCommands():AppCommand[]{
    const edit=viewMode==='edit',available=ready&&!busy,selection=doc.selection.size>0||!!doc.floating;
    const actions:Record<string,()=>unknown>={
      new:newDocument,open:()=>chartInput.click(),openPackage:()=>{expectedManifest=undefined;modal='package-open';},audio:()=>audioInput.click(),export:download,exportPackage:packageDownload,
      close:()=>guarded(()=>{loadDocument(new EditorDocument());player.stop();player.buffer=undefined;player.waveform=undefined;audioName='';audioDuration=0;pendingAudio=undefined;void autosave.discard().then(()=>persist());}),
      play:toggle,stop:stopPlayback,seekBack:()=>seek(Math.max(0,doc.cursorTick-snap)),seekForward:()=>seek(doc.cursorTick+snap),beat:()=>{beatTick=!beatTick;player.beatTick=beatTick;},noteSound:()=>{noteTick=!noteTick;player.noteTick=noteTick;},
      select:()=>tool='select',pen:()=>tool='pen',erase:()=>tool='erase',
      ...Object.fromEntries((['tap','trace','hold','swap'] as NoteKind[]).map(value=>[value,()=>{kind=value;tool='pen';}])),
      undo:()=>command(()=>doc.undo()),redo:()=>command(()=>doc.redo()),copy:()=>command(()=>doc.copy()),paste:()=>{doc.beginPaste();revision++;},stretch:()=>{stretchFactor=.5;modal='stretch';},mirror:()=>{if(doc.floating){doc.flipPaste();revision++;}else command(()=>doc.mirror());},delete:()=>command(()=>doc.deleteSelection()),all:()=>command(()=>doc.select(doc.chart.notes.map(n=>n.id))),
      up:()=>command(()=>doc.moveSelection(snap)),down:()=>command(()=>doc.moveSelection(-snap)),left:()=>edit?command(()=>doc.moveSelection(0,-1)):seek(Math.max(0,doc.cursorTick-snap)),right:()=>edit?command(()=>doc.moveSelection(0,1)):seek(doc.cursorTick+snap),tickUp:()=>command(()=>doc.moveSelection(1)),tickDown:()=>command(()=>doc.moveSelection(-1)),
      preview:togglePreview,properties:()=>panel='notes',timing:()=>panel='timing',history:()=>panel='history',zoomIn:()=>scale=Math.min(.7,scale*1.25),zoomOut:()=>scale=Math.max(.025,scale/1.25),palette:openPalette,shortcuts:()=>modal='shortcuts'
    };
    const editOnly=new Set(['select','pen','erase','tap','trace','hold','swap','undo','redo','copy','paste','stretch','mirror','delete','all','up','down','tickUp','tickDown']);
    const result=commandSpecs.map(c=>({id:c.id,label:c.label,group:c.group,keys:bindings[c.id]??[],run:actions[c.id],enabled:available&&(!editOnly.has(c.id)||edit)&&
      (!['undo','redo'].includes(c.id)||(c.id==='undo'?doc.canUndo:doc.canRedo))&&(!['copy','mirror','delete','up','down','tickUp','tickDown'].includes(c.id)||selection)&&
      (!['paste','stretch'].includes(c.id)||doc.hasClipboard)&&(c.id!=='audio'||!project)&&(c.id!=='exportPackage'||!!project)&&(c.id!=='play'||!!player.buffer)&&(!['left','right'].includes(c.id)||!edit||selection)}));
    const add=(id:string,label:string,group:string,run:()=>unknown,enabled=available)=>result.push({id,label,group,keys:[],run,enabled});
    for(const value of [.25,.5,.75,1])add('rate-'+value,'再生速度 '+value*100+'%','再生',()=>speed(value));
    for(const value of [960,480,320,240,160,120,80,60,1])add('snap-'+value,'スナップ '+(value===1?'1 Tick':'1/'+3840/value),'表示',()=>snap=value);
    if(project)for(const [index,c]of project.manifest.charts.entries())add('chart-'+index,c.difficulty.toUpperCase()+' 譜面へ切替','難易度',()=>switchChart(index));
    issues.forEach((issue,index)=>add('issue-'+index,(issue.tick===null?'譜面全体':'Tick '+issue.tick)+' / '+issue.message,'検証ジャンプ',()=>jumpIssue(issue)));
    return result;
  }
  function runCommand(id:string){const item=appCommands.find(c=>c.id===id)??contextCommands.find(c=>c.id===id);if(item?.enabled)void item.run();}
  function openPalette(){
    contextCommands=[];
    // Parameterized operations remain their existing controls; palette entries focus or invoke them.
    for(const [index,element]of [...document.querySelectorAll<HTMLElement>('.panel-body input,.panel-body select,.panel-body button,.validation-heading button,#playback-offset')].entries()){
      if(element.closest('[disabled]')||element.hasAttribute('disabled')||['copy','paste','mirror','delete','stretch-paste'].includes(element.id))continue;
      const label=element.getAttribute('aria-label')||(element as HTMLInputElement).labels?.[0]?.textContent||element.closest('label')?.textContent||element.textContent||element.id;
      if(!label?.trim())continue;
      contextCommands.push({id:'control-'+index,label:label.trim().replace(/\s+/g,' '),group:'現在のパネル',keys:[],enabled:true,run:async()=>{await tick();element.scrollIntoView({block:'nearest'});element.focus();if(element instanceof HTMLButtonElement)element.click();}});
    }
    modal='palette';
  }
  async function paletteRun(id:string){modal='';await tick();runCommand(id);}
  function stretchPaste(){if(doc.beginPaste(stretchFactor)){modal='';revision++;}else message(doc.status);}

  let doc=$state.raw(new EditorDocument());
  const player=new AudioPlayer(),autosave=new Autosave();
  let project=$state.raw<SongProject|undefined>(),packageFiles=$state.raw<PackageFile[]>([]);
  let readIssues=$state<(PackageIssue&{external?:boolean})[]>([]),issueSource=$state(''),calibration=$state(0);
  let expectedManifest:string|undefined,pendingPackageFiles:PackageFile[]|null|undefined;
  let folderInput:HTMLInputElement,packageInput:HTMLInputElement;
  let packageVersion=$state(0);
  let canvasWrap:HTMLDivElement;
  let packageUi=$derived.by(()=>{revision;packageVersion;return project?{manifest:{...project.manifest,charts:project.manifest.charts.map(c=>({...c}))},active:project.active,dirty:project.documents.map(d=>d.dirty)}:undefined;});
  let scrollFocus=$state<number|undefined>();
  async function selectScroll(index:number){panel='timing';scrollFocus=index;await tick();const input=document.querySelector<HTMLInputElement>('[data-scroll-index="'+index+'"] input');input?.scrollIntoView({block:'center'});input?.focus();}
  let viewMode=$state<'edit'|'preview'>('edit'),plotHeight=$state(700);
  let revision=$state(0),tool=$state('select'),kind=$state<NoteKind>('tap'),snap=$state(240);
  let scale=$state(.13),bottomTick=$state(-480),position=$state(0),playing=$state(false),audioName=$state(''),audioDuration=$state(0);
  let rate=$state(1),beatTick=$state(false),noteTick=$state(false),ready=$state(false),busy=$state(false);
  let saveState=$state('自動保存を準備中'),panel=$state('notes'),modal=$state('');
  let exportIssues=$state<Issue[]>([]),recovery=$state.raw<Awaited<ReturnType<Autosave['read']>>|undefined>();
  let pendingAction=()=>{},pendingAudio:AudioAsset|undefined,openedFile:File|undefined,convertDuration=$state(180);
  let chartInput:HTMLInputElement,audioInput:HTMLInputElement,dialog:HTMLDialogElement;
  let bpmTick=$state(0),bpmValue=$state(120),scrollTick=$state(0),scrollValue=$state(1);
  let lastChart:EditorDocument['chart']|undefined; let closing=false,saveGeneration=0;
  let chart=$derived.by(()=>{revision;return doc.chart;});
  let ui=$derived.by(()=>{revision;return {selected:doc.selectedNotes,dirty:project?.dirty??doc.dirty,undo:doc.canUndo,redo:doc.canRedo,status:doc.status,fileName:doc.fileName};});
  let issues=$derived.by(()=>{
    revision;packageVersion;
    const options={snapTicks:snap,...(project&&audioDuration>0?{audioDurationSeconds:audioDuration}:{})};
    const live=project?validateSongDocuments(project.manifest,project.documents.map(d=>d.chart),new Set(packageFiles.map(f=>f.path)),options):validateChart(chart,options);
    return [...readIssues,...live];
  });
  let cursor=$derived.by(()=>{position;revision;return doc.cursorTick;});
  let bpm=$derived.by(()=>{position;revision;let value=chart.bpms[0]?.bpm??120;for(const p of chart.bpms.toSorted((a,b)=>a.tick-b.tick)){if(p.tick>doc.cursorTick)break;value=p.bpm;}return value;});
  const clock=(seconds:number)=>{const s=Math.max(0,seconds);return Math.floor(s/60)+':'+(s%60).toFixed(3).padStart(6,'0');};
  function snapshot():Snapshot{return {version:1,chart:doc.chart,fileName:doc.fileName,dirty:project?.dirty??doc.dirty,cursorTick:doc.cursorTick,scale,bottomTick,at:Date.now(),...(project?{project:project.snapshot()}:{})};}
  function persist(){
    if(!ready||closing)return;
    const value=snapshot(),audio=pendingAudio,assets=pendingPackageFiles,generation=++saveGeneration;
    saveState='自動保存中';
    autosave.save(value,audio,assets).then(()=>{if(pendingAudio===audio)pendingAudio=undefined;if(pendingPackageFiles===assets)pendingPackageFiles=undefined;if(generation===saveGeneration)saveState='自動保存済み';}).catch(error=>{saveState='自動保存できません';doc.status=String(error)+'。JSONを書き出して保管してください。';revision++;});
  }
  function changed(){
    if(lastChart!==doc.chart){lastChart=doc.chart;player.configure(doc.chart);}
    revision++;persist();
  }
  function command(action:()=>unknown){if(busy)return;if(viewMode==='preview'){message('編集ビューに戻って操作してください。');return;}action();changed();}
  function frameRange(start:number,end:number){if(Number.isFinite(start)&&Number.isFinite(end)&&end>start){bottomTick=start;scale=Math.min(1.5,Math.max(.025,plotHeight/(end-start)));}}
  function view(bottom:number,zoom:number){bottomTick=bottom;scale=zoom;}
  function frame(){position=player.position;playing=player.playing;audioDuration=player.duration;if(viewMode==='preview')bottomTick=Math.max(-960,doc.cursorTick-plotHeight*.15/scale);}
  function message(text:string){doc.status=text;revision++;}
  async function toggle(){try{if(player.playing)player.pause();else {if(viewMode==='preview'&&player.buffer){const time=doc.timeline.audioTimeForTick(doc.cursorTick,doc.chart.audioOffsetMs??0);if(time>=player.duration)throw new Error('カーソルは音源の終端以降です。位置を戻して再生してください。');await player.seek(time,true);}await player.play();}frame();}catch(e){message(String(e));}}
  async function seek(tick:number,commit=true){
    doc.cursorTick=Math.max(0,Math.round(tick));
    if(player.buffer)await player.seek(doc.timeline.audioTimeForTick(doc.cursorTick,doc.chart.audioOffsetMs??0),viewMode==='preview');
    frame();revision++;if(commit)persist();
  }
  function centerTick(value:number){const height=canvasWrap?.querySelector('canvas')?.getBoundingClientRect().height??plotHeight+32;bottomTick=value-Math.max(1,height-32)/(2*scale);}
  async function jumpIssue(issue:PackageIssue&{external?:boolean}){
    player.pause();
    if(!issue.external&&project&&issue.chartIndex!==undefined)await switchChart(issue.chartIndex);
    if(issue.tick!==null){viewMode='edit';await tick();await seek(issue.tick);centerTick(issue.tick);}
    if(!issue.external&&issue.noteId!==undefined&&doc.chart.notes.some(n=>n.id===issue.noteId))doc.selectPair(issue.noteId);
    revision++;
  }
  async function speed(value:number){try{await player.setRate(value);rate=value;frame();}catch(e){message(String(e));}}
  function guarded(action:()=>void){if(project?.dirty??doc.dirty){pendingAction=action;modal='discard';}else action();}
  function newDocument(){guarded(()=>loadDocument(new EditorDocument(EditorDocument.blank(player.duration||180))));}
  function loadDocument(next:EditorDocument){
    player.stop();project=undefined;packageFiles=[];pendingPackageFiles=null;packageVersion++;
    readIssues=[];issueSource='';doc=next;lastChart=doc.chart;player.configure(doc.chart);bottomTick=-480;changed();
  }
  async function readChart(file:File,duration?:number){
    busy=true;
    try{
      if(file.name.toLowerCase()==='manifest.json'){expectedManifest=await file.text();modal='package-folder';return;}
      const native=!file.name.toLowerCase().endsWith('.mcz')?JSON.parse(await file.text()):null;
      if(native?.format!=='re-inverse-2d'&&duration===undefined&&!player.buffer){openedFile=file;convertDuration=180;modal='convert';return;}
      const result=file.name.toLowerCase().endsWith('.mcz')
        ?await importMcz(await file.arrayBuffer(),{durationSeconds:duration??player.duration})
        :{chart:importJson(await file.text(),{durationSeconds:duration??player.duration}),warnings:[]};
      const next=new EditorDocument(result.chart);next.fileName=file.name.replace(/\.(mcz|mc)$/i,'.json');
      const converted=native?.format!=='re-inverse-2d';
      loadDocument(next);
      message(converted?'旧形式から2D形式へ変換しました。BPM・オフセット・レベルを確認してください。':'譜面を開きました。');
    }catch(e){showError(e,file.name);}
    finally{busy=false;}
  }
  async function openChart(event:Event){
    const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;openedFile=file;
    guarded(()=>{void readChart(file);});
  }
  async function loadAudio(file:Blob,name:string){
    busy=true;try{await player.load(file,name);audioName=name;audioDuration=player.duration;pendingAudio={name,blob:file};player.configure(doc.chart);changed();message('音声と波形を読み込みました。');}
    catch(e){message('音声を開けませんでした: '+String(e));}finally{busy=false;}
  }
  async function openAudio(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(file&&!project)await loadAudio(file,file.name);}
  function showError(error:unknown,source=''){
    exportIssues=error instanceof ChartError?error.issues:[{severity:'error',type:'operation',tick:null,message:error instanceof Error?error.message:String(error)}];
    if(source){readIssues=exportIssues.map(i=>({...i,external:true}));issueSource=source;}modal='errors';
  }
  function download(){
    try{
      const blocks=issues.filter(i=>i.severity==='error');if(blocks.length)throw new ChartError(blocks);
      const json=doc.export(),url=URL.createObjectURL(new Blob([json],{type:'application/json'})),a=document.createElement('a');
      a.href=url;a.download=doc.fileName.endsWith('.json')?doc.fileName:doc.fileName+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      doc.markExported();doc.status='JSONを書き出しました。';changed();
    }catch(e){showError(e);}
  }
  function editProperty(field:string,value:number){
    const selected=doc.selectedNotes,first=selected[0];if(!first)return;
    if(selected.length>1){if(field==='tick')command(()=>doc.moveSelection(value-Math.min(...selected.map(n=>n.tick))));return;}
    command(()=>doc.editSelected(field==='tick'?value:first.tick,field==='lane'?value:first.lane,field==='endTick'?value:first.endTick));
  }
  function propertyInput(event:Event,field:string){
    const input=event.target as HTMLInputElement;editProperty(field,Number(input.value));
    const selected=doc.selectedNotes,first=selected[0];
    if(first)input.value=String(field==='tick'?Math.min(...selected.map(n=>n.tick)):field==='lane'?first.lane:first.endTick);
  }
  function pairInput(event:Event,field:string){
    const input=event.target as HTMLInputElement,first=doc.selectedNotes[0];if(!first)return;
    const pair=doc.chart.notes.filter(n=>n.type==='swap'&&n.pair===first.pair).toSorted((a,b)=>a.id-b.id);if(pair.length!==2)return;
    const value=Number(input.value);command(()=>doc.editSwapPair(field==='tick'?value:pair[0].tick,field==='first'?value:pair[0].lane,field==='second'?value:pair[1].lane));
    const after=doc.chart.notes.find(n=>n.id===(field==='second'?pair[1].id:pair[0].id))!;
    input.value=String(field==='tick'?after.tick:after.lane);
  }
  function metaInput(event:Event,key:string){
    const input=event.target as HTMLInputElement,value=input.value;
    command(()=>doc.execute('譜面情報を変更',c=>{
      if(key==='gridOffsetTicks')setGridOffsetTicks(c,Number(value));
      else if(key==='level'){if(value.trim()==='')delete c.level;else c.level=Number(value);}
      else if(key==='title'){if(value==='')delete c.title;else c.title=value;}
      else if(key==='audioOffsetMs')c.audioOffsetMs=Number(value);
      else if(key==='durationSeconds')c.durationSeconds=Number(value);
    }));
    input.value=String(key==='gridOffsetTicks'?gridOffsetTicks(doc.chart):(doc.chart as unknown as Record<string,unknown>)[key]??'');
  }
  function manifestInput(event:Event,key:'title'|'artist'){if(!project)return;project.manifest[key]=(event.target as HTMLInputElement).value;packageVersion++;changed();}
  function setCalibration(event:Event){
    const input=event.target as HTMLInputElement,value=Number(input.value);
    if(!validCalibration(value)||!input.value.trim()){input.value=String(calibration);message('発音補正は±1000msの有限数で指定してください。');return;}
    calibration=value;player.setCalibration(value);
    try{localStorage.setItem('NoteEditor.clickCalibrationMs',String(value));message('拍音・ノーツ音の発音補正を保存しました。');}catch{message('このブラウザでは発音補正を保存できません。');}
  }
  async function switchChart(index:number){
    if(!project||index===project.active||index<0||index>=project.documents.length)return;
    if(doc.floating)doc.cancelPaste();
    const tick=doc.cursorTick,resume=player.playing;player.pause();project.active=index;doc=project.document;
    const maxTick=doc.timeline.toTick(doc.chart.durationSeconds);doc.cursorTick=Math.min(Math.max(0,tick),maxTick);
    lastChart=doc.chart;player.configure(doc.chart);
    if(player.buffer){await player.seek(doc.timeline.audioTimeForTick(doc.cursorTick,doc.chart.audioOffsetMs??0),true);if(resume&&player.position<player.duration)await player.play();}
    centerTick(doc.cursorTick);packageVersion++;frame();changed();
  }
  function saveBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function acceptPackage(opened:OpenedPackage){
    const source=opened.files.find(f=>f.path===opened.manifest.audio)!;
    await player.load(source.blob,opened.manifest.audio);
    project=new SongProject(opened.manifest,opened.charts);doc=project.document;packageFiles=opened.files;packageVersion++;
    pendingPackageFiles=opened.files;pendingAudio={name:opened.manifest.audio,blob:source.blob};
    audioName=opened.manifest.audio;audioDuration=player.duration;expectedManifest=undefined;
    lastChart=doc.chart;player.configure(doc.chart);readIssues=[];issueSource='';bottomTick=-480;modal='';changed();message('曲パッケージを開きました。');
  }
  async function loadPackage(files:PackageFile[]|Blob){
    busy=true;try{await acceptPackage(files instanceof Blob?await readPackageZip(files):await readPackageFiles(files,expectedManifest));}
    catch(e){showError(e,'曲パッケージ');}finally{busy=false;}
  }
  function folderChanged(event:Event){
    const input=event.target as HTMLInputElement,files=[...(input.files??[])].map(blob=>({path:blob.webkitRelativePath||blob.name,blob}));input.value='';
    if(files.length)guarded(()=>{void loadPackage(files);});
  }
  async function packageChanged(event:Event){
    const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;
    openedFile=file;
    if(file.name.toLowerCase()==='manifest.json'){expectedManifest=await file.text();modal='package-folder';return;}
    guarded(()=>{void loadPackage(file);});
  }
  async function packageDownload(){
    if(!project)return;busy=true;
    try{const blocks=issues.filter(i=>i.severity==='error');if(blocks.length)throw new ChartError(blocks);saveBlob(await exportPackage(project,packageFiles),project.manifest.id+'.zip');project.markExported();changed();message('曲パッケージを書き出しました。');}
    catch(e){showError(e);}finally{busy=false;}
  }
  async function drop(event:DragEvent){
    if(!event.dataTransfer||busy||!ready)return;event.preventDefault();
    try{
      // Capture entries before leaving the drop event's data-store access window.
      const files=await droppedPackageFiles(event.dataTransfer);
      if(files.length===1&&files[0].path.split('/').at(-1)==='manifest.json'){openedFile=files[0].blob as File;expectedManifest=await files[0].blob.text();modal='package-folder';return;}
      if(files.length===1&&files[0].path.toLowerCase().endsWith('.zip'))guarded(()=>{void loadPackage(files[0].blob);});
      else if(files.some(f=>f.path==='manifest.json'||f.path.endsWith('/manifest.json')))guarded(()=>{void loadPackage(files);});
      else if(files.length===1&&files[0].blob instanceof File){const file=files[0].blob;guarded(()=>{void readChart(file);});}
      else message('manifest.jsonを含む曲フォルダー、ZIP、または譜面JSONをドロップしてください。');
    }catch(e){showError(e);}
  }
  function timing(kind:'bpms'|'scrolls',index:number,field:string,value:number){
    command(()=>doc.execute('タイミングを変更',c=>{(c[kind]![index] as unknown as Record<string,number>)[field]=value;}));
  }
  function timingInput(event:Event,kind:'bpms'|'scrolls',index:number,field:string,old:number){
    const input=event.target as HTMLInputElement;timing(kind,index,field,Number(input.value));
    const actual=(doc.chart[kind]![index] as unknown as Record<string,number>)[field];
    if(actual===old)input.value=String(old);
  }
  function removeTiming(kind:'bpms'|'scrolls',index:number){command(()=>doc.execute('タイミングを削除',c=>{c[kind]!.splice(index,1);}));}
  function addTiming(kind:'bpms'|'scrolls'){
    command(()=>doc.execute('タイミングを追加',c=>{
      if(kind==='bpms')c.bpms.push({tick:bpmTick,bpm:bpmValue});
      else (c.scrolls??=[]).push({tick:scrollTick,speed:scrollValue});
    }));
  }
  async function restore(){
    if(!recovery?.snapshot)return;
    try{
      const saved=recovery.snapshot;
      const issues=validateChart(saved.chart,{allowEmptyNotes:true}).filter(i=>i.severity==='error');
      if(issues.length&&!EditorDocument.recoverable(saved.chart))throw new ChartError(issues);
      project=saved.project?SongProject.restore(saved.project):undefined;
      packageFiles=project?(recovery.packageFiles??[]):[];packageVersion++;
      if(project&&!packageFiles.length)throw new Error('曲の復旧用ファイルが見つかりません。保存したZIPを開いてください。');
      doc=project?project.document:new EditorDocument(saved.chart);doc.fileName=saved.fileName;if(!project)doc.restoreDirty(saved.dirty);
      doc.cursorTick=Number.isFinite(saved.cursorTick)?Math.max(0,saved.cursorTick):0;
      scale=Number.isFinite(saved.scale)&&saved.scale>=.025&&saved.scale<=1.5?saved.scale:.13;
      bottomTick=Number.isFinite(saved.bottomTick)?saved.bottomTick:-480;
      if(recovery.audio){await player.load(recovery.audio.blob,recovery.audio.name);audioName=recovery.audio.name;audioDuration=player.duration;if(viewMode==='preview')bottomTick=Math.max(-960,doc.cursorTick-plotHeight*.15/scale);}
      player.configure(doc.chart);lastChart=doc.chart;modal='';message('未保存の作業を復旧しました。');
    }catch(e){showError(e);}
  }
  function keys(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||modal||!ready||busy)return;
    if(event.key==='Escape'&&doc.floating){event.preventDefault();doc.cancelPaste();revision++;return;}
    const key=chord(event);if(!key)return;const id=commandForKey(bindings,key);if(!id)return;
    const target=event.target,typing=target instanceof HTMLElement&&!!target.closest('input,textarea,select,[contenteditable="true"]');
    if(typing&&!['export','palette'].includes(id))return;
    const item=appCommands.find(c=>c.id===id);if(!item?.enabled)return;
    event.preventDefault();
    if(event.repeat&&!['up','down','left','right','tickUp','tickDown','seekBack','seekForward'].includes(id))return;
    if(id==='export'&&document.activeElement instanceof HTMLElement)document.activeElement.blur();
    runCommand(id);
  }
  function beforeUnload(event:BeforeUnloadEvent){if(project?.dirty??doc.dirty){persist();event.preventDefault();event.returnValue='';}}
  $effect(()=>{if(!dialog)return;if(modal&&!dialog.open)dialog.showModal();else if(!modal&&dialog.open)dialog.close();});
  onMount(()=>{
    try{bindings=readBindings(localStorage.getItem(storageKey));}catch{bindings=defaultBindings();}
    try{const value=Number(localStorage.getItem('NoteEditor.clickCalibrationMs')??0);calibration=validCalibration(value)?value:0;}catch{calibration=0;}
    player.setCalibration(calibration);player.configure(doc.chart);
    void (async()=>{
      try{await autosave.open();recovery=await autosave.read();if(recovery.snapshot?.dirty)modal='recover';saveState='自動保存を使用できます';}
      catch(e){saveState='自動保存を使用できません';message(String(e));}
      finally{ready=true;}
    })();
    return()=>{closing=true;void player.dispose();autosave.close();};
  });
</script>

<svelte:window onkeydown={keys} onbeforeunload={beforeUnload} ondragover={event=>{if(event.dataTransfer?.types.includes('Files'))event.preventDefault();}} ondrop={drop}/>
<svelte:document onvisibilitychange={()=>{if(document.visibilityState==='hidden'){player.pause();frame();persist();}}}/>

<div class="app" aria-busy={busy}>
  <header>
    <div class="identity"><h1>NoteEditor</h1><span>Re:Inverse</span></div>
    <nav aria-label="ファイル">
      <button onclick={()=>runCommand('new')} disabled={!ready||busy}>新規</button>
      <button id="open-chart" onclick={()=>runCommand('open')} disabled={!ready||busy}>譜面を開く</button>
      <button id="open-package" onclick={()=>runCommand('openPackage')} disabled={!ready||busy}>曲を開く</button>
      <button id="open-audio" onclick={()=>runCommand('audio')} disabled={!ready||busy||!!project} title={project?'曲パッケージの音源はmanifestから共有します。':'音声を開く'}>音声を開く</button>
      <button id="export" class="primary" onclick={()=>runCommand('export')} disabled={!ready||busy}>JSONを書き出す <kbd>{hint('export')}</kbd></button>
      {#if project}<button id="export-package" class="primary" onclick={()=>runCommand('exportPackage')} disabled={!ready||busy}>曲パッケージを書き出す</button>{/if}
    </nav>
    <span class="filename" title={ui.fileName}>{ui.dirty?'● ':''}{ui.fileName}</span>
    <button id="command-palette" class="header-action" onclick={()=>runCommand('palette')} title={hint('palette')}>コマンド</button>
    <button id="shortcut-settings" class="header-action" onclick={()=>runCommand('shortcuts')}>キー設定</button>
    <a href={base+'legacy/'}>旧エディタ</a>
    <input id="package-folder-file" bind:this={folderInput} type="file" webkitdirectory multiple onchange={folderChanged} hidden/>
    <input id="package-file" bind:this={packageInput} type="file" accept=".zip,.json" onchange={packageChanged} hidden/>
    <input id="chart-file" bind:this={chartInput} type="file" accept=".json,.mcz" onchange={openChart} hidden/>
    <input id="audio-file" bind:this={audioInput} type="file" accept="audio/*,.wav,.ogg,.mp3,.m4a,.flac" onchange={openAudio} hidden/>
  </header>
  <section class="transport" aria-label="再生操作">
    <div class="transport-actions">
      <button id="play" onclick={()=>runCommand('play')} disabled={!player.buffer||busy} aria-label={playing?'一時停止':'再生'}>{playing?'一時停止':'再生'} <kbd>{hint('play')}</kbd></button>
      <button id="stop" onclick={()=>runCommand('stop')}>停止</button>
    </div>
    <output id="time">{clock(position)}</output><span class="duration">/ {clock(audioDuration||chart.durationSeconds)}</span>
    <label>速度 <select id="playback-rate" value={String(rate)} onchange={event=>speed(Number(event.currentTarget.value))}><option value="0.25">25%</option><option value="0.5">50%</option><option value="0.75">75%</option><option value="1">100%</option></select></label>
    <span class="bpm">BPM <strong>{bpm}</strong></span>
    <label>スナップ <select id="snap" bind:value={snap}>{#each [960,480,320,240,160,120,80,60,1] as step}<option value={step}>{step===1?'1 tick':'1/'+(3840/step)}</option>{/each}</select></label>
    <label class="check"><input type="checkbox" bind:checked={beatTick} onchange={event=>{player.beatTick=event.currentTarget.checked;}}/>拍音</label>
    <label class="check"><input type="checkbox" bind:checked={noteTick} onchange={event=>{player.noteTick=event.currentTarget.checked;}}/>ノーツ音</label>
    <label title="＋で拍音・ノーツ音が遅くなります。音楽と譜面時刻は変わりません。">発音補正 <input id="playback-offset" type="number" min="-1000" max="1000" step="1" value={calibration} onchange={setCalibration}/> ms</label>
    <span class="audio-name" title={audioName}>{audioName||'音声未読込'}</span>
  </section>
  <main inert={busy}>
    <aside class="tools" aria-label="編集ツール" inert={viewMode==='preview'}>
      <h2>ツール</h2>
      {#each [['select','選択','V'],['pen','ペン','B'],['erase','消しゴム','E']] as [value,label,key]}
        <button data-tool={value} class:active={tool===value} aria-pressed={tool===value} onclick={()=>runCommand(value)}>{label}<kbd>{hint(value)}</kbd></button>
      {/each}
      <h2>ノーツ</h2>
      {#each (['tap','trace','hold','swap'] as NoteKind[]) as value,i}
        <button data-kind={value} class:active={kind===value&&tool==='pen'} aria-pressed={kind===value&&tool==='pen'} onclick={()=>runCommand(value)}><span class={'shape '+value}></span>{value[0].toUpperCase()+value.slice(1)}<kbd>{hint(value)}</kbd></button>
      {/each}
      <div class="tool-bottom">
        <button id="undo" onclick={()=>runCommand('undo')} disabled={!ui.undo}>元に戻す</button>
        <button id="redo" onclick={()=>runCommand('redo')} disabled={!ui.redo}>やり直す</button>
        <p>ホイールで移動<br/>Ctrl＋ホイールでズーム<br/>ルーラーでシーク</p>
      </div>
    </aside>
    <section class="workspace" class:package-workspace={!!project} aria-label="譜面">
      {#if project&&packageUi}<div class="difficulty-tabs" role="tablist" aria-label="難易度">
       {#each ['low','mid','high','sp'] as difficulty}
        {@const index=packageUi.manifest.charts.findIndex(c=>c.difficulty.toLowerCase()===difficulty)}
        <button role="tab" data-difficulty={difficulty} aria-selected={packageUi.active===index} disabled={index<0||busy} onclick={()=>switchChart(index)}>{difficulty.toUpperCase()}{index>=0&&packageUi.dirty[index]?' *':''}</button>
       {/each}
       <span class="package-caption">{packageUi.manifest.title}</span>
      </div>{/if}
      <div class="canvas-bar">
        <span>{viewMode==='edit'?'時間 ↑':'時間 ↓'}</span><button id="view-mode" onclick={()=>runCommand('preview')}>{viewMode==='edit'?'落下プレビュー':'編集ビューへ'}</button><span>{chart.notes.length.toLocaleString()} ノーツ</span><span>Tick <output id="cursor-tick">{Math.round(cursor)}</output></span>
        <label>ズーム <input id="zoom" type="range" min=".025" max=".7" step=".005" bind:value={scale}/></label>
      </div>
      {#if revision>=0&&doc.floating}<div id="paste-banner" role="status"><span title={doc.floating.error}>{doc.floating.error||'配置位置をクリック / Escで取消'}</span> <button id="flip-floating" onclick={()=>{doc.flipPaste();revision++;}}>左右反転{doc.floating.mirror?'：反転中':''}</button><button id="cancel-floating" onclick={()=>{doc.cancelPaste();revision++;}}>取消</button></div>{/if}
      <div class="canvas-wrap" bind:this={canvasWrap}>
        {#if viewMode==='edit'}
          <EditorCanvas document={doc} {player} {revision} {tool} {kind} {snap} {scale} {bottomTick} onedit={changed} onview={view} onseek={seek} onframe={frame} onheight={value=>plotHeight=value-32} onscroll={selectScroll}/>
        {:else}
          <FallingPreview document={doc} {player} {revision} onseek={seek} onframe={frame}/>
        {/if}
        {#if !chart.notes.length&&viewMode==='edit'}<div class="canvas-hint">ペンでTap／Traceを配置<br/>Holdはドラッグ、Swapは2つのレーンをクリック</div>{/if}
      </div>
    </section>
    <aside class="properties" aria-label="選択・譜面情報・検証">
      <div class="tabs"><button id="properties-tab" class:chosen={panel==='notes'} onclick={()=>runCommand('properties')}>プロパティ</button><button id="timing-tab" class:chosen={panel==='timing'} onclick={()=>runCommand('timing')}>タイミング</button><button id="history-tab" class:chosen={panel==='history'} onclick={()=>runCommand('history')}>履歴</button></div>
      <div class="selection-status" aria-label="選択情報"><span>選択 <output id="selection-count">{ui.selected.length}</output></span><span>Tick <output id="selection-range">{ui.selected.length?Math.min(...ui.selected.map(n=>n.tick))+' – '+Math.max(...ui.selected.map(n=>n.endTick??n.tick)):'—'}</output></span></div>
      <fieldset class="panel-body" disabled={viewMode==='preview'}>
      {#if panel==='history'}
        <HistoryPanel document={doc} {revision} onjump={index=>command(()=>doc.goToHistory(index))} readonly={viewMode==='preview'}/>
      {:else if panel==='notes'}
        <SelectionPanel document={doc} {revision} onrun={runCommand} {hint} onproperty={propertyInput} onpair={pairInput}/>
        <MetadataPanel {chart} manifest={packageUi?.manifest} onmeta={metaInput} onmanifest={manifestInput}/>
      {:else}
        <h2>BPM</h2>
        <table aria-label="BPMイベント"><thead><tr><th>Tick</th><th>BPM</th><th></th></tr></thead><tbody>
          {#each chart.bpms as row,i}<tr><td><input aria-label={'BPM '+i+' Tick'} type="number" value={row.tick} onchange={event=>timingInput(event,'bpms',i,'tick',row.tick)}/></td><td><input aria-label={'BPM '+i+' 値'} type="number" step=".1" value={row.bpm} onchange={event=>timingInput(event,'bpms',i,'bpm',row.bpm)}/></td><td><button aria-label={'BPM '+i+' を削除'} onclick={()=>removeTiming('bpms',i)}>×</button></td></tr>{/each}
        </tbody></table>
        <div class="add-row"><input id="bpm-tick" aria-label="追加BPMのTick" type="number" step="1" min="0" bind:value={bpmTick}/><input id="bpm-value" aria-label="追加BPMの値" type="number" step=".1" bind:value={bpmValue}/><button id="add-bpm" onclick={()=>addTiming('bpms')}>追加</button></div>
        <ScrollPanel focusedIndex={scrollFocus} document={doc} {revision} onchange={changed} windowStart={Math.max(0,bottomTick)} windowEnd={Math.max(1,bottomTick+plotHeight/scale)} {snap} onframeRange={frameRange} readonly={viewMode==='preview'}/>
      {/if}
      </fieldset>
      <ValidationPanel {issues} onjump={jumpIssue} onclear={()=>{readIssues=[];issueSource='';}} source={issueSource}/>
    </aside>
  </main>
  <footer><span id="status" role="status">{busy?'ファイルを解析中…':ui.status}</span><span id="autosave-status">{saveState}</span></footer>
</div>

<dialog class:palette-dialog={modal==='palette'} class:shortcuts-dialog={modal==='shortcuts'} aria-label={modal==='palette'?'コマンドパレット':modal==='shortcuts'?'ショートカット設定':'操作の確認'} bind:this={dialog} oncancel={event=>{if(modal==='recover')event.preventDefault();else modal='';}}>
  {#if modal==='palette'}
    <CommandPalette commands={[...appCommands,...contextCommands]} onrun={paletteRun}/>
    <div class="dialog-actions"><button onclick={()=>modal=''}>閉じる <kbd>Esc</kbd></button></div>
  {:else if modal==='shortcuts'}
    <ShortcutSettings {bindings} onchange={saveBindings}/>
    <div class="dialog-actions"><button id="close-shortcuts" class="primary" onclick={()=>modal=''}>閉じる</button></div>
  {:else if modal==='stretch'}
    <h2>時間伸縮して貼り付け</h2>
    <p>先頭ノーツをカーソルのTick {Math.round(cursor)} に合わせ、そこからの間隔を伸縮します。Hold終端とSwapペアを含みます。</p>
    <label>時間倍率<input id="stretch-factor" type="number" min="0.001" step="0.1" bind:value={stretchFactor}/></label>
    <p>0.5倍で間隔が半分、2倍で2倍になります。端数は最も近いTickへ丸めます。次にグリッド上で位置を決めてクリックしてください。不正な配置は確定しません。</p>
    <div class="dialog-actions"><button onclick={()=>modal=''}>キャンセル</button><button id="apply-stretch" class="primary" disabled={!Number.isFinite(stretchFactor)||stretchFactor<=0} onclick={stretchPaste}>配置位置を選ぶ</button></div>
  {:else if modal==='recover'}
    <h2>未保存の作業があります</h2><p>{recovery?.snapshot?.fileName}<br/>{new Date(recovery?.snapshot?.at??0).toLocaleString('ja-JP')}</p><p>前回の譜面・表示位置・音声を復旧しますか？</p>
    <div class="dialog-actions"><button id="discard-recovery" onclick={async()=>{await autosave.discard();modal='';message('前回の作業を破棄しました。');}}>破棄する</button><button id="restore" class="primary" onclick={restore}>復旧する</button></div>
  {:else if modal==='discard'}
    <h2>未書き出しの変更があります</h2><p>別の譜面を開くと、現在の編集内容を置き換えます。</p><div class="dialog-actions"><button onclick={()=>modal=''}>戻る</button><button id="confirm-discard" class="primary" onclick={()=>{modal='';pendingAction();}}>置き換える</button></div>
  {:else if modal==='convert'}
    <h2>旧形式の取り込み</h2><p>ノーツを削除・置換せず、対応する要素だけを変換します。変換できない要素があれば読み込みを止めます。</p><label>譜面長（秒）<input id="convert-duration" type="number" min=".1" step=".1" bind:value={convertDuration}/></label><p class="hint">音声を先に開いた場合は、その長さを使用します。</p><div class="dialog-actions"><button onclick={()=>modal=''}>戻る</button><button id="convert" class="primary" onclick={()=>{modal='';if(openedFile)void readChart(openedFile,convertDuration);}}>変換して開く</button></div>
  {:else if modal==='package-open'||modal==='package-folder'}
    <h2>{modal==='package-folder'?'曲フォルダーを選択':'曲パッケージを開く'}</h2>
    <p>{modal==='package-folder'?'manifest.json単体からは隣のファイルにアクセスできません。同じmanifest.jsonを含む曲フォルダーを選択してください。':'manifest.json・譜面・音源を含む曲フォルダー、または書き出したZIPを開きます。'}</p>
    <div class="dialog-actions"><button onclick={()=>modal=''}>戻る</button>{#if modal==='package-open'}<button id="choose-package-file" onclick={()=>{modal='';packageInput.click();}}>ZIP / manifest.json</button>{/if}<button id="choose-package-folder" class="primary" onclick={()=>{modal='';folderInput.click();}}>フォルダーを選択</button></div>
  {:else if modal==='errors'}
    <h2>処理を完了できませんでした</h2><p>以下の内容を確認してください。譜面は変更していません。</p><ul id="error-list">{#each exportIssues as issue}<li><strong>{issue.tick===null?'譜面全体':'Tick '+issue.tick}</strong><span>{issue.message}</span></li>{/each}</ul><div class="dialog-actions"><button class="primary" onclick={()=>modal=''}>閉じる</button></div>
  {/if}
</dialog>
