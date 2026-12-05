<script lang="ts">
 import type {EditorDocument} from '../editor/document';
 let {document:doc,revision,onjump,readonly=false}:{document:EditorDocument;revision:number;onjump:(index:number)=>void;readonly?:boolean}=$props();
 const history=$derived.by(()=>{revision;return doc.history;});
 const position=$derived.by(()=>{revision;return doc.historyPosition;});
</script>
<section id="history-panel" aria-label="Undo履歴">
 <h2>Undo履歴 <span>{position} / {history.length-1}</span></h2>
 <p class="hint">時点を選ぶと、その位置まで元に戻す／やり直すをまとめて実行します。最新128操作を保持します。</p>
 <ol>
  {#each history as entry,i}
   <li><button data-history-index={i} aria-current={position===i?'step':undefined} class:future={i>position} disabled={readonly} onclick={()=>onjump(i)}><span>{entry.label}</span><small>{entry.summary}</small></button></li>
  {/each}
 </ol>
</section>
