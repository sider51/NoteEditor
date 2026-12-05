<script lang="ts">
 import {commandSpecs,keyLabel,chord,validChord,conflicts,assign,defaultBindings,type Bindings} from '../editor/commands';
 let {bindings,onchange}:{bindings:Bindings;onchange:(next:Bindings)=>void}=$props();
 let recording=$state(''),error=$state(''),pending=$state<{id:string;key:string;taken:string[]}|null>(null);
 const name=(id:string)=>commandSpecs.find(c=>c.id===id)?.label??id;
 function capture(event:KeyboardEvent,id:string){
  if(!recording||recording!==id)return;
  if(event.key==='Escape'){event.preventDefault();recording='';return;}
  const key=chord(event);if(!key)return;
  // Leave browser reserved chords untouched, including preventDefault.
  if(!validChord(key)){error='ブラウザの標準操作・未対応のキーは使用できません。';return;}
  event.preventDefault();event.stopPropagation();
  const taken=conflicts(bindings,id,key);recording='';
  if(taken.length)pending={id,key,taken};else{onchange(assign(bindings,id,key));error='';}
 }
</script>
<h2 id="shortcuts-heading">ショートカット</h2>
<p>変更する操作を選び、キーを押してください。文字入力中は編集用キーを実行しません。</p>
<div class="shortcut-list">
 {#each commandSpecs as item}
  <div class="shortcut-row">
   <span>{item.label}<small>{item.group}</small></span>
   <button id={'binding-'+item.id} class:recording={recording===item.id} onkeydown={event=>capture(event,item.id)} onclick={()=>{recording=item.id;pending=null;error='';}} aria-label={item.label+'のキーを変更'}>{recording===item.id?'キーを入力 / Esc':bindings[item.id]?.length?bindings[item.id].map(keyLabel).join(' / '):'未割り当て'}</button>
   <button class="clear-binding" aria-label={item.label+'の割り当てを解除'} onclick={()=>{recording='';onchange({...bindings,[item.id]:[]});}}>解除</button>
  </div>
 {/each}
</div>
{#if error}<p role="status">{error}</p>{/if}
{#if pending}
 <section class="binding-conflict" role="alert">
  <p>{keyLabel(pending.key)} は「{pending.taken.map(name).join('」「')}」に使用されています。その割り当てを解除し「{name(pending.id)}」へ移しますか？</p>
  <div class="dialog-actions"><button id="cancel-binding" onclick={()=>pending=null}>キャンセル</button><button id="confirm-binding" class="primary" onclick={()=>{if(pending)onchange(assign(bindings,pending.id,pending.key,true));pending=null;}}>割り当てを移す</button></div>
 </section>
{/if}
<div class="dialog-actions"><button id="reset-bindings" onclick={()=>{onchange(defaultBindings());recording='';pending=null;error='';}}>デフォルトに戻す</button></div>
