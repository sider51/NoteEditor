<script lang="ts">
 import {readLevel,gridOffsetTicks} from '../core';
 import type {Chart,SongManifest} from '../core';
 let {chart,manifest,onmeta,onmanifest}:{chart:Chart;manifest?:SongManifest;onmeta:(event:Event,key:string)=>void;onmanifest:(event:Event,key:'title'|'artist')=>void}=$props();
</script>
<section class="metadata" aria-label="譜面情報"><h2>譜面情報</h2>
 <div class="property-grid">
  <label for="chart-title">譜面タイトル</label><input id="chart-title" value={chart.title??''} onchange={e=>onmeta(e,'title')}/>
  <label for="chart-level">レベル</label><input id="chart-level" type="number" min="0" step="any" placeholder="Lv. —" value={chart.level??''} onchange={e=>onmeta(e,'level')}/>
  <label for="chart-offset">音声オフセット</label><div class="number-unit"><input id="chart-offset" type="number" step="any" value={chart.audioOffsetMs??0} onchange={e=>onmeta(e,'audioOffsetMs')}/><span>ms</span></div>
  <label for="grid-offset">グリッド位置</label><div class="number-unit"><input id="grid-offset" type="number" step="1" value={gridOffsetTicks(chart)} onchange={e=>onmeta(e,'gridOffsetTicks')}/><span>Tick</span></div>
  <label for="chart-duration">譜面長</label><div class="number-unit"><input id="chart-duration" type="number" min=".001" step="any" value={chart.durationSeconds} onchange={e=>onmeta(e,'durationSeconds')}/><span>秒</span></div>
 </div>
 {#if chart.level===undefined&&readLevel(chart)!==null}<p class="hint">この譜面には引き継ぎレベル {readLevel(chart)} があります。空欄の場合はこちらが使われます。</p>{/if}
 {#if manifest}<h2>曲情報</h2><p class="package-id">{manifest.id}</p><div class="property-grid">
  <label for="song-title">曲名</label><input id="song-title" value={manifest.title} onchange={e=>onmanifest(e,'title')}/>
  <label for="song-artist">アーティスト</label><input id="song-artist" value={manifest.artist} onchange={e=>onmanifest(e,'artist')}/>
 </div>{/if}
</section>
