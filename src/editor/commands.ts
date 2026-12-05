export interface CommandSpec {id:string;label:string;group:string;keys:string[]}
export const commandSpecs:CommandSpec[]=[
 ['new','新規譜面','ファイル',[]],['open','譜面を開く','ファイル',['Mod+o']],['openPackage','曲パッケージを開く','ファイル',[]],['audio','音声を開く','ファイル',[]],['export','JSONを書き出す','ファイル',['Mod+s']],['exportPackage','曲パッケージを書き出す','ファイル',[]],['close','譜面・曲を閉じる','ファイル',[]],
 ['play','再生 / 一時停止','再生',['Space']],['stop','停止・先頭へ戻る','再生',['Shift+Space']],['seekBack','カーソルを1スナップ戻す','再生',[]],['seekForward','カーソルを1スナップ進める','再生',[]],['beat','拍音を切り替え','再生',[]],['noteSound','ノーツ音を切り替え','再生',[]],
 ['select','選択ツール','ツール',['v']],['pen','ペンツール','ツール',['b']],['erase','消しゴムツール','ツール',['e']],['tap','Tapを配置','ノーツ',['1']],['trace','Traceを配置','ノーツ',['2']],['hold','Holdを配置','ノーツ',['3']],['swap','Swapを配置','ノーツ',['4']],
 ['undo','元に戻す','編集',['Mod+z']],['redo','やり直す','編集',['Mod+Shift+z','Mod+y']],['copy','コピー','編集',['Mod+c']],['paste','貼り付け','編集',['Mod+v']],['stretch','時間伸縮して貼り付け','編集',['Mod+Shift+v']],['mirror','左右反転','編集',['m']],['delete','削除','編集',['Delete','Backspace']],['all','すべて選択','編集',['Mod+a']],
 ['up','1スナップ上へ移動','移動',['ArrowUp']],['down','1スナップ下へ移動','移動',['ArrowDown']],['left','左レーンへ移動','移動',['ArrowLeft']],['right','右レーンへ移動','移動',['ArrowRight']],['tickUp','1 Tick上へ移動','移動',['Alt+ArrowUp']],['tickDown','1 Tick下へ移動','移動',['Alt+ArrowDown']],
 ['preview','編集 / 落下プレビュー切替','表示',['p']],['properties','プロパティを表示','表示',[]],['timing','タイミングを表示','表示',[]],['history','Undo履歴を表示','表示',[]],['zoomIn','ズームイン','表示',[]],['zoomOut','ズームアウト','表示',[]],
 ['palette','コマンドパレット','設定',['Mod+k']],['shortcuts','ショートカット設定','設定',[]],
].map(([id,label,group,keys])=>({id:id as string,label:label as string,group:group as string,keys:keys as string[]}));
export type Bindings=Record<string,string[]>;
export const storageKey='NoteEditor.shortcuts.v1';
export const defaultBindings=():Bindings=>Object.fromEntries(commandSpecs.map(c=>[c.id,c.keys.slice()]));
export interface KeyLike {key:string;code?:string;ctrlKey?:boolean;metaKey?:boolean;altKey?:boolean;shiftKey?:boolean;isComposing?:boolean}
export function chord(e:KeyLike):string|null {
 if(e.isComposing||['Control','Meta','Alt','Shift','Dead','Unidentified','Process'].includes(e.key))return null;
 const key=e.key===' '||e.code==='Space'?'Space':e.key.length===1?e.key.toLowerCase():e.key;
 return [e.ctrlKey||e.metaKey?'Mod':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',key].filter(Boolean).join('+');
}
export function reserved(key:string):boolean {
 const parts=key.split('+'),last=parts.at(-1)!;
 if(['F1','F3','F4','F5','F6','F7','F10','F11','F12','Escape','Tab'].includes(last))return true;
 if(parts.includes('Alt')&&['ArrowLeft','ArrowRight','Home','F4','d','f','e','Space'].includes(last))return true;
 if(parts.includes('Mod')&&(['r','l','t','n','w','q','h','j','f','d','p','u','e','g','b','+','-','=','0'].includes(last)||/^\d$/.test(last)))return true;
 return parts.includes('Mod')&&parts.includes('Shift')&&['i','j','c','Delete'].includes(last);
}
export function validChord(value:unknown):value is string {
 if(typeof value!=='string'||reserved(value))return false;
 return /^(?:Mod\+)?(?:Alt\+)?(?:Shift\+)?(?:[a-z0-9]|Space|Enter|Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown|F[2-4]|F[7-9]|F10)$/.test(value);
}
export function conflicts(bindings:Bindings,id:string,key:string):string[]{return Object.keys(bindings).filter(other=>other!==id&&bindings[other].includes(key));}
export function assign(bindings:Bindings,id:string,key:string,overwrite=false):Bindings {
 if(!commandSpecs.some(c=>c.id===id)||!validChord(key))throw new Error('ブラウザの標準操作・未対応のキーは割り当てできません。');
 const taken=conflicts(bindings,id,key);
 if(taken.length&&!overwrite)throw new Error('ほかの操作に割り当てられています。');
 const next=Object.fromEntries(Object.entries(bindings).map(([name,keys])=>[name,overwrite?keys.filter(k=>k!==key):keys.slice()]));
 next[id]=[key];return next;
}
export function readBindings(text:string|null):Bindings {
 const result=defaultBindings();if(!text)return result;
 try{
  const v=JSON.parse(text);if(v.version!==1||!v.bindings||typeof v.bindings!=='object')return result;
  // Explicit empty arrays mean unassigned. Reject corrupt or conflicting maps as a unit.
  for(const c of commandSpecs){const keys=v.bindings[c.id];if(keys===undefined)continue;if(!Array.isArray(keys)||keys.some(k=>!validChord(k))||new Set(keys).size!==keys.length)return defaultBindings();result[c.id]=keys.slice();}
  const seen=new Set<string>();for(const keys of Object.values(result))for(const key of keys){if(seen.has(key))return defaultBindings();seen.add(key);}
  return result;
 }catch{return result;}
}
export const writeBindings=(bindings:Bindings)=>JSON.stringify({version:1,bindings});
export function commandForKey(bindings:Bindings,key:string):string|undefined {return reserved(key)?undefined:commandSpecs.find(c=>bindings[c.id]?.includes(key))?.id;}
export const keyLabel=(key:string)=>key.split('+').map(k=>({Mod:'Ctrl / ⌘',Space:'Space',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'} as Record<string,string>)[k]??(k.length===1?k.toUpperCase():k)).join(' + ');
export interface AppCommand {id:string;label:string;group:string;enabled:boolean;keys:string[];run:()=>unknown}
export const searchCommands=(commands:AppCommand[],query:string)=>{const q=query.trim().toLocaleLowerCase();return commands.filter(c=>(c.label+' '+c.group).toLocaleLowerCase().includes(q));};
