import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import net from 'node:net';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const port=async()=>{const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const n=s.address().port;await new Promise(r=>s.close(r));return n;};
const web=http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(!pathname.startsWith('/NoteEditor/'))return res.writeHead(404).end();
 let relative=pathname.slice('/NoteEditor/'.length);
 if(!relative||relative.endsWith('/'))relative+='index.html';
 const root=path.resolve('dist'),file=path.resolve(root,relative);
 if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf','.json':'application/json'};
 try{res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+web.address().port+'/NoteEditor/';
async function connect(url){
 const ws=new WebSocket(url);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let id=0;const pending=new Map();
 ws.onmessage=e=>{const v=JSON.parse(e.data);if(pending.has(v.id)){pending.get(v.id)(v);pending.delete(v.id);}};
 return {ws,call:(method,params={})=>new Promise((resolve,reject)=>{
  const n=++id,t=setTimeout(()=>{pending.delete(n);reject(new Error(method+' timeout'));},60000);
  pending.set(n,v=>{clearTimeout(t);v.error?reject(new Error(JSON.stringify(v))):resolve(v.result);});
  ws.send(JSON.stringify({id:n,method,params}));
 })};
}
const results=[];
for(const [name,exe]of [['Chrome','C:/Program Files/Google/Chrome/Application/chrome.exe'],['Zen','C:/Program Files/Zen Browser/zen.exe']]){
 if(process.argv[2]&&name!==process.argv[2])continue;
 if(!fs.existsSync(exe)){results.push({browser:name,unavailable:true});continue;}
 const debug=await port(),profile=fs.mkdtempSync(path.join(os.tmpdir(),'note-m0-browser-')),bidi=name==='Zen';
 if(bidi)fs.writeFileSync(path.join(profile,'user.js'),'user_pref("media.autoplay.default", 0);\nuser_pref("media.autoplay.block-webaudio", false);\nuser_pref("media.autoplay.blocking_policy", 0);\nuser_pref("browser.shell.checkDefaultBrowser", false);\n');
 const args=bidi?['--headless','--no-remote','--profile',profile,'--remote-debugging-port',String(debug),'about:blank']:
 ['--headless=new','--no-first-run','--disable-extensions','--autoplay-policy=no-user-gesture-required','--remote-debugging-port='+debug,'--remote-allow-origins=*','--user-data-dir='+profile,base];
 const browser=spawn(exe,args,{windowsHide:true,stdio:['ignore','ignore','pipe']});
 let stderr='';browser.stderr.on('data',d=>stderr+=d);
 let connection;
 try{
  let wsurl;
  for(let i=0;i<100;i++){
   try{
    if(bidi){if(stderr.includes('WebDriver BiDi listening')){wsurl='ws://127.0.0.1:'+debug+'/session';break;}}
    else {const tabs=await(await fetch('http://127.0.0.1:'+debug+'/json/list')).json();wsurl=tabs.find(t=>t.type==='page')?.webSocketDebuggerUrl;if(wsurl)break;}
   }catch{}await wait(100);
  }
  assert.ok(wsurl,'Remote browser did not start: '+stderr.slice(-1000));
  connection=await connect(wsurl);let context,evalJs,navigate;
  if(bidi){
   const session=await connection.call('session.new',{capabilities:{}});const tree=await connection.call('browsingContext.getTree');context=tree.contexts[0].context;
   navigate=url=>connection.call('browsingContext.navigate',{context,url,wait:'complete'});
   evalJs=async expression=>{
    const r=await connection.call('script.evaluate',{expression:'(async()=>JSON.stringify(await ('+expression+')))()',target:{context},awaitPromise:true,userActivation:true});
    if(r.type==='exception')throw new Error(JSON.stringify(r));return JSON.parse(r.result.value);
   };
   console.log(name+' '+session.capabilities.browserVersion);
  }else{
   navigate=url=>connection.call('Page.navigate',{url});
   evalJs=async expression=>{const r=await connection.call('Runtime.evaluate',{expression:'(async()=>JSON.stringify(await ('+expression+')))()',awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return JSON.parse(r.result.value);};
  }
  await navigate(base);await wait(1000);
  const top=await evalJs('({title:document.title,heading:document.querySelector("h1")?.textContent,legacy:document.querySelector("a")?.getAttribute("href")})');
  assert.equal(top.heading,'NoteEditor');assert.equal(top.legacy,'/NoteEditor/legacy/');
  await navigate(base+'legacy/');await wait(1000);
  const legacy=await evalJs('({title:document.title,ready:typeof Chart2D==="object"&&typeof PairFlipRules==="object",newButton:!!document.getElementById("btnNew")})');
  assert.ok(legacy.ready&&legacy.newButton,'legacy did not initialize');
  await navigate(base+'experiments/pitch/');await wait(500);
  const pitch=await evalJs('window.pitchProbe.measure()');
  results.push({browser:name,top,legacy,pitch});
  console.log(name+' pitch '+JSON.stringify(pitch));
  try{await connection.call(bidi?'session.end':'Browser.close');}catch{}
 }catch(e){results.push({browser:name,error:String(e),stderr:stderr.slice(-2000)});console.error(name+' '+String(e));process.exitCode=1;}
 finally{
  connection?.ws.close();browser.kill();
  await wait(400);
  const resolved=path.resolve(profile),temp=path.resolve(os.tmpdir());
  assert.ok(resolved.startsWith(temp+path.sep+'note-m0-browser-'));
  fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:200});
 }
}
web.close();fs.mkdirSync('.artifacts',{recursive:true});fs.writeFileSync('.artifacts/browser-pitch'+(process.argv[2]?'-'+process.argv[2].toLowerCase():'')+'.json',JSON.stringify({date:new Date().toISOString(),results},null,2));
