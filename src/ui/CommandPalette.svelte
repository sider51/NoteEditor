<script lang="ts">
 import {tick,onMount} from 'svelte';
 import {keyLabel,searchCommands,type AppCommand} from '../editor/commands';
 let {commands,onrun}:{commands:AppCommand[];onrun:(id:string)=>void}=$props();
 let query=$state(''),selected=$state(0),input:HTMLInputElement;
 const matches=$derived(searchCommands(commands,query));
 $effect(()=>{query;selected=0;});
 async function keys(event:KeyboardEvent){
  if(event.isComposing)return;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();selected=matches.length?(selected+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length:0;await tick();document.getElementById('palette-option-'+selected)?.scrollIntoView({block:'nearest'});}
  else if(event.key==='Enter'){event.preventDefault();const c=matches[selected];if(c?.enabled)onrun(c.id);}
 }
 onMount(()=>{input.focus();});
</script>
<h2 id="palette-heading">コマンド</h2>
<input id="command-query" bind:this={input} bind:value={query} onkeydown={keys} role="combobox" aria-expanded="true" aria-controls="command-results" aria-activedescendant={matches.length?'palette-option-'+selected:undefined} autocomplete="off" aria-label="コマンド名を検索" placeholder="操作名で検索"/>
<div id="command-results" role="listbox" aria-label="コマンド一覧">
 {#each matches as item,i}
  <button id={'palette-option-'+i} role="option" aria-selected={selected===i} aria-disabled={!item.enabled} data-command={item.id} onpointermove={()=>selected=i} onclick={()=>{if(item.enabled)onrun(item.id);}}>
   <span><small>{item.group}</small>{item.label}</span><kbd>{item.keys.map(keyLabel).join(' / ')}</kbd>
  </button>
 {/each}
 {#if !matches.length}<p>該当する操作はありません。</p>{/if}
</div>
