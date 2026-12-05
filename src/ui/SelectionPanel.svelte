<script lang="ts">
 import type {EditorDocument} from '../editor/document';
 let {document:doc,revision,onrun,hint,onproperty,onpair}:{document:EditorDocument;revision:number;onrun:(id:string)=>void;hint:(id:string)=>string;onproperty:(event:Event,field:string)=>void;onpair:(event:Event,field:string)=>void}=$props();
 let selected=$derived.by(()=>{revision;return doc.selectedNotes;});
 let first=$derived(selected[0]);
 let pair=$derived.by(()=>{revision;return first?.type==='swap'?doc.chart.notes.filter(n=>n.type==='swap'&&n.pair===first.pair).toSorted((a,b)=>a.id-b.id):[];});
 let pairOnly=$derived(pair.length===2&&selected.every(n=>pair.some(p=>p.id===n.id)));
 let low=$derived(selected.length?Math.min(...selected.map(n=>n.tick)):0);
</script>
<h2>選択プロパティ <span>{selected.length}</span></h2>
{#if first}
 <div class="property-grid">
  <span>種別</span><output>{pairOnly?'Swap':selected.length>1?'複数選択':first.type}</output>
  {#if pairOnly}
   <label for="swap-tick">Tick</label><input id="swap-tick" type="number" min="0" step="1" value={pair[0].tick} onchange={e=>onpair(e,'tick')}/>
   <label for="swap-lane-a">レーン A</label><input id="swap-lane-a" type="number" min="0" max="5" step="1" value={pair[0].lane} onchange={e=>onpair(e,'first')}/>
   <label for="swap-lane-b">レーン B</label><input id="swap-lane-b" type="number" min="0" max="5" step="1" value={pair[1].lane} onchange={e=>onpair(e,'second')}/>
   <span>ペア相手</span><output>#{pair[0].id} / #{pair[1].id}</output>
  {:else}
   <label for="note-tick">Tick</label><input id="note-tick" type="number" min="0" step="1" value={low} onchange={e=>onproperty(e,'tick')}/>
   {#if selected.length===1}
    <label for="note-lane">論理レーン</label><select id="note-lane" value={first.lane} onchange={e=>onproperty(e,'lane')}>{#each [0,1,2,3,4,5] as lane}<option value={lane}>{lane}</option>{/each}</select>
    {#if first.type==='hold'}<label for="note-end">終了Tick</label><input id="note-end" type="number" min="0" step="1" value={first.endTick} onchange={e=>onproperty(e,'endTick')}/>{/if}
    <span>表示スロット</span><output>{doc.slot(first)+1}</output>
   {/if}
  {/if}
 </div>
 <div class="selection-actions"><button id="copy" onclick={()=>onrun('copy')}>コピー</button><button id="paste" onclick={()=>onrun('paste')}>貼り付け</button><button id="stretch-paste" onclick={()=>onrun('stretch')}>伸縮貼り付け</button><button id="mirror" onclick={()=>onrun('mirror')}>左右反転</button><button id="delete" onclick={()=>onrun('delete')}>削除</button></div>
 <p class="hint">{hint('up')} / {hint('down')}：スナップ移動<br/>{hint('tickUp')} / {hint('tickDown')}：1 Tick</p>
{:else}<p class="hint">ノーツをクリックして選択します。<br/>Ctrlで追加、空白のドラッグで矩形選択。</p>{/if}
