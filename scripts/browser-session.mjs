import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import net from 'node:net';
import {spawn} from 'node:child_process';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=async()=>{const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;};
export async function browserSession(name='Chrome') {
 const web=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(!pathname.startsWith('/NoteEditor/'))return res.writeHead(404).end();
  const relative=pathname.slice(12),root=path.resolve('dist'),file=path.resolve(root,relative.endsWith('/')?relative+'index.html':relative||'index.html');
  if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.ttf':'font/ttf'};
  try{res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
 });
 await new Promise(r=>web.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+web.address().port+'/NoteEditor/',port=await freePort(),bidi=name==='Zen';
 const exe=bidi?'C:/Program Files/Zen Browser/zen.exe':'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'note-m1-'));
 if(bidi)fs.writeFileSync(path.join(profile,'user.js'),'user_pref("media.autoplay.default",0);\nuser_pref("media.autoplay.block-webaudio",false);\nuser_pref("media.autoplay.blocking_policy",0);\n');
 const args=bidi?['--headless','--no-remote','--profile',profile,'--remote-debugging-port',String(port),'about:blank']:
 ['--headless=new','--mute-audio','--no-first-run','--disable-extensions','--autoplay-policy=no-user-gesture-required','--window-size=1600,1000','--force-device-scale-factor=1','--remote-debugging-port='+port,'--remote-allow-origins=*','--user-data-dir='+profile,base];
 const browser=spawn(exe,args,{windowsHide:true,stdio:['ignore','ignore','pipe']});
 let stderr='',ws,call,id=0;const pending=new Map(),errors=[];
 browser.stderr.on('data',d=>stderr+=d);
 async function close(){
  try{if(ws?.readyState===1)await call(bidi?'session.end':'Browser.close');}catch{}
  ws?.close();browser.kill();web.close();await wait(300);
  const resolved=path.resolve(profile);
  if(!resolved.startsWith(path.resolve(os.tmpdir())+path.sep+'note-m1-'))throw new Error('Unsafe profile cleanup');
  fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200});
 }
 try{
  let url;
  for(let i=0;i<100;i++){
   try{if(bidi){if(stderr.includes('WebDriver BiDi listening'))url='ws://127.0.0.1:'+port+'/session';}
   else url=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page')?.webSocketDebuggerUrl;}catch{}
   if(url)break;await wait(100);
  }
  if(!url)throw new Error('Browser remote endpoint unavailable: '+stderr.slice(-800));
  ws=new WebSocket(url);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  call=(method,params={})=>new Promise((resolve,reject)=>{
   const n=++id,t=setTimeout(()=>{pending.delete(n);reject(new Error(method+' timeout'));},20000);
   pending.set(n,v=>{clearTimeout(t);v.error?reject(new Error(JSON.stringify(v))):resolve(v.result);});ws.send(JSON.stringify({id:n,method,params}));
  });
  ws.onmessage=e=>{const v=JSON.parse(e.data);if(pending.has(v.id)){pending.get(v.id)(v);pending.delete(v.id);}else if(v.method==='Runtime.exceptionThrown')errors.push(v.params.exceptionDetails);else if(v.method==='Page.javascriptDialogOpening')void call('Page.handleJavaScriptDialog',{accept:true});};
  let context;
  if(bidi){await call('session.new',{capabilities:{}});context=(await call('browsingContext.getTree')).contexts[0].context;}
  else {await call('Runtime.enable');await call('Page.enable');}
  const evaluate=async expression=>{
   const wrapped='(async()=>JSON.stringify(await ('+expression+')))()';
   const r=await call(bidi?'script.evaluate':'Runtime.evaluate',bidi?{expression:wrapped,target:{context},awaitPromise:true,userActivation:true}:{expression:wrapped,awaitPromise:true,returnByValue:true,userGesture:true});
   if(r.type==='exception'||r.exceptionDetails)throw new Error(JSON.stringify(r));
   const value=r.result?.value;return value===undefined?undefined:JSON.parse(value);
  };
  const until=async(expression,timeout=10000)=>{
   const end=Date.now()+timeout;
   while(Date.now()<end){if(await evaluate(expression))return;await wait(40);}
   throw new Error('Condition timeout: '+expression+'; body='+(await evaluate('document.body.innerText')).slice(-1200));
  };
  const navigate=async(url=base)=>{await call(bidi?'browsingContext.navigate':'Page.navigate',bidi?{context,url,wait:'complete'}:{url});await wait(200);};
  const click=selector=>evaluate('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)throw new Error('+JSON.stringify('Missing '+selector)+');e.click();return true;})()');
  const set=async(selector,value)=>{
   await evaluate('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');e.value='+JSON.stringify(String(value))+';e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');await wait(40);
  };
  const upload=(selector,content,name,type='application/json')=>evaluate('(()=>{const input=document.querySelector('+JSON.stringify(selector)+'),d=new DataTransfer();d.items.add(new File(['+JSON.stringify(content)+'],'+JSON.stringify(name)+',{type:'+JSON.stringify(type)+'}));input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
  const key=(key,options={})=>evaluate('(()=>{const e=document.querySelector("canvas");e.focus();e.dispatchEvent(new KeyboardEvent("keydown",{key:'+JSON.stringify(key)+',code:'+JSON.stringify(key===' '?'Space':key)+',bubbles:true,cancelable:true,...'+JSON.stringify(options)+'}));return true;})()');
  const pointer=async(type,x,y,options={})=>{
   if(!bidi)return call('Input.dispatchMouseEvent',{type:type==='down'?'mousePressed':type==='up'?'mouseReleased':'mouseMoved',x,y,button:'left',buttons:type==='up'?0:1,clickCount:1,...options});
   const actions=[{type:'pointerMove',x:Math.round(x),y:Math.round(y),origin:'viewport',duration:0}];
   if(type==='down'||type==='up')actions.push({type:type==='down'?'pointerDown':'pointerUp',button:0});
   return call('input.performActions',{context,actions:[{type:'pointer',id:'editor-mouse',parameters:{pointerType:'mouse'},actions}]});
  };
  await navigate();await until('document.querySelector("#open-chart")&&!document.querySelector("#open-chart").disabled');
  return {base,evaluate,until,navigate,click,set,upload,key,pointer,call,errors,close,bidi,wait};
 }catch(e){await close();throw e;}
}
