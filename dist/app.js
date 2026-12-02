'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const icons={overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',commands:'<path d="m5 6 6 6-6 6m9 0h5"/>',connections:'<path d="M2 12h5l3-7 4 14 3-7h5"/>',database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',logs:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',host:'<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01m0 9h.01m4-9h6m-6 9h6"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-.8 2.7-2.3 1.4-2.7-.6-1.7 3 1.9 2v2l-1.9 2 1.7 3 2.7-.6 2.3 1.4.8 2.7h4l.8-2.7 2.3-1.4 2.7.6 1.7-3-1.9-2v-2l1.9-2-1.7-3-2.7.6-2.3-1.4L14 3z"/>',moon:'<path d="M20.9 13.3A8.8 8.8 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>'};
const ico=n=>'<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[n]+'</svg>';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=new Intl.NumberFormat(), num=v=>v!=null&&Number.isFinite(Number(v))?nf.format(Number(v)):'—', time=t=>t&&Number.isFinite(Date.parse(t))?new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(t)):'—';
const services=[['Mika process','Host','host'],['Discord Gateway','Discord','connections'],['MongoDB Main','Primary data','database'],['MongoDB Cache','Anime cache','database'],['AniList','Anime provider','connections'],['Kitsu','Anime provider','connections']];
const titles={overview:'Overview',commands:'Commands',connections:'Connections',database:'Database',logs:'Logs & incidents',host:'Host & releases',settings:'Data & settings'};
function demo(){
 const now=new Date('2026-12-02T20:00:00Z').getTime(), at=h=>new Date(now-h*3600000).toISOString();
 const names=['/guess play','/anime search','/guess stats','/manga search','/profile','/help','/leaderboard'];
 const ev=(h,source,level,message)=>({time:at(h),source,level,message});
 const logs=[ev(.21,'MongoDB Cache','ok','Reconnected to cache database.'),ev(.24,'MongoDB Cache','warn','Disconnected from cache database.'),ev(.25,'AniList','warn','Request took longer than expected.'),ev(1.6,'Mika process','info','Slash command synchronization completed.'),ev(3.1,'MongoDB Main','ok','Reconnected to database.'),ev(3.3,'MongoDB Main','error','Database connection timed out.'),ev(5.6,'Discord Gateway','info','Gateway session resumed.'),ev(20,'Kitsu','warn','Upstream request was rate limited.'),ev(35,'Mika process','info','Mika service restarted after demo deployment.')];
 const slices=[171,109,95,137,88,75,116,154,91,125,134,205];
 const times=slices.flatMap((n,j)=>Array.from({length:n},(_,i)=>j*2+(i+.05)*2/n));
 const commands=Array.from({length:4800},(_,i)=>{let h=i<1500?times[i]:24+(i-1500)/3300*144;let k=[0,1,0,2,1,0,3,0,4,1,0,5,6,0,1,2,3][i%17];return {time:at(h+.001),name:names[k],outcome:i%73===0?'Error':'Success',ms:65+(i*89+k*83)%310+(i%73===0?460:0)}});
 return {version:1,capturedAt:at(0),source:'Demo telemetry',logs,commands,services:services.map(([name,detail],i)=>({name,detail,status:i===4?'Degraded':'Healthy',latency:[null,42,28,34,410,166][i]})),host:{name:'mika-pi · example',platform:'Raspberry Pi OS · ARM64',cpu:13,memory:42,disk:37,uptime:'4 days, 6 hours',processMemory:'183 MiB'},releases:[{time:at(35),version:'Demo build 1.8.4',commit:'example',detail:'Service restarted; snapshot confirms healthy process'},{time:at(123),version:'Demo build 1.8.3',commit:'example',detail:'Previous sample release'}],collections:[{name:'users',cluster:'Main',documents:[{id:'demo-user-01',level:9,crystals:420},{id:'demo-user-02',level:14,crystals:870},{id:'demo-user-03',level:4,crystals:82}]},{name:'guessStats',cluster:'Main',documents:[{id:'demo-user-01',rounds:38,wins:16},{id:'demo-user-02',rounds:63,wins:41}]},{name:'animeCache',cluster:'Cache',documents:[{key:'anilist:anzen-demo',title:'Demo anime entry',expiresAt:at(-22)},{key:'kitsu:zen-demo',title:'Another demo entry',expiresAt:at(-17)}]}]};
}
const getPref=(k,d)=>{try{return localStorage.getItem(k)||d}catch{return d}}, setPref=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
let data=demo(), mode='demo', range=24, current='overview', toastTimer, liveTimer, view={logQ:'',logLevel:'All levels',logSource:'All sources',commandQ:'',commandStatus:'All outcomes',dbQ:'',dbIndex:0,dbPage:0};
let detailMap=new Map();
function button(text,action,extra=''){return '<button type="button" class="btn '+extra+'" data-act="'+esc(action)+'">'+esc(text)+'</button>'}
function detail(text,value){let k=String(detailMap.size);detailMap.set(k,{text,value});return '<button type="button" class="inline" data-detail="'+k+'">'+esc(text)+'</button>'}
function badge(text,tone){return '<span class="chip '+tone+'">'+esc(text)+'</span>'}
const tone=s=>({Healthy:'ok',Degraded:'warn',Offline:'error',ok:'ok',warn:'warn',error:'error',info:'info',Success:'ok',Error:'error'}[s]||'unknown');
const titleCase=s=>({ok:'Recovered',warn:'Warning',error:'Error',info:'Info'}[s]||s);
const panel=(title,sub,body,actions='')=>'<section class="panel"><div class="panel-head"><div><h2>'+esc(title)+'</h2>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>'+actions+'</div>'+body+'</section>';
const head=(t,s,actions='')=>'<div class="page-head"><div><h1>'+esc(t)+'</h1><p>'+esc(s)+'</p></div>'+actions+'</div>';
const note=s=>'<p class="note">'+esc(s)+'</p>';
const empty=s=>'<p class="empty">'+esc(s)+'</p>';
const has=k=>Array.isArray(data[k])&&data[k].length>0;
function table(cols,rows,em='No rows match these filters.',compact=false){return rows.length?'<div class="table-wrap" tabindex="0" role="region" aria-label="'+esc(cols.join(', '))+' table"><table class="'+(compact?'compact':'')+'"><thead><tr>'+cols.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty(em)}
const input=(id,label,value)=>'<input id="'+id+'" type="search" placeholder="'+esc(label)+'" aria-label="'+esc(label)+'" value="'+esc(value)+'">';
const select=(id,label,values,value)=>'<select id="'+id+'" aria-label="'+esc(label)+'">'+values.map(v=>{let [k,t]=Array.isArray(v)?v:[v,v];return '<option value="'+esc(k)+'"'+(String(value)===String(k)?' selected':'')+'>'+esc(t)+'</option>'}).join('')+'</select>';
const rangeCtl=()=>select('range','Time range',[[6,'Last 6 hours'],[24,'Last 24 hours'],[168,'Last 7 days']],range);
const stamp=()=>Date.parse(data.capturedAt)||Date.now();
function recent(a){return (a||[]).filter(x=>{let t=Date.parse(x.time);return t>=stamp()-range*3600000&&t<=stamp()})}
function stats(arr){let succeed=arr.filter(x=>x.outcome==='Success').length;let times=arr.map(x=>x.ms).filter(Number.isFinite).sort((a,b)=>a-b);return {count:arr.length,rate:arr.length?(succeed/arr.length*100).toFixed(1)+'%':'—',p95:times.length?times[Math.max(0,Math.ceil(times.length*.95)-1)]+' ms':'—'}}
function serviceRows(list){return list.map(s=>{let icon=(services.find(a=>a[0]===s.name)||[,, 'connections'])[2];return '<div class="service"><span class="svc-icon">'+ico(icon)+'</span><div>'+detail(s.name,s)+'<small>'+esc(s.detail)+(Number.isFinite(s.latency)?' · '+num(s.latency)+' ms':'')+'</small></div>'+badge(s.status,tone(s.status))+'</div>'}).join('')||empty('No service states included.')}
function card(t,v,sub,icon){return '<div class="card"><div class="card-top"><span>'+esc(t)+'</span><span class="kpi-ico">'+ico(icon)+'</span></div><div class="big">'+esc(v)+'</div><small>'+esc(sub)+'</small></div>'}
function chart(arr){
 if(!arr.length)return empty('No command samples for this time range.');
 const buckets=range===168?14:12,start=stamp()-range*3600000,step=range*3600000/buckets, marks=Array.from({length:buckets},()=>[0,0]);
 for(const x of arr){const i=Math.min(buckets-1,Math.floor((Date.parse(x.time)-start)/step));if(i>=0){marks[i][0]++;if(x.outcome==='Error')marks[i][1]++}}
 const max=Math.max(4,Math.ceil(Math.max(...marks.map(m=>m[0]))/4)*4), lx=i=>48+i*542/(buckets-1), ly=v=>141-(v/max)*120;
 const points=n=>marks.map((m,i)=>lx(i)+','+ly(m[n])).join(' ');
 const lines=[0,1,2,3,4].map(i=>'<line class="guide" x1="48" x2="590" y1="'+ly(max*i/4)+'" y2="'+ly(max*i/4)+'"/><text text-anchor="end" x="40" y="'+(ly(max*i/4)+4)+'">'+max*i/4+'</text>').join('');
 return '<svg class="chart" viewBox="0 0 610 166" role="img" aria-label="Command volume and error count over '+range+' hours">'+lines+'<polygon class="fill" points="48,141 '+points(0)+' 590,141"/><polyline class="plot" points="'+points(0)+'"/><polyline class="plot second" points="'+points(1)+'"/>'+marks.map((m,i)=>'<circle tabindex="0" class="hit" cx="'+lx(i)+'" cy="'+ly(m[0])+'" r="4" fill="var(--primary)"><title>'+esc(time(new Date(start+i*step).toISOString()))+': '+m[0]+' commands; '+m[1]+' errors</title></circle>').join('')+[0,1,2,3].map(i=>'<text text-anchor="'+(i===0?'start':i===3?'end':'middle')+'" x="'+(48+i*542/3)+'" y="160">'+(i===3?'Latest':Math.round(range*(1-i/3))+'h ago')+'</text>').join('')+'</svg><div class="legend"><span>Commands</span><span>Errors</span></div>';
}
function logRows(logs){return logs.map(x=>[esc(time(x.time)),esc(x.source),detail(x.message,x),badge(titleCase(x.level),tone(x.level))])}
function logTable(logs){return table(['Time','Source','Event','Level'],logRows(logs),'No events match this time range or filter.',true)}
function overview(){
 const rows=recent(data.commands), k=stats(rows), events=recent(data.logs), known=data.services.filter(x=>x.status!=='Unknown'), good=known.filter(x=>x.status==='Healthy').length;
 const cards=card('Commands',has('commands')?num(k.count):'—','Selected range','commands')+card('Success rate',k.rate,'Of recorded commands','overview')+card('P95 duration',k.p95,'95% completed within this time','logs')+card('Healthy services',known.length?good+' / '+known.length:'—','Latest known states','connections');
 return '<section class="hero"><div class="hero-copy"><div class="eyebrow">MIKA · OPERATIONS</div><h1>Control Room</h1><p>Command activity, MongoDB health, and host telemetry in one place.</p></div></section><div class="section-head"><h2>At a glance</h2>'+rangeCtl()+'</div><div class="cards">'+cards+'</div><div class="grid">'+panel('Command activity','Volume and errors across the selected range',chart(rows))+panel('Service health','Latest status in this snapshot',serviceRows(data.services),'<a class="inline" href="#connections">View all</a>')+'</div>'+panel('Recent events','Latest operational activity in the selected range',logTable(events.slice(0,5)),'<a class="inline" href="#logs">Open logs</a>');
}
function commandView(){
 const r=recent(data.commands), agg=new Map();
 for(const c of r){const a=agg.get(c.name)||[];a.push(c);agg.set(c.name,a)}
 const grouped=[...agg].sort((a,b)=>b[1].length-a[1].length).map(([name,list])=>{let s=stats(list);return [detail(name,{name,...s}),num(s.count),esc(s.rate),esc(s.p95)]});
 return head('Commands','Usage, success rates and recent invocations.',rangeCtl())+(!has('commands')?note('This snapshot has no per-command telemetry. Mika’s existing logs do not provide a complete history of successful commands.'):'')+'<div class="grid equal">'+panel('Volume','Commands and errors over time',chart(r))+panel('Top commands','Ranked by observed volume',table(['Command','Runs','Success','P95'],grouped,'No commands observed in this time range.'))+'</div>'+panel('Recent invocations','Search command names or filter by outcome. Showing up to 40 matches.', '<div class="filterbar">'+input('commandQ','Search command names',view.commandQ)+select('commandStatus','Command outcome',['All outcomes','Success','Error'],view.commandStatus)+'</div><div id="cmdresults">'+commandResults()+'</div>');
}
function commandResults(){return table(['Time','Command','Outcome','Duration'],recent(data.commands).filter(x=>x.name.toLowerCase().includes(view.commandQ.toLowerCase())&&(view.commandStatus==='All outcomes'||x.outcome===view.commandStatus)).slice(0,40).map(x=>[esc(time(x.time)),detail(x.name,x),badge(x.outcome,tone(x.outcome)),Number.isFinite(x.ms)?num(x.ms)+' ms':'—']),'No invocations match these filters.')}
function connectionView(){
 const logs=recent(data.logs).filter(x=>x.source!=='Mika process');
 return head('Connections','Keep an eye on Discord, both MongoDB connections, and anime providers.',rangeCtl())+note('The watchdog reads observed events. It does not ping MongoDB or open new database connections. Unknown means the snapshot doesn’t establish current health.')+'<div class="grid equal">'+panel('Core services','Bot, gateway, and data stores',serviceRows(data.services.filter(s=>!['AniList','Kitsu'].includes(s.name))))+panel('Anime providers','External API signals',serviceRows(data.services.filter(s=>['AniList','Kitsu'].includes(s.name))))+'</div>'+panel('Connection history','Events recorded in the selected range',logTable(logs.slice(0,60)));
}
function dbView(){const cols=data.collections;view.dbIndex=Math.min(view.dbIndex,Math.max(0,cols.length-1));return head('Database','Browse read-only collection snapshots, not a live database client.')+note('No connection strings or database credentials belong here. Use sanitized exports for collection browsing.')+'<div class="grid equal">'+panel('Primary data','Main MongoDB connection',serviceRows(data.services.filter(s=>s.name==='MongoDB Main')))+panel('Anime cache','Separate cache connection',serviceRows(data.services.filter(s=>s.name==='MongoDB Cache')))+'</div>'+panel('Collection browser','Search fields and values. Select a row to inspect its JSON.',cols.length?'<div class="filterbar">'+select('dbIndex','Collection',cols.map((c,i)=>[i,c.cluster+' / '+c.name]),view.dbIndex)+input('dbQ','Search documents',view.dbQ)+'</div><div id="dbresults">'+dbResults()+'</div>':empty('No collections in this snapshot. Import a sanitized snapshot containing collections.'))}
function dbResults(){
 const c=data.collections[view.dbIndex];if(!c)return '';
 const matches=c.documents.filter(x=>JSON.stringify(x).toLowerCase().includes(view.dbQ.toLowerCase())), chunk=10, pages=Math.max(1,Math.ceil(matches.length/chunk));view.dbPage=Math.min(view.dbPage,pages-1);
 const rows=matches.slice(view.dbPage*chunk,view.dbPage*chunk+chunk);
 return table(['Document','Fields','Preview'],rows.map((x,i)=>[detail(String(x.id??x._id??x.key??('Document '+(view.dbPage*chunk+i+1))),x),esc(Object.keys(x).length),esc(JSON.stringify(x).slice(0,145))]),'No documents match this search.')+'<div class="pagination"><button class="btn" data-act="db-prev" '+(view.dbPage===0?'disabled':'')+'>Previous</button><span class="hint">'+(view.dbPage+1)+' / '+pages+'</span><button class="btn" data-act="db-next" '+(view.dbPage+1>=pages?'disabled':'')+'>Next</button></div>';
}
function getLogs(){let q=view.logQ.trim().toLowerCase();return recent(data.logs).filter(x=>(view.logLevel==='All levels'||x.level===view.logLevel)&&(view.logSource==='All sources'||x.source===view.logSource)&&(x.message+' '+x.source).toLowerCase().includes(q))}
function logsView(){
 let events=recent(data.logs), incidents=events.filter(x=>['warn','error','ok'].includes(x.level));
 return head('Logs & incidents','Search service events and trace failures through recovery.',rangeCtl())+panel('Incident timeline','Warnings, errors, and recoveries in this time range',logTable(incidents.slice(0,12)))+panel('Event explorer','Search the event message or source. Showing up to 100 matches.','<div class="filterbar">'+input('logQ','Search event messages',view.logQ)+select('logLevel','Event level',['All levels',['info','Info'],['warn','Warning'],['error','Error'],['ok','Recovered']],view.logLevel)+select('logSource','Event source',['All sources',...new Set((data.logs||[]).map(x=>x.source))],view.logSource)+button('Export filtered CSV','log-export')+'</div><div id="logresults">'+logTable(getLogs().slice(0,100))+'</div>');
}
function gauge(label,value){let valid=Number.isFinite(value),v=valid?Math.max(0,Math.min(100,value)):0;return '<div class="card"><div class="card-top">'+esc(label)+'</div><div class="big">'+(valid?num(v)+'%':'—')+'</div><div class="bar" aria-hidden="true"><span style="width:'+v+'%"></span></div></div>'}
function hostView(){let h=data.host||{};return head('Host & releases','Resource usage and previous release snapshots.')+'<div class="cards">'+gauge('CPU',h.cpu)+gauge('Memory',h.memory)+gauge('Disk',h.disk)+card('Bot memory',h.processMemory||'—','Resident process memory','host')+'</div>'+panel('Runtime','Host as reported by the latest snapshot',h.name?'<h3>'+esc(h.name)+'</h3><p class="hint">'+esc(h.platform||'')+' · Uptime '+esc(h.uptime||'unknown')+'</p>':empty('No runtime details in this snapshot.'))+panel('Release history','Read-only records. This dashboard cannot pull code or run migrations.',table(['Time','Version','Details'],data.releases.map(r=>[esc(time(r.time)),detail(r.version,r),esc(r.detail)]),'No release records included.'))}
function settingsView(){return head('Data & settings','Choose a data source and personalize the console.')+'<div class="settings">'+panel('Telemetry source','A snapshot or journal export stays in this browser when imported.', '<p>Current source: <strong>'+esc(data.source)+'</strong> · '+esc(time(data.capturedAt))+'</p><div class="controls">'+button('Import snapshot or journal','import','primary')+button('Download current JSON','snapshot-export')+button('Reset to demo','reset')+'</div>')+panel('Local refresh','For the standalone Pi collector, serve a snapshot at the same origin.','<p>Automatic refresh reads <code>snapshot.json</code> every 30 seconds. It never opens a connection to MongoDB.</p>'+button(liveTimer?'Stop local refresh':'Start local refresh','live'))+panel('Appearance','Saved on this browser only.','<div class="controls">'+button('Dark','dark')+button('Light','light')+'</div>')+panel('Scope','Read-only by design.', '<p>There’s no live database access, write access, Git pull, or migration execution. Existing logs can show DB events, but full command history needs a telemetry source that records successful invocations.</p>')+'</div>'}
function render(){
 detailMap.clear();
 current=location.hash.slice(1);if(!Object.hasOwn(titles,current))current='overview';
 $('#crumb').textContent=titles[current];$$('nav a').forEach(a=>{if(a.dataset.page===current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 $('#mode').textContent={demo:'DEMO DATA',import:'IMPORTED SNAPSHOT',local:'LOCAL SNAPSHOT'}[mode];
 $('#source-footer').textContent=mode==='demo'?'Example telemetry · Not connected to Mika':'Captured '+time(data.capturedAt)+' · Read-only';
 $('#main').innerHTML=({overview,commands:commandView,connections:connectionView,database:dbView,logs:logsView,host:hostView,settings:settingsView}[current])();
}
function alertUser(s){let t=$('#toast');t.textContent=s;t.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('on'),5000)}
function theme(t){document.documentElement.dataset.theme=t;$('#theme').innerHTML=ico(t==='light'?'moon':'sun');setPref('mika-theme',t)}
function validTime(s){return typeof s==='string'&&Number.isFinite(Date.parse(s))}
function object(x){return x&&typeof x==='object'&&!Array.isArray(x)}
const str=(v,max=500)=>typeof v==='string'?v.slice(0,max):'';
function normalize(x){
 if(!object(x)||x.version!==1||!validTime(x.capturedAt))throw new Error('Expected snapshot version 1 and a valid capturedAt timestamp.');
 const ar=k=>Array.isArray(x[k])?x[k]:[];
 const logs=ar('logs').filter(l=>object(l)&&validTime(l.time)&&typeof l.message==='string').slice(0,15000).map(l=>({time:l.time,source:str(l.source,80)||'Mika process',level:['ok','info','warn','error'].includes(l.level)?l.level:'info',message:str(l.message,1000)}));
 const commands=ar('commands').filter(c=>object(c)&&validTime(c.time)&&typeof c.name==='string'&&['Success','Error'].includes(c.outcome)).slice(0,30000).map(c=>({time:c.time,name:str(c.name,80),outcome:c.outcome,ms:Number.isFinite(c.ms)&&c.ms>=0?c.ms:null}));
 const ss=services.map(([name,detail])=>{let p=ar('services').find(s=>object(s)&&s.name===name)||{};return {name,detail:str(p.detail,100)||detail,status:['Healthy','Degraded','Offline'].includes(p.status)?p.status:'Unknown',latency:Number.isFinite(p.latency)&&p.latency>=0?p.latency:null}});
 const collections=ar('collections').filter(c=>object(c)&&typeof c.name==='string'&&Array.isArray(c.documents)).slice(0,50).map(c=>({name:str(c.name,75),cluster:str(c.cluster,50)||'Snapshot',documents:c.documents.filter(object).slice(0,3000)}));
 const releases=ar('releases').filter(r=>object(r)&&validTime(r.time)&&typeof r.version==='string').slice(0,500).map(r=>({time:r.time,version:str(r.version,100),commit:str(r.commit,80),detail:str(r.detail)}));
 const h=object(x.host)?x.host:{};
 const host={...Object.fromEntries(['name','platform','uptime','processMemory'].map(k=>[k,str(h[k],120)])),...Object.fromEntries(['cpu','memory','disk'].map(k=>[k,Number.isFinite(h[k])?h[k]:null]))};
 for(let a of [logs,commands,releases])a.sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
 return {version:1,capturedAt:x.capturedAt,source:str(x.source,100)||'Imported snapshot',logs,commands,services:ss,collections,releases,host};
}
function journal(raw){
 const logs=[];let skipped=0;
 for(const line of raw.split(/\r?\n/)){if(!line.trim())continue;try{
   let x=JSON.parse(line);let t=x.__REALTIME_TIMESTAMP?new Date(Number(x.__REALTIME_TIMESTAMP)/1000).toISOString():x.time;
   let m=x.MESSAGE??x.message;if(!validTime(t)||typeof m!=='string'){skipped++;continue}
   let low=m.toLowerCase(), source=/(cache database|cache mongodb)/.test(low)?'MongoDB Cache':/\bdatabase\b|mongoose|mongodb/.test(low)?'MongoDB Main':/anilist/.test(low)?'AniList':/kitsu/.test(low)?'Kitsu':/discord|gateway/.test(low)?'Discord Gateway':'Mika process';
   let level=/reconnected|session resumed/.test(low)?'ok':/\berror\b|timed? out|failed|exception/.test(low)||Number(x.PRIORITY)<=3&&x.PRIORITY!=null?'error':/disconnect|rate limit|warning/.test(low)||String(x.PRIORITY)==='4'?'warn':'info';
   logs.push({time:t,source,level,message:m});
 }catch{skipped++}}
 if(!logs.length)throw new Error('No timestamped JSON lines found. Export the journal with journalctl -o json, or import a v1 JSON snapshot.');
 logs.sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
 return {snapshot:normalize({version:1,capturedAt:logs[0].time,source:'Imported journal',logs}),skipped};
}
function ingest(raw){
 let x;try{x=JSON.parse(raw)}catch{}
 if(object(x)&&Object.hasOwn(x,'version'))return {snapshot:normalize(x),skipped:0};
 return journal(raw);
}
function switchData(next,newMode){data=next;mode=newMode;view={logQ:'',logLevel:'All levels',logSource:'All sources',commandQ:'',commandStatus:'All outcomes',dbQ:'',dbIndex:0,dbPage:0};render()}
function download(name, body, type){let a=document.createElement('a');let u=URL.createObjectURL(new Blob([body],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function csvCell(s){s=String(s??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
async function pull(){let res=await fetch('snapshot.json',{cache:'no-store',credentials:'same-origin'});if(!res.ok)throw new Error('No local snapshot found.');const next=normalize(await res.json());if(!liveTimer)return;if(mode==='local'){data=next;if(!['INPUT','SELECT','BUTTON'].includes(document.activeElement?.tagName)&&!$('#detail').open)render()}else switchData(next,'local')}
function stopLive(){clearInterval(liveTimer);liveTimer=null}
function modal(text,value){$('#dialog-body').innerHTML='<h2 id="detail-title">'+esc(text)+'</h2><pre>'+esc(JSON.stringify(value,null,2))+'</pre>';$('#detail').showModal()}
$('#main').addEventListener('click',async e=>{
 let b=e.target.closest('button');if(!b)return;
 if(b.dataset.detail!=null){let d=detailMap.get(b.dataset.detail);if(d)modal(d.text,d.value);return}
 switch(b.dataset.act){
 case 'import':$('#file').click();break;
 case 'log-export':download('mika-events.csv','time,source,level,message\n'+getLogs().map(x=>[x.time,x.source,x.level,x.message].map(csvCell).join(',')).join('\n'),'text/csv');alertUser('Filtered events exported.');break;
 case 'snapshot-export':download('mika-snapshot.json',JSON.stringify(data,null,2),'application/json');break;
 case 'reset':stopLive();switchData(demo(),'demo');alertUser('Demo data restored.');break;
 case 'dark':case 'light':theme(b.dataset.act);alertUser('Appearance updated.');break;
 case 'live':if(liveTimer){stopLive();render();alertUser('Local refresh stopped.')}else{liveTimer=setInterval(()=>pull().catch(()=>alertUser('Local refresh unavailable. Showing the last snapshot.')),30000);try{await pull();alertUser('Local refresh enabled.')}catch{stopLive();render();alertUser('No valid snapshot.json found at this dashboard’s address.')}}break;
 case 'db-prev':case 'db-next':view.dbPage+=b.dataset.act==='db-next'?1:-1;$('#dbresults').innerHTML=dbResults();$('#dbresults table')?.closest('.table-wrap')?.focus();break;
 }
});
$('#main').addEventListener('input',e=>{let {id,value}=e.target;if(id==='logQ'){view.logQ=value;$('#logresults').innerHTML=logTable(getLogs().slice(0,100))}if(id==='commandQ'){view.commandQ=value;$('#cmdresults').innerHTML=commandResults()}if(id==='dbQ'){view.dbQ=value;view.dbPage=0;$('#dbresults').innerHTML=dbResults()}});
$('#main').addEventListener('change',e=>{let {id,value}=e.target;if(id==='range'){range=Number(value);render();$('#range').focus()}else if(['logLevel','logSource','commandStatus','dbIndex'].includes(id)){view[id]=id==='dbIndex'?Number(value):value;if(id==='dbIndex'){view.dbPage=0;$('#dbresults').innerHTML=dbResults()}else if(id==='commandStatus')$('#cmdresults').innerHTML=commandResults();else $('#logresults').innerHTML=logTable(getLogs().slice(0,100))}});
$('#file').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>10*1024*1024)throw new Error('Choose a file under 10 MB.');let {snapshot,skipped}=ingest(await f.text());stopLive();switchData(snapshot,'import');alertUser('Imported '+f.name+(skipped?' · Skipped '+skipped+' unrecognized lines.':'.'));}catch(err){alertUser(err.message)}});
$('#theme').onclick=()=>theme(document.documentElement.dataset.theme==='light'?'dark':'light');
$('#import').innerHTML=ico('upload');$('#import').onclick=()=>$('#file').click();$$('i[data-icon]').forEach(e=>e.innerHTML=ico(e.dataset.icon));
addEventListener('hashchange',()=>{render();$('#main').focus({preventScroll:true});window.scrollTo(0,0)});
theme(getPref('mika-theme','dark'));render();
