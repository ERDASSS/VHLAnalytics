const attendanceSource=(post:boolean)=>'https://vhlru.ru/calendar/'+(post?season.playoffs?.id??season.id:season.id)+'/0/'
const inAttendance=()=>location.hash.startsWith('#attendance/')&&view==='clubs'
const attendanceHref=(s:Season,post=false,t?:Team,month='')=>
  (t?clubHref(t,'attendance',s):'#attendance/'+s.id)+(post?'/playoffs':month?'/regular':'')+(month?'/'+month:'')
const crowdNumber=(n:number)=>Number.isFinite(n)?Math.round(n).toLocaleString('ru-RU'):'—'
const spectators=(n:number)=>crowdNumber(n)+' '+plural(Math.round(n),'зритель','зрителя','зрителей')
const crowdChange=(n:number)=>Number.isFinite(n)?(n>0?'+':'')+crowdNumber(n):'—'
const crowdPercent=(n:number)=>Number.isFinite(n)?(n>0?'+':'')+decimal(n,1)+'%':'—'
const monthKey=(g:Game)=>new Date(fixtureDay(season,g)*dayMs).toISOString().slice(0,7)
function monthName(key:string){
  const name=new Date(key+'-01T00:00Z').toLocaleString('ru-RU',{month:'long',timeZone:'UTC'})
  return name[0].toUpperCase()+name.slice(1)
}
function previousMonth(key:string){
  const date=new Date(key+'-01T00:00Z')
  date.setUTCMonth(date.getUTCMonth()-1)
  return date.toISOString().slice(0,7)
}
function crowdContext(t?:Team){
  const [stage,filter]=location.hash.split('/').slice(t?4:2)
  const post=stage==='playoffs'
  const games=(post?season.playoffs?.matches??[]:season.matches).filter(g=>!g.technical)
  const months=[...new Set(games.map(monthKey))].sort().reverse()
  const month=months.includes(filter)?filter:''
  const current=month||months[0]||''
  const previous=current?previousMonth(current):''
  return {games,post,months,month,current,previous}
}
type CrowdContext=ReturnType<typeof crowdContext>
type CountedGame=Game & {attendance:number}
const counted=(g:Game):g is CountedGame=>g.attendance!=null&&Number.isInteger(g.attendance)&&g.attendance>=0
function crowdStats(games:Game[]){
  const known=games.filter(counted)
  const total=known.reduce((sum,g)=>sum+g.attendance,0)
  const sorted=[...known].sort((a,b)=>a.attendance-b.attendance)
  return {known,played:games.length,count:known.length,total:known.length?total:NaN,avg:total/known.length,
    min:sorted[0]?.attendance??NaN,max:sorted.at(-1)?.attendance??NaN,highest:sorted.at(-1)}
}
function crowdRow(ctx:CrowdContext,team?:Team){
  const home=ctx.games.filter(g=>!team||g.home===team.name)
  const forMonth=(key:string)=>home.filter(g=>monthKey(g)===key)
  const selected=ctx.month?forMonth(ctx.month):home
  const stats=crowdStats(selected)
  const current=ctx.month?stats.avg:crowdStats(forMonth(ctx.current)).avg
  const previous=crowdStats(forMonth(ctx.previous)).avg
  return {...stats,current,previous,change:Math.round(current)-Math.round(previous),
    percent:previous>0?100*(current-previous)/previous:NaN}
}
function monthPicker(ctx:CrowdContext){
  return `<select aria-label="Месяц посещаемости" class="crowd-month"><option value="">Весь сезон</option>
    ${ctx.months.map(key=>`<option value="${key}" ${key===ctx.month?'selected':''}>${monthName(key)} ${key.slice(0,4)}</option>`).join('')}</select>`
}
function compareMonths(ctx:CrowdContext){
  return ctx.current?monthName(ctx.current)+' и '+monthName(ctx.previous).toLowerCase():'Нет домашних матчей'
}
type ArenaGame=CountedGame & {arena:NonNullable<Game['arena']>}
const arenaGames=(games:CountedGame[])=>games.filter((g):g is ArenaGame=>!!g.arena)
const arenaPercent=(n:number)=>Number.isFinite(n)?decimal(n)+'%':'—'
function arenaStats(games:ArenaGame[]){
  const mean=(fn:(g:ArenaGame)=>number)=>games.reduce((sum,g)=>sum+fn(g),0)/games.length
  return {sample:games.length,fill:mean(g=>100*g.attendance/g.arena.seats),
    reach:mean(g=>1000*g.attendance/g.arena.population),
    seats:mean(g=>g.arena.seats),population:mean(g=>g.arena.population)}
}
function arenaIndex(club:ReturnType<typeof arenaStats>,base:ReturnType<typeof arenaStats>){
  return base.fill>0&&base.reach>0?100*Math.sqrt((club.fill/base.fill)*(club.reach/base.reach)):NaN
}
function arenaBaseline(ctx:CrowdContext){
  return arenaStats(arenaGames(crowdRow(ctx).known))
}
const arenaMethod=()=>`<p>Индекс 100 соответствует средним показателям ВХЛ за выбранный период и этап. Индекс выше 100 означает, что сочетание заполняемости и посещаемости на 1 000 жителей выше уровня лиги.</p>
  <p>Для каждого матча делим число зрителей на вместимость арены и на население города игры. Вторую величину умножаем на 1 000. Затем усредняем каждый показатель по матчам клуба и отдельно по всем матчам лиги с известной ареной.</p>
  <p>Индекс = 100 × √((заполняемость клуба / заполняемость лиги) × (зрители на 1 000 у клуба / зрители на 1 000 в лиге)). Веса равны. Это расчёт сайта. Зрители могут приезжать из других городов.</p>
  <p>Население городов по ${externalLink('https://rosstat.gov.ru/vpn/2020/Tom1_Chislennost_i_razmeshchenie_naseleniya','переписи 2021 года ↗')}. Площадки с сезона 2021/22 по трансляциям ВХЛ. Справочная вместимость по данным ${externalLink('https://vhlru.ru/teams/','ВХЛ ↗')} и ${externalLink('https://www.championat.ru/hockey/_highleague/tournament/6704/stadiums/','«Чемпионата» ↗')}. Она может отличаться от числа доступных мест в день игры. Значения выше 100% сохраняем.</p>`
function clubArenaPanel(ctx:CrowdContext,known:CountedGame[]){
  const games=arenaGames(known)
  if(!games.length)return '<p class="analysis-note">Нет подтверждённых площадок для расчёта индекса за этот период.</p>'
  const row=arenaStats(games),base=arenaBaseline(ctx)
  const venues=new Map<string,ArenaGame[]>()
  for(const g of games){
    const name=g.arena.name
    if(!venues.has(name))venues.set(name,[])
    venues.get(name)!.push(g)
  }
  return `<section class="arena-panel">
    <div class="arena-metrics">
      <div><small>Индекс посещаемости</small><b>${crowdNumber(arenaIndex(row,base))}</b><small>Ориентир ВХЛ · 100</small></div>
      <div><small>Заполняемость</small><b>${arenaPercent(row.fill)}</b><small>ВХЛ · ${arenaPercent(base.fill)}</small></div>
      <div><small>На 1 000 жителей</small><b>${decimal(row.reach,2)}</b><small>ВХЛ · ${decimal(base.reach,2)}</small></div>
    </div>
    ${[...venues].map(([name,list])=>`<div class="arena-row"><div><b>${h(name)}</b>
      <small>${crowdNumber(list[0].arena.seats)} мест · ${crowdNumber(list[0].arena.population)} жителей · ${gameCount(list.length)}</small></div>
      <strong>${arenaPercent(arenaStats(list).fill)}</strong></div>`).join('')}
    <details><summary>Как считаем индекс · ${games.length} из ${known.length} игр</summary>${arenaMethod()}</details>
  </section>`
}
function attendanceOverview(t:Team){
  const stats=crowdStats(matches(t,'home').filter(g=>!g.technical))
  if(!stats.count)return ''
  return `<article class="panel box crowd-overview">
    <div class="box-title"><h2>Посещаемость домашних матчей</h2><a href="${attendanceHref(season,false,t)}">График и статистика →</a></div>
    <div class="crowd-kpis">${crowdKpis(stats)}</div></article>`
}
function crowdKpis(stats:ReturnType<typeof crowdStats>){
  return (['avg','min','max','total'] as const).map((k,i)=>`<div><small>${['Средняя','Минимум','Максимум','Всего зрителей'][i]}</small>
    <b>${crowdNumber(stats[k])}</b></div>`).join('')
}
function attendanceClub(t:Team,root:HTMLElement){
  const ctx=crowdContext(t)
  el<HTMLAnchorElement>('#source').href=attendanceSource(ctx.post)
  const info=crowdRow(ctx,t)
  const games=info.known.slice().reverse()
  const stage=(post:boolean)=>attendanceHref(season,post,t)
  const summary=info.count?`<div class="crowd-kpis">${crowdKpis(info)}</div>
    <div class="crowd-compare"><span>${monthName(ctx.current)} <b>${crowdNumber(info.current)}</b></span>
      <span>${monthName(ctx.previous)} <b>${crowdNumber(info.previous)}</b></span>
      <span>Изменение среднего <b class="${scoreColor(info.change)}">${crowdChange(info.change)}${Number.isFinite(info.percent)?' ('+crowdPercent(info.percent)+')':''}</b></span></div>
    ${clubArenaPanel(ctx,info.known)}
    <div id="crowd-trend"></div>
    <small>Зрителей на домашних матчах · Данные для ${info.count} из ${info.played} игр. Прочерк означает, что данных нет.</small>`:
    '<p>Нет данных о посещаемости домашних матчей за этот период.</p>'
  root.innerHTML=`<article class="panel box crowd-panel">
    <div class="box-title"><h2>Посещаемость домашних матчей</h2>
      <a href="${attendanceHref(season,ctx.post,undefined,ctx.month)}">Сравнить клубы →</a></div>
    <div class="club-controls">${stageSwitch(stage(false),stage(true),ctx.post)}${monthPicker(ctx)}</div>
    ${summary}</article>
    ${games.length?`<article class="panel box crowd-fixtures">
      <div class="box-title"><h2>Домашние матчи</h2><small>Зрителей на трибунах</small></div>
      ${info.known.map(g=>`<a href="${gameHref(t,g)}"><small>${h(g.day)}</small>
        <span>${h(g.away)}</span><b>${finalScore(g)} ${h(g.extra)}</b>
        <strong>${crowdNumber(g.attendance)}</strong></a>`).join('')}</article>`:''}`
  el<HTMLSelectElement>('.crowd-panel .crowd-month').onchange=e=>{
    history.replaceState(null,'',attendanceHref(season,ctx.post,t,(e.target as HTMLSelectElement).value))
    attendanceClub(t,root)
  }
  if(!games.length)return
  drawTrend(el('#crowd-trend'),{
    label:'Посещаемость по домашним матчам',
    lines:[{label:'Зрители',values:games.map(g=>g.attendance),color:'var(--green)'},
      {label:'Средняя',values:games.map(()=>Math.round(info.avg)),color:'var(--blue)'}],
    format:crowdNumber,
    ticks:i=>games[i].day.split(' ')[0]+'.'+monthKey(games[i]).slice(5),
    caption:i=>result(games[i])
  })
}

type CrowdKey='index'|'reach'|'fill'|'seats'|'population'|'sample'|'name'|'avg'|'min'|'max'|'total'|'count'|'previous'|'current'|'change'|'percent'
let crowdSort:CrowdKey='avg',crowdAsc=false
function attendanceData(){
  const ctx=crowdContext()
  const base=arenaBaseline(ctx)
  const labels:Record<CrowdKey,string>={index:'Индекс',reach:'На 1 000',fill:'Заполнение',seats:'Мест',population:'Население',sample:'Игр в индексе',name:'Клуб',avg:'Средняя',min:'Мин.',max:'Макс.',total:'Всего',count:'Матчи',
    previous:ctx.previous?monthName(ctx.previous):'Прошлый',current:ctx.current?monthName(ctx.current):'Текущий',change:'Δ зрителей',percent:'Δ %'}
  const keys:CrowdKey[]=['name','avg','change','percent','previous','current','min','max','total','count']
  if(base.sample){
    keys.splice(2,0,'index','fill','reach')
    keys.push('seats','population','sample')
  }else if(!keys.includes(crowdSort)){crowdSort='avg';crowdAsc=false}
  const rows=season.teams.filter(t=>!ctx.post||season.playoffs?.teams.some(p=>p.name===t.name))
    .map(team=>{
      const row=crowdRow(ctx,team)
      const arena=arenaStats(arenaGames(row.known))
      return {team,...row,...arena,index:arenaIndex(arena,base)}
    })
  const key=crowdSort
  rows.sort((a,b)=>{
    if(key!=='name'){
      const missing=Number(!Number.isFinite(a[key]))-Number(!Number.isFinite(b[key]))
      if(missing)return missing
    }
    const diff=key==='name'?0:a[key]-b[key]
    return (crowdAsc?diff:-diff)||(key==='name'&&!crowdAsc?-1:1)*displayText(a.team.name).localeCompare(displayText(b.team.name),'ru')
  })
  const q=query.value.toLowerCase().trim()
  const visible=rows.filter(({team})=>(clubSearch(team.name)+' '+(team.city||'')).toLowerCase().includes(q))
  return {ctx,labels,keys,rows,visible}
}
type CrowdRow=ReturnType<typeof attendanceData>['rows'][number]
function crowdValue(row:CrowdRow,k:CrowdKey){
  if(k==='name')return displayText(row.team.name)
  if(k==='fill')return arenaPercent(row.fill)
  if(k==='reach')return Number.isFinite(row.reach)?decimal(row.reach,2):'—'
  if(k==='change')return crowdChange(row.change)
  if(k==='percent')return crowdPercent(row.percent)
  if(k==='count')return row.count+' / '+row.played
  return crowdNumber(row[k])
}
function attendanceCards(ctx:CrowdContext,rows:CrowdRow[]){
  const ranking=rows.filter(r=>r.count).sort((a,b)=>b.avg-a.avg)
  el('#leaders').hidden=!ranking.length
  if(!ranking.length){el('#leaders').replaceChildren();return}
  const best=ranking[0],lowest=ranking.at(-1)!,record=ranking.reduce((a,b)=>a.max>b.max?a:b)
  const cards=[
    [best,'trophy','trophy','Лидер по средней',best.avg],
    [lowest,'target','chart','Минимум в среднем',lowest.avg],
    [record,'shield','users','Рекорд за матч',record.max]
  ] as const
  el('#leaders').innerHTML=cards.map(([row,style,symbol,title,value])=>
    `<a class="card ${style}" href="${style==='shield'?gameHref(row.team,row.highest!):attendanceHref(season,ctx.post,row.team,ctx.month)}">
      <span class="eyebrow">${icon(symbol)}${title}</span>
      <strong>${h(row.team.name)}</strong><span class="metric"><b>${crowdNumber(value)}</b>
      ${plural(Math.round(value),'зритель','зрителя','зрителей')}</span>${logo(row.team)}</a>`).join('')
}
function attendanceTable(){
  const {ctx,keys,labels,rows,visible}=attendanceData()
  const stats=crowdRow(ctx)
  document.title='Посещаемость · '+season.label+' | Хоккейная Югра'
  el('#tabs').scrollLeft=el('#tabs').scrollWidth
  el('#league-title h1').textContent='Посещаемость'
  el('#subtitle').innerHTML=`${ctx.post?'Плей-офф':'Регулярный чемпионат'} <em></em>
    ${stats.count?spectators(stats.total)+' <em></em> '+crowdNumber(stats.avg)+' в среднем':'Нет данных'}`
  el('#stage-nav').innerHTML=stageSwitch(attendanceHref(season),attendanceHref(season,true),ctx.post)
  el<HTMLAnchorElement>('#source').href=attendanceSource(ctx.post)
  attendanceCards(ctx,rows)
  const filter=el('#attendance-filter')
  filter.innerHTML=monthPicker(ctx)+`<small>Дома · ${stats.count} из ${stats.played} игр${ctx.current?' · Δ за '+monthName(ctx.current).toLowerCase()+' к предыдущему месяцу':''}</small>`
  filter.querySelector('select')!.onchange=e=>{
    history.replaceState(null,'',attendanceHref(season,ctx.post,undefined,(e.target as HTMLSelectElement).value))
    attendanceTable()
  }
  el('#listing thead').innerHTML=`<tr><th class="rank">№</th>${keys.map(k=>
    `<th scope="col" class="${k}" ${k===crowdSort?'aria-sort="'+(crowdAsc?'ascending':'descending')+'"':''}>
      <button data-crowd="${k}">${labels[k]}${k===crowdSort?icon('arrow'):''}</button></th>`).join('')}</tr>`
  each('[data-crowd]',b=>b.onclick=()=>{
    const k=b.dataset.crowd as CrowdKey
    crowdAsc=k===crowdSort?!crowdAsc:k==='name'
    crowdSort=k
    attendanceTable()
    el('[data-crowd="'+k+'"]').focus({preventScroll:true})
  })
  const max=Math.max(1,...rows.map(r=>r.avg||0))
  el('#listing tbody').innerHTML=visible.map((row,i)=>{
    const t=row.team
    const name=`<a href="${attendanceHref(season,ctx.post,t,ctx.month)}">${logo(t)}<span>${h(t.name)}</span></a>`
    return `<tr data-team="${season.teams.indexOf(t)}" class="${t.name==='Югра'?'yugra':''}"><td class="rank">${i+1}</td>
      ${keys.map(k=>`<td class="${k} ${crowdSort===k?'sorted':''} ${k==='change'||k==='percent'?scoreColor(row[k]):''}">
        ${k==='name'?name:crowdValue(row,k)}${k==='avg'&&row.count?`<span class="crowd-bar"><i style="width:${100*row.avg/max}%"></i></span>`:''}</td>`).join('')}</tr>`
  }).join('')
  el('#empty').hidden=!!visible.length
  el('#empty').textContent=rows.length?'Клуб не найден.':'Нет сыгранных матчей на этом этапе.'
  el<HTMLButtonElement>('#csv').disabled=!visible.length
  el('.hint').textContent=(keys.includes('index')?'Индекс 100 — уровень ВХЛ по заполняемости и зрителям на 1 000 жителей. ':'Нет данных об аренах для расчёта индекса. ')+`${compareMonths(ctx)}. Δ — разница средней посещаемости за эти месяцы. В столбце «Матчи» указаны игры с данными и все домашние игры. Прочерк — нет данных.`
}
function attendanceCsv(){
  const {keys,labels,visible,ctx}=attendanceData()
  const columns=keys.filter(k=>!['index','fill','reach'].includes(k))
  if(keys.includes('index'))columns.push('index','fill','reach')
  const lines=visible.map(r=>columns.map(k=>{
    if(k==='name')return (/^[=+@-]/.test(r.team.name)?"'":'')+displayText(r.team.name)
    if(k==='count')return String(r.count)
    return Number.isFinite(r[k])?decimal(r[k],k==='reach'?2:k==='percent'||k==='fill'?1:0):''
  }).concat(String(r.played)))
  downloadRows([columns.map(k=>k==='fill'?'Заполнение, %':labels[k]).concat('Всего домашних матчей'),...lines],
    'Посещаемость-'+(ctx.post?'Плей-офф':'Регулярный чемпионат')+'-'+(ctx.month||'Сезон'))
}
function attendanceHelp(){
  show(`<h2 id="modal-title">Посещаемость</h2><dl>
    <dt>Средняя</dt><dd>Число зрителей за домашнюю игру в выбранном месяце или за весь этап. Полоса показывает долю от лучшего среднего в лиге.</dd>
    <dt>Δ</dt><dd>Среднее за выбранный месяц минус среднее за предыдущий календарный месяц. Для всего сезона берётся последний месяц с играми. Изменение в процентах считается до округления. Если база равна нулю, процент не рассчитывается.</dd>
    <dt>Индекс посещаемости</dt><dd>${arenaMethod()}</dd>
    <dt>Мест и население</dt><dd>При смене площадок показываем среднее по играм с известными данными. Число таких игр указано в столбце «Игр в индексе».</dd>
    <dt>Мин. и макс.</dt><dd>Наименьшее и наибольшее число зрителей на домашнем матче.</dd>
    <dt>Всего</dt><dd>Сумма посещений, включая повторные визиты.</dd>
    <dt>Матчи</dt><dd>Число протоколов с данными и количество домашних игр. Технические результаты исключены. Неполные месяцы учитываются по сыгранным матчам.</dd></dl>`)
}
