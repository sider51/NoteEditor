<script lang="ts">
 import type {PackageIssue} from '../core';
 let {issues,onjump,onclear,source=''}:{issues:(PackageIssue&{external?:boolean})[];onjump:(issue:PackageIssue&{external?:boolean})=>void;onclear:()=>void;source?:string}=$props();
 let blocks=$derived(issues.filter(i=>i.severity==='error')),warnings=$derived(issues.filter(i=>i.severity==='warning'));
</script>
<section class="validation-panel" aria-label="検証" id="validation-panel">
 <div class="validation-heading"><h2>検証 <span>{blocks.length} ブロック / {warnings.length} 警告</span></h2>{#if source}<button id="clear-read-errors" onclick={onclear}>読込エラーを閉じる</button>{/if}</div>
 <div class="validation-items">
 {#if source}<p class="hint">読み込みは未適用です：{source}</p>{/if}
 {#each [{label:'ブロック・書き出し不可',items:blocks,kind:'error'},{label:'警告・書き出し可能',items:warnings,kind:'warning'}] as group}
  <h3>{group.label}<span>{group.items.length}</span></h3>
  {#if !group.items.length}<p class="validation-empty">なし</p>{/if}
  {#each group.items as issue,i}
   <button class="validation-issue" data-severity={group.kind} data-issue-type={issue.type} data-issue-tick={issue.tick??''} onclick={()=>onjump(issue)}>
    <span class="issue-location">{issue.tick===null?'全体':'Tick '+issue.tick}{issue.path?' / '+issue.path:''}</span>
    <span>{issue.message}</span>
   </button>
  {/each}
 {/each}
 </div>
</section>
