// re-inverse-2d v1 file contract and validation.
(function(global){
  'use strict';
  const format = 're-inverse-2d';
  const types = new Set(['tap','trace','hold','flip','swap']);
  const extra = {hold:'endTick', flip:'direction', swap:'pair'};
  const int32 = n => Number.isInteger(n) && n >= 0 && n <= 2147483647;
  const positive = n => Number.isFinite(n) && n > 0;
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const fields = (value, required, optional=[]) => object(value) &&
    required.every(key=>Object.hasOwn(value,key)) &&
    Object.keys(value).every(key=>required.includes(key)||optional.includes(key));
  const order = (a,b) => a.tick-b.tick || a.id-b.id;

  function timingIssues(bpms, scrolls){
    const issues=[];
    for(const [entries,key] of [[bpms,'bpm'],[scrolls,'speed']]){
      if(!Array.isArray(entries) || entries.some(e=>!fields(e,['tick',key]) || !int32(e.tick) || !positive(e[key]))){
        issues.push(`${key}: Tick または値が不正です。`);
      } else if(new Set(entries.map(e=>e.tick)).size!==entries.length || (key==='bpm'&&!entries.some(e=>e.tick===0))){
        issues.push(`${key}: Tick の重複、または Tick 0 の BPM がありません。`);
      }
    }
    return issues;
  }

  function noteIssues(notes){
    const errors=[], ids=new Set(), heads=new Set(), holds=Array.from({length:6},()=>[]);
    for(const n of notes.slice().sort(order)){
      const type=n.type==='pair_swap'?'swap':n.type;
      if(!types.has(type) || n.type==='swap' || !int32(n.id) || !int32(n.tick) || !global.PairFlipRules.isLane(n.lane) ||
         (type==='hold' && (!int32(n.endTick)||n.endTick<=n.tick)) ||
         (type==='flip' && (!['left','right'].includes(n.direction)||n.steps!==1)) ||
         (type==='swap' && (typeof n.pair!=='string'||!n.pair.trim()))){
        errors.push(`ID ${n.id}: 2D ノーツの値または種類が不正です。`);
        continue;
      }
      const head=`${n.tick}:${n.lane}`, laneHolds=holds[n.lane];
      if(ids.has(n.id)||heads.has(head)) errors.push(`ID ${n.id}: ID または開始レーン・Tick が重複しています。`);
      ids.add(n.id);heads.add(head);
      if(laneHolds.at(-1)?.endTick>=n.tick) errors.push(`ID ${n.id}: Hold 区間と重複しています。`);
      if(type==='hold') laneHolds.push(n);
    }
    if(errors.length) return errors;
    const line=global.PairFlipRules.timeline(notes,true);
    for(const event of line.history.slice(1)){
      for(const slot of event.footprints.flatMap(f=>f.slots)){
        const lane=event.before[slot];
        if(holds[lane].some(n=>n.tick<=event.tick&&event.tick<=n.endTick)){
          errors.push(`Tick ${event.tick}: 交換が Lane ${lane} の Hold 区間（端点を含む）に触れています。`);
        }
      }
    }
    return [...line.errors,...errors];
  }

  function timeLookup(events, coordinate, integral){
    const points=events.map(event=>({position:coordinate(event),event,total:0}));
    for(let i=1;i<points.length;i++){
      const previous=points[i-1], current=points[i];
      current.total=previous.total+integral(current.position-previous.position,previous.event);
      if(!Number.isFinite(current.position)||!Number.isFinite(current.total)||
         ('bpm' in current.event && current.total<=previous.total)) throw new Error('BPM / Scroll 時間が範囲外です。');
    }
    return value=>{
      let i=0;
      while(i+1<points.length&&points[i+1].position<=value)i++;
      return points[i].total+integral(value-points[i].position,points[i].event);
    };
  }

  function validate(data, notes){
    const errors=timingIssues(data.bpms,data.scrolls??[]);
    if(!positive(data.durationSeconds)||!Number.isFinite(data.audioOffsetMs??0)) errors.push('音声オフセットまたは譜面長が不正です。');
    if(!notes.length) errors.push('保存にはノーツが必要です。');
    errors.push(...noteIssues(notes));
    if(errors.length)return errors;
    try {
      const seconds=timeLookup(data.bpms.slice().sort(order),e=>e.tick,(delta,e)=>delta/960*60/e.bpm);
      const scroll=(data.scrolls??[]).slice().sort(order);
      if(scroll[0]?.tick!==0)scroll.unshift({tick:0,speed:1});
      const visual=timeLookup(scroll,e=>seconds(e.tick),(delta,e)=>delta*e.speed);
      for(const n of notes){
        const start=seconds(n.tick),end=seconds(n.type==='hold'?n.endTick:n.tick);
        if(![start,end,visual(start),visual(end)].every(Number.isFinite)||end+0.1>data.durationSeconds){
          errors.push(`ID ${n.id}: ノーツ終端から 0.1 秒後までを譜面長に含めてください。`);
        }
      }
      if(!Number.isFinite(visual(data.durationSeconds)))errors.push('Scroll 時間が範囲外です。');
    } catch(error){errors.push(error.message);}
    return errors;
  }

  function toEditor(data, draft=false){
    if(!fields(data,['format','version','resolution','laneCount','durationSeconds','bpms','notes'],['title','audioOffsetMs','scrolls','extensions']) ||
      data.format!==format || data.version!==1 || data.resolution!==960 || data.laneCount!==6 ||
      (Object.hasOwn(data,'title')&&typeof data.title!=='string') ||
      (Object.hasOwn(data,'extensions')&&!object(data.extensions)) ||
      (Object.hasOwn(data,'audioOffsetMs')&&!Number.isFinite(data.audioOffsetMs)) ||
      (Object.hasOwn(data,'scrolls')&&!Array.isArray(data.scrolls)) ||
      !Array.isArray(data.notes) || data.notes.some(n=>!object(n)||!types.has(n.type)||
        !fields(n,['id','tick','lane','type',...(extra[n.type]?[extra[n.type]]:[])]))){
      throw new Error('re-inverse-2d v1 のフィールド、バージョン、またはノーツ形式が不正です。');
    }
    const notes=data.notes.map(n=>({...n,type:n.type==='swap'?'pair_swap':n.type,...(n.type==='flip'?{steps:1}:{})}));
    const errors=draft?[]:validate(data,notes);
    if(errors.length)throw new Error(errors[0]);
    return {
      format, version:1,
      metadata:{title:data.title??'',durationSeconds:data.durationSeconds,audio:{offset:data.audioOffsetMs??0},
        laneCount:6,resolution:960,grid_offset:0},
      timing:{bpms:data.bpms,scrolls:data.scrolls??[],timeSignatures:[{tick:0,numerator:4,denominator:4}],stops:[]},
      notes,events:[],extensions:data.extensions
    };
  }

  function exportData(chart){
    return {
      format,version:1,resolution:chart.metadata.resolution,laneCount:chart.metadata.laneCount,
      title:chart.metadata.title,audioOffsetMs:chart.metadata.audio.offset,durationSeconds:chart.metadata.durationSeconds,
      bpms:chart.timing.bpms.slice().sort(order),scrolls:chart.timing.scrolls.slice().sort(order),
      notes:chart.notes.slice().sort(order).map(n=>{
        const type=n.type==='pair_swap'?'swap':n.type;
        return {id:n.id,tick:n.tick,lane:n.lane,type,...(extra[type]?{[extra[type]]:n[extra[type]]}:{})};
      }),
      ...(chart.extensions===undefined?{}:{extensions:chart.extensions})
    };
  }

  function exportIssues(chart){
    if(chart.timing.stops?.length || chart.events?.length ||
       chart.timing.timeSignatures?.some(e=>e.tick!==0||e.numerator!==4||e.denominator!==4) ||
       chart.notes.some(n=>Object.keys(n).some(key=>!['id','tick','lane','type','size',
         ...(n.type==='flip'?['direction','steps']:n.type==='hold'?['endTick']:n.type==='pair_swap'?['pair']:[])].includes(key)) ||
         (n.size!==undefined&&n.size!==1))){
      return ['譜面に 2D v1 で保存できない旧形式のデータがあります。'];
    }
    if(chart.metadata.resolution!==960||chart.metadata.laneCount!==6)return ['2D v1 は解像度 960、入力レーン 6 固定です。'];
    return validate(exportData(chart),chart.notes);
  }

  function createExport(chart){
    const errors=exportIssues(chart);
    if(errors.length)throw new Error(errors[0]);
    return exportData(chart);
  }

  global.Chart2D=Object.freeze({format,toEditor,createExport,exportIssues,noteIssues,timingIssues});
})(typeof window==='undefined'?globalThis:window);
