type SeasonInfo={id:string,label:string,clubs:string[],ids?:number[]}
type ArchiveEntry=SeasonInfo & {start:number,end:number}
interface Window {archiveIndex:ArchiveEntry[],archivePack?:Record<string,string>}
let catalog:SeasonInfo[]=[]
const aliases:Record<string,string>={
  'Молот-Прикамье':'Молот','ХК Рязань':'Рязань-ВДВ','Горняк':'Горняк-УГМК','Мечел':'Челмет',
  'СКА-Нева':'СКА-ВМФ','СКА-Карелия':'СКА-ВМФ','ВМФ-Карелия':'СКА-ВМФ','ХК ВМФ':'СКА-ВМФ',
  'Казцинк-Торпедо':'Торпедо У-К','Ариада-Акпарс':'Ариада','Ариада-НХ':'Ариада'
}
const clubKey=(name:string)=>aliases[name]??name
const relativeClub=(s:Season,name?:string)=>name?s.teams.find(t=>clubKey(t.name)===clubKey(name)):undefined
const hasClub=(s:SeasonInfo,name:string)=>s.clubs.some(n=>clubKey(n)===clubKey(name))
const loadedSeason=(id:string)=>seasons.find(s=>s.id===id)
const seasonOption=(s:Season)=>String(catalog.findIndex(item=>item.id===s.id))
const previousSeason=(s:Season)=>loadedSeason(catalog[+seasonOption(s)+1]?.id)
function comparisonSeason(t:Team,id?:string){
  const options=seasons.filter(s=>s!==season&&relativeClub(s,t.name))
  return options.find(s=>s.id===id)??options.find(s=>s.label<season.label)??options[0]
}
const pending=new Map<string,Promise<void>>()
function initArchive(){
  catalog=seasons.map(s=>({id:s.id,label:s.label,clubs:s.teams.map(t=>t.name)}))
  catalog.push(...window.archiveIndex.filter(item=>!loadedSeason(item.id)).sort((a,b)=>b.label.localeCompare(a.label)))
  select.innerHTML=catalog.map((s,i)=>`<option value="${i}">Сезон ${s.label}</option>`).join('')
}
function seasonAvailability(reason?:(item:SeasonInfo)=>string){
  for(const option of select.options){
    const item=catalog[+option.value]
    const note=reason?.(item)??''
    if(!note&&!option.disabled)continue
    option.disabled=!!note
    option.textContent='Сезон '+item.label
    if(note){
      const label=document.createElement('span')
      label.textContent=' · '+note
      option.append(label)
    }
  }
}
async function unpackSeason(id:string,block:string){
  const bytes=Uint8Array.from(atob(block),c=>c.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const s:Season=await new Response(stream).json()
  if(s.id!==id)throw Error(id)
  for(const t of s.teams)t.winPoints=s.winPoints
  return s
}
async function readArchive(entries:ArchiveEntry[]){
  // The local file preview and the fallback snapshot already have all blocks.
  if(window.archivePack){
    const pack=window.archivePack
    return Promise.all(entries.map(e=>unpackSeason(e.id,pack[e.id])))
  }
  const start=entries[0].start,end=entries.at(-1)!.end
  const text=await snapshotRange(start,end)
  return Promise.all(entries.map(e=>unpackSeason(e.id,text.slice(e.start-start,e.end-start+1))))
}
async function loadSeasons(items:SeasonInfo[]){
  const ids=new Set(items.map(item=>item.id))
  // Adjacent blocks share one request, including the full history page.
  const groups:ArchiveEntry[][]=[]
  let group:ArchiveEntry[]|undefined
  for(const entry of window.archiveIndex){
    if(!ids.has(entry.id)||pending.has(entry.id)||loadedSeason(entry.id)){group=undefined;continue}
    if(!group)groups.push(group=[])
    group.push(entry)
  }
  for(const entries of groups){
    const task=readArchive(entries).then(batch=>{
      seasons.push(...batch)
      seasons.sort((a,b)=>b.label.localeCompare(a.label))
    }).finally(()=>entries.forEach(e=>pending.delete(e.id)))
    for(const e of entries)pending.set(e.id,task)
  }
  await Promise.all([...ids].map(id=>pending.get(id)))
  if(items.some(s=>!loadedSeason(s.id)))throw Error('Сезон отсутствует в архиве')
}
let routeVersion=0
async function withSeasons(items:SeasonInfo[],show:()=>void){
  const version=++routeVersion
  const status=el('#archive-status')
  status.hidden=true
  const missing=items.filter(s=>!loadedSeason(s.id))
  if(missing.length){
    status.hidden=false
    status.textContent='Загружаем архив ВХЛ…'
    try{await loadSeasons(missing)}
    catch{
      if(routeVersion!==version)return
      status.innerHTML='Не удалось загрузить архив. <button class="map-jump">Повторить</button>'
      status.querySelector('button')!.onclick=()=>withSeasons(items,show)
      return
    }
    if(version!==routeVersion)return
    status.hidden=true
  }
  show()
}
function chooseSeason(){
  const item=catalog[+select.value]
  withSeasons([item],()=>{
    const next=loadedSeason(item.id)!
    if(!clubPage.hidden)return changeClubSeason(next)
    season=next
    pair=[0,1]
    query.value=''
    if(view==='clubs')history.replaceState(null,'',inAttendance()?attendanceHref(next,location.hash.split('/')[2]==='playoffs'):'#standings/'+next.id)
    if(view==='compare')history.replaceState(null,'',comparisonHref())
    render()
  })
}
function openRoute(){
  const [route,id,code,section,params]=location.hash.split('/')
  const item=catalog.find(s=>s.id===id)
  const items=item?[item]:[]
  if(route==='#history')items.push(...catalog)
  if(route==='#player')items.push(...catalog.filter(s=>s.ids?.includes(Number(code))))
  if(route==='#club'&&item){
    const previous=catalog[catalog.indexOf(item)+1]
    if(section==='opponents'&&previous)items.push(previous)
    if(section==='seasons'||section==='analytics'&&!params){
      const team=loadedSeason(id)?.teams.find(t=>t.code===code)
      if(!loadedSeason(id))return void withSeasons([item],openRoute)
      if(team){
        const alternatives=catalog.filter(s=>s!==item&&hasClub(s,team.name))
        const other=alternatives.find(s=>s.id===params?.split('-')[2])??alternatives.find(s=>s.label<item.label)??alternatives[0]
        if(other)items.push(other)
      }
    }
  }
  withSeasons(items,()=>{
    el('.season').hidden=route==='#history'
    if(route==='#history')return historyPage()
    if((route==='#standings'||route==='#compare'||route==='#attendance')&&item){
      leaveClub()
      season=loadedSeason(id)!
      select.value=seasonOption(season)
      const ids=[code,section].map(id=>season.teams.findIndex(t=>t.code===id))
      pair=ids.every(i=>i>=0)&&ids[0]!==ids[1]?ids:[0,1]
      view=route==='#compare'?'compare':'clubs'
      query.value=''
      el('#listing .scroll').scrollLeft=0
      render()
      return
    }
    if(!route&&el('#listing').classList.contains('attendance')&&clubPage.hidden)render()
    if(!route&&view==='compare') {
      view='clubs'
      render()
    }
    routeClub()
  })
}
type Entry={s:Season,t:Team}
const historyHref=(s:Season,t:Team)=>`#history/${s.id}/${t.code}`
const seriesHref=(a:Entry,b:Entry)=>historyHref(a.s,a.t)+'/'+b.s.id+'/'+b.t.code
function historyPage(){
  leaveClub()
  each('#league-title,#listing,#comparison,#leaders',node=>node.hidden=true)
  highlightView('history')
  el('#club-title').hidden=clubPage.hidden=false
  const byName=new Map<string,Entry[]>()
  for(const s of seasons)for(const t of s.teams){
    const key=clubKey(t.name)
    if(!byName.has(key))byName.set(key,[])
    byName.get(key)!.push({s,t})
  }
  const names=[...byName.keys()].sort((a,b)=>displayText(a).localeCompare(displayText(b),'ru'))
  const find=(id:string,code:string)=>{
    const t=loadedSeason(id)?.teams.find(team=>team.code===code)
    if(t)return clubKey(t.name)
  }
  const [,id,code,otherId,otherCode]=location.hash.split('/')
  const key=find(id,code)??(byName.has('Югра')?'Югра':names[0])
  const entries=byName.get(key)!
  const first=entries[0]
  const rival=find(otherId,otherCode)
  const second=rival&&rival!==key?rival:key!=='Рубин'&&byName.has('Рубин')?'Рубин':names.find(n=>n!==key)!
  const entry=(n:string)=>byName.get(n)![0]
  const table='#history',club=historyHref(first.s,first.t),series=seriesHref(first,entry(second))
  const records='#history/records'
  const active=id==='records'?records:otherId?series:id?club:table
  const nav=sectionSwitch('Архив ВХЛ',active,[
    {label:'Сводная таблица',short:'Таблица',icon:'trophy',href:table},
    {label:'История и рекорды',short:'Клуб',icon:'trend',href:club},
    {label:'Личные встречи',short:'Встречи',icon:'compare',href:series},
    {label:'Рекорды лиги',short:'Рекорды',icon:'star',href:records}
  ])
  const title=active===records?'Рекорды лиги':active===table?'История ВХЛ':active===club?key:key+' — '+second
  document.title=displayText(title)+(active===table?' · Хоккейная Югра':' · История ВХЛ')
  el('#club-title').innerHTML=`<a href="#standings/${season.id}" class="back">← К таблице сезона</a><h1>${h(title)}</h1>
    <p class="league-caption">Регулярные чемпионаты и плей-офф · ${seasons.at(-1)!.label} — ${seasons[0].label}</p>`
  el<HTMLAnchorElement>('#source').href='https://vhlru.ru/stats/teams/'
  const options=(chosen:string,except?:string)=>names.filter(n=>n!==except).map(n=>`<option value="${escapeHtml(n)}" ${chosen===n?'selected':''}>${h(n)}</option>`).join('')
  const controls=`<div class="club-controls">
    <select aria-label="Клуб в архиве" id="archive-club">${options(key)}</select>
    ${active===series?`<select aria-label="Соперник в архиве" id="archive-opponent">${options(second,key)}</select>`:''}</div>`
  if(active===records)leagueRecords(nav,code==='playoffs'||code==='total'?code:'regular')
  else if(active===table)historyStandings(nav,byName)
  else{
    if(active===club)clubHistory(nav,controls,entries)
    else meetingHistory(nav,controls,first.t,entry(second).t)
    el('#archive-club').onchange=e=>{
      const name=(e.target as HTMLSelectElement).value
      const a=entry(name)
      location.hash=active===club?historyHref(a.s,a.t):seriesHref(a,entry(name===second?key:second))
    }
    if(active===series)el('#archive-opponent').onchange=e=>location.hash=seriesHref(first,entry((e.target as HTMLSelectElement).value))
  }
  window.scrollTo(0,0)
}

function historyStandings(nav:string,clubs:Map<string,Entry[]>){
  const years=seasons.map(s=>`<option value="${s.id}">${s.label}</option>`).join('')
  clubPage.innerHTML=`<article class="panel box archive">${nav}
    <div class="box-title"><h2>Клубы за все сезоны</h2>
      <div class="club-controls"><select aria-label="Этап в сводной таблице" id="archive-stage"><option value="">Регулярный чемпионат</option><option value="playoffs">Плей-офф</option></select>
        <input type="search" id="archive-search" placeholder="Клуб или хоккеист" aria-label="Поиск клуба или хоккеиста в архиве">
        <select id="archive-year" aria-label="Таблица сезона"><option value="">Открыть сезон</option>${years}</select></div></div>
    <p class="analysis-note" id="regular-note">Учитываем очки по правилам каждого сезона. До 2018/19 победа в основное время давала 3 очка, затем 2. Процент очков учитывает эту разницу. Выберите заголовок для сортировки.</p>
    <p class="analysis-note" id="po-note" hidden>Только матчи плей-офф. В сезоне 2019/20 розыгрыш прерван без вручения кубка.</p>
    <div class="scroll"><table class="analysis-table" id="all-time" aria-label="Сводная таблица ВХЛ"><thead></thead><tbody></tbody></table></div>
    <details><summary>Как объединены названия</summary>${[...new Set(Object.values(aliases))].map(n=>`<p>${n} · ${Object.keys(aliases).filter(a=>aliases[a]===n).join(', ')}</p>`).join('')}</details></article>`
  const regular=[...clubs].map(([name,entries])=>{
    const sum=(fn:(t:Team)=>number)=>entries.reduce((a,{t})=>a+fn(t),0)
    const points=sum(t=>t.all.points),possible=sum(t=>maximum(t)*t.all.games)
    const games=sum(t=>t.all.games),wins=sum(t=>t.all.w+t.all.otw+t.all.sw)
    const gf=sum(t=>t.all.gf),ga=sum(t=>t.all.ga)
    return {name,entries,values:[entries.length,games,wins,games-wins,gf,ga,gf-ga,points,100*points/possible,Math.min(...entries.map(e=>e.t.all.rank))]}
  })
  const post=regular.map(r=>({...r,values:careerPlayoffs(r.entries)})).filter(r=>r.values[0])
  const stage=el<HTMLSelectElement>('#archive-stage')
  const regularTitles=['Сезоны','Игры','Победы','Поражения','ЗШ','ПШ','+/−','Очки','% очков','Лучшее место']
  let order=7,asc=false
  const search=el<HTMLInputElement>('#archive-search')
  function renderRows(){
    const rows=stage.value?post:regular
    const titles=stage.value?['Сезоны','Игры','Победы','Поражения','ЗШ','ПШ','+/−','Кубки','% побед','Финалы']:regularTitles
    el('#regular-note').hidden=!!stage.value
    el('#po-note').hidden=!stage.value
    el('#all-time thead').innerHTML=`<tr><th>Клуб</th>${titles.map((title,i)=>`<th ${i===order?`aria-sort="${asc?'ascending':'descending'}"`:''}><button data-archive-sort="${i}">${title}${i===order?icon('arrow'):''}</button></th>`).join('')}</tr>`
    const list=rows.filter(r=>[r.name,...r.entries.map(e=>e.t.name)].some(n=>clubSearch(n).toLowerCase().includes(search.value.trim().toLowerCase())))
    list.sort((a,b)=>(a.values[order]-b.values[order])*(asc?1:-1)||displayText(a.name).localeCompare(displayText(b.name),'ru'))
    el('#all-time tbody').innerHTML=list.map(({name,entries,values},i)=>{
      const {s,t}=entries[0]
      const cups=trophyList(entries)
      return `<tr class="${cups?'gold':''}"><td><a href="${historyHref(s,t)}">${i+1}. ${logo(t)}${h(name)}${cups?`<span class="cup-group">${cups}</span>`:''}</a></td>
        ${values.map((v,j)=>`<td class="${j===order?'archive-sort':''}">${j===8?decimal(v)+'%':j===6?signed(v):v}</td>`).join('')}</tr>`
    }).join('')||'<tr><td colspan="11">Клуб не найден</td></tr>'
    each('[data-archive-sort]',b=>b.onclick=()=>{
      const i=Number(b.dataset.archiveSort)
      asc=i===order?!asc:!stage.value&&i===9
      order=i
      renderRows()
    })
  }
  stage.onchange=()=>{
    order=7
    asc=false
    search.placeholder=stage.value?'Поиск клуба':'Клуб или хоккеист'
    search.dispatchEvent(new Event('input'))
  }
  const people=new Map<string,{name:string,role:string,clubs:Set<string>,years:Set<string>,href:string}>()
  for(const s of seasons)for(const t of s.teams)for(const p of t.players){
    if(!p.stats?.[0])continue
    const player=people.get(p.id)??{name:p.name,role:roleLabel[p.role],clubs:new Set<string>(),years:new Set<string>(),href:profileHref(p.id,undefined,s)}
    player.clubs.add(t.name)
    player.years.add(s.label)
    people.set(p.id,player)
  }
  const output=document.createElement('div')
  el('.archive .box-title').after(output)
  search.oninput=()=>{
    renderRows()
    const q=playerQuery(search.value)
    const results=stage.value||q.length<2?[]:[...people.values()].filter(p=>playerQuery(p.name).includes(q))
    output.innerHTML=results.length?`<h3>Хоккеисты · ${results.length}</h3>
      ${results.slice(0,15).map(p=>`<a class="career-link" href="${p.href}"><b>${h(p.name)}</b>
        <small>${h(p.role)} · ${h([...p.clubs].join(' · '))}</small><small>${[...p.years].reverse().join(' · ')}</small></a>`).join('')}
      ${results.length>15?'<small>Показаны первые 15. Уточните фамилию или имя.</small>':''}`:''
  }
  el('#archive-year').onchange=e=>location.hash=(stage.value?'#playoffs/':'#standings/')+(e.target as HTMLSelectElement).value
  renderRows()
}

function clubHistory(nav:string,controls:string,entries:Entry[]){
  const timeline=[...entries].reverse()
  const choices={efficiency:'% очков',rank:'Место',gfAvg:'Заброшено за игру',gaAvg:'Пропущено за игру',winRate:'% побед'}
  type Field=keyof typeof choices
  const record=(title:string,score:(t:Team)=>number,formatValue=(n:number)=>String(n))=>{
    const value=Math.max(...entries.map(({t})=>score(t)))
    const years=timeline.filter(({t})=>score(t)===value)
    return `<div><small>${title}</small><strong>${formatValue(value)}</strong>
      <small>${years.map(({s,t})=>`<a href="${clubHref(t,'overview',s)}">${s.label}</a>`).join(' · ')}</small></div>`
  }
  const best=entries.flatMap(({s,t})=>s.matches.filter(g=>won(t,g)&&!g.technical).map(g=>({g,t,s})))
    .sort((a,b)=>Math.abs(b.g.a-b.g.b)-Math.abs(a.g.a-a.g.b))[0]
  const scorers=new Map<string,{name:string,points:number,goals:number,games:number,href:string}>()
  for(const {s,t} of entries)for(const p of t.players){
    if(!p.role||!p.stats?.[0])continue
    const item=scorers.get(p.id)??{name:p.name,points:0,goals:0,games:0,href:profileHref(p.id,undefined,s)}
    item.games+=statNumber(p,0)
    item.goals+=statNumber(p,1)
    item.points+=statNumber(p,3)
    scorers.set(p.id,item)
  }
  const top=[...scorers.values()].sort((a,b)=>b.points-a.points||b.goals-a.goals).slice(0,5)
  const latest=entries[0]
  clubPage.innerHTML=`<article class="panel box archive">${nav}
    <div class="box-title"><h2>Динамика по сезонам</h2>${controls}</div>
    <div class="club-controls"><select aria-label="Показатель по сезонам" id="history-field">
      ${Object.entries(choices).map(([field,label])=>`<option value="${field}">${label}</option>`).join('')}</select>
      ${entries.length>1?`<a class="map-jump" href="${clubHref(latest.t,'seasons',latest.s)}">Сравнить сезоны</a>`:''}</div>
    <div id="club-timeline"></div>
    <small>Динамика, рекорды и бомбардиры учитывают только регулярные чемпионаты. Текущий чемпионат учтён на дату обновления.</small></article>
    <article class="panel box archive"><div class="box-title"><h2>Рекорды клуба в ВХЛ</h2></div>
      <div class="archive-kpi">
        ${record('Лучшее место',t=>-t.all.rank,n=>-n+'-е')}
        ${record('Доля очков',t=>metrics(t,'all').efficiency,n=>decimal(n)+'%')}
        ${record('Побед за сезон',t=>metrics(t,'all').wins)}
        ${record('Шайб за сезон',t=>t.all.gf)}
        ${record('Сухих матчей',t=>t.all.clean)}
      </div>
      ${best?`<p class="analysis-note">Самая крупная победа · ${best.s.label} · ${externalLink(`https://vhlru.ru/report/${best.s.id}/?idgame=${best.g.game}`,h(result(best.g)),'map-jump')}</p>`:''}
      <h3>Лучшие бомбардиры за клуб</h3>
      ${top.map(p=>`<a class="archive-scorer" href="${p.href}"><b>${h(p.name)}</b><small>${gameCount(p.games)} · ${p.goals} + ${p.points-p.goals}</small><strong>${p.points}</strong></a>`).join('')}</article>
    <article class="panel box archive"><div class="box-title"><h2>Все выступления</h2>
      <div class="club-controls"><select id="performance-stage" aria-label="Этап выступлений"><option value="">Регулярный чемпионат</option><option value="playoffs">Плей-офф</option></select></div></div>
    <div id="performances">
    <div class="scroll"><table class="analysis-table"><thead><tr><th>Сезон</th><th>Клуб</th><th>Место</th><th>Игры</th><th>Победы</th><th>Шайбы</th><th>Очки</th><th>% очков</th></tr></thead>
    <tbody>${entries.map(({s,t})=>{
      const v=metrics(t,'all')
      return `<tr class="${champion(s,t)?'gold':''}"><td><a href="${clubHref(t,'overview',s)}">${s.label}${cupFor(s,t)}</a></td><td>${h(t.name)}</td><td>${v.rank}</td><td>${v.games}</td><td>${v.wins}</td><td>${v.gf}–${v.ga}</td><td>${v.points}</td><td>${decimal(v.efficiency)}%</td></tr>`
    }).join('')}</tbody></table></div></div></article>`
  const block=el('#performances'),regular=block.innerHTML
  const picker=el<HTMLSelectElement>('#performance-stage')
  picker.onchange=()=>{
    const rows=entries.map(({s,t})=>{
      const r=playoffRecord(s,t)
      if(!r.games)return ''
      return `<tr class="${champion(s,t)?'gold':''}"><td><a href="${playoffHref(s,t)}">${s.label}${cupFor(s,t)}</a></td>
        <td>${h(t.name)}</td><td>${r.stage}${s.id==='872'?' · розыгрыш прерван':''}</td><td>${r.games}</td><td>${r.wins}</td>
        <td>${r.games-r.wins}</td><td>${r.gf}–${r.ga}</td><td>${decimal(100*r.wins/r.games)}%</td></tr>`
    }).join('')
    block.innerHTML=!picker.value?regular:rows?`<div class="scroll"><table class="analysis-table"><thead><tr>
      <th>Сезон</th><th>Клуб</th><th>Стадия</th><th>Игры</th><th>Победы</th><th>Поражения</th><th>Шайбы</th><th>% побед</th>
      </tr></thead><tbody>${rows}</tbody></table></div>`:'<p>Пока нет матчей плей-офф.</p>'
  }
  const field=el<HTMLSelectElement>('#history-field')
  function draw(){
    const key=field.value as Field
    const values=timeline.map(({t})=>metrics(t,'all')[key])
    drawTrend(el('#club-timeline'),{label:choices[key],lines:[{label:choices[key],color:trendGreen,values}],
      ticks:i=>timeline[i].s.label.slice(2),caption:i=>timeline[i].s.label+' · '+timeline[i].t.name,
      format:v=>format(key,v),percent:key==='efficiency'||key==='winRate',rank:key==='rank'})
  }
  field.onchange=draw
  draw()
}
function seriesMetric(label:string,left:number,right:number,showGames=false) {
  const total=left+right
  const count=showGames?`<small> · ${gameCount(total)}</small>`:''
  return `<div class="series-metric">
    <b>${left}</b><span>${label}${count}</span><b>${right}</b>
    ${comparisonBar(left,right)}
  </div>`
}

function meetingHistory(nav:string,controls:string,left:Team,right:Team) {
  const first=clubKey(left.name),second=clubKey(right.name)
  const games=seasons.flatMap(s=>{
    const a=relativeClub(s,first),b=relativeClub(s,second)
    if(!a||!b)return []
    return allGames(s).filter(g=>g.home===a.name&&g.away===b.name||g.home===b.name&&g.away===a.name).map(g=>({s,a,b,g}))
  })
  const years=[...new Set(games.map(g=>g.s))]
  clubPage.innerHTML=`<article class="panel box archive">${nav}
    <div class="box-title"><h2>Очные встречи</h2>${controls}</div>
    <div class="club-controls">
      <select aria-label="Сезон встреч" id="series-year"><option value="">Все сезоны</option>
      ${years.map(y=>`<option value="${y.id}">${y.label}</option>`).join('')}</select>
      <select aria-label="Этап встреч" id="series-stage">${stageOptions}</select>
      <select aria-label="Площадка первой команды" id="series-venue"><option value="">Все площадки</option><option value="home">Дома</option><option value="away">На выезде</option></select>
    </div><div id="series-result" aria-live="polite"></div></article>`
  const stage=el<HTMLSelectElement>('#series-stage')
  const year=el<HTMLSelectElement>('#series-year'),venue=el<HTMLSelectElement>('#series-venue')
  function show(){
    const list=games.filter(({s,g,a})=>inStage(g,stage.value)&&(!year.value||year.value===s.id)&&(!venue.value||g[venue.value as 'home'|'away']===a.name))
    const n=list.length
    const victories=(label:string,extra?:string)=>{
      const subset=extra?list.filter(({g})=>g.extra===extra):list
      const wins=subset.filter(({g,a})=>won(a,g)).length
      return seriesMetric(label,wins,subset.length-wins,!!extra)
    }
    const gf=list.reduce((v,{g,a})=>v+(g.home===a.name?g.a:g.b),0)
    const ga=list.reduce((v,{g,a})=>v+(g.home===a.name?g.b:g.a),0)
    el('#series-result').innerHTML=n?`<div class="series-summary">
      <div class="series-teams">
        <strong>${logo(left)}${h(first)}</strong><small>${gameCount(n)}</small><strong>${h(second)}${logo(right)}</strong>
      </div>
      ${victories('Все победы')}
      ${seriesMetric('Шайбы',gf,ga)}
      ${victories('Победы в овертайме','ОТ')}
      ${victories('Победы по буллитам','Б')}
    </div>
      ${list.map(({s,a,g})=>externalLink(reportHref(s,g),
        `<small>${s.label} · ${h(g.day)}${g.round?`<span class="po-mark">${stageLabel(g)}</span>`:''}</small><span>${h(g.home)}</span><b class="${won(a,g)?'positive':'negative'}">${finalScore(g)} ${g.extra}</b><span>${h(g.away)}</span>${icon('external')}`,'series-match')).join('')}`:
      '<p>По выбранным условиям встреч нет.</p>'
  }
  stage.onchange=year.onchange=venue.onchange=show
  show()
}
