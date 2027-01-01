const monthKey=(g:Meeting)=>new Date(fixtureDay(season,g)*dayMs).toISOString().slice(0,7)
function monthName(key:string){
  const name=new Date(key+'-01T00:00Z').toLocaleString('ru-RU',{month:'long',timeZone:'UTC'})
  return name[0].toUpperCase()+name.slice(1)
}

type CalendarSelection={team:Team,month:string,stage:string,status:string,venue:string}
let calendarReturn:CalendarSelection|undefined

function calendarAbbreviation(t:Pick<Team,'name'>){
  const name=displayText(t.name).replace(/^ХК /,'')
  const codes:Record<string,string>={'Динамо СПб':'ДСП','Динамо-Алтай':'ДАЛ','Динамо МО':'ДМО',
    'Металлург':'МЕТ','Магнитка':'МГТ','Калуга':'КЛГ','Омские Крылья':'ОМК','Южный Урал':'ЮУР','ЦСК ВВС':'ЦСК',
    'Торпедо-Горький':'ТГН','Горняк-УГМК':'ГОР','Динамо Бшх':'ДБШ','Динамо Тв':'ДТВ'}
  return codes[name]??name.slice(0,3).toUpperCase()
}
function calendarTarget(t:Team,m:Meeting){
  if('a' in m||!m.round)return `href="${gameHref(t,m)}"`
  if(!m.game)return `href="${playoffHref(season,t)}"`
  return `href="https://online.vhlru.ru/online/${m.game}.html" target="_blank" rel="noopener noreferrer"`
}

function calendarGame(t:Team,m:Meeting,day:number){
  const home=m.home===t.name,played='a' in m
  const name=home?m.away:m.home
  const rival=season.teams.find(team=>team.name===name)
  const place=home?'Дома':'Выезд'
  const value=played?finalScore(m,home):m.time||(m.game?'Онлайн':'—')
  const draw=played&&m.a===m.b&&!m.technical
  const outcome=draw?'Ничья':played?(won(t,m)?'Победа':'Поражение'):''
  if(m.tournament){
    const label=[m.day,place,name,outcome,value,played?m.extra:'МСК','Вне ВХЛ',m.tournament].filter(Boolean).join(' · ')
    return `<button class="match-line cal-game ${home?'home':'away'}" data-outside="${season.outside!.games.indexOf(m)}" title="${h(label)}" aria-label="${h(label)}">
      <span class="cal-date">${day}<span class="cal-place">${place}</span></span>
      <span class="cal-rival">${clubEmblem(season,name)}<span class="cal-full">${h(name)}</span><span class="cal-short">${h(calendarAbbreviation({name}))}</span></span>
      <span class="cal-result"><b class="${played&&!draw?(won(t,m)?'positive':'negative'):''}">${h(value)}</b>${played?h(m.extra):''}</span>
      <span class="cal-round">Вне ВХЛ</span></button>`
  }
  if(!rival)return ''
  const action=played?'Разбор':m.round?(m.game?'Онлайн ВХЛ':'Серия'):'Превью'
  const band=played?'':scheduleBand(rival)
  const label=[m.day,place,rival.name,outcome,value,played?m.extra:m.time?'МСК':'',stageLabel(m),
    !played&&rival.all.rank?rival.all.rank+'-е место':'',action].filter(Boolean).join(' · ')
  return `<a class="match-line cal-game ${home?'home':'away'} ${played?'review-link':band+(m.round?'':' preview-link')}"
      ${calendarTarget(t,m)} aria-label="${h(label)}" title="${h(label)}">
    <span class="cal-date">${day}<span class="cal-place">${place}</span></span>
    <span class="cal-rival">${logo(rival)}<span class="cal-full">${h(rival.name)}</span><span class="cal-short">${h(calendarAbbreviation(rival))}</span></span>
    <span class="cal-result">${played?'':'<i></i>'}<b class="${played?(won(t,m)?'positive':'negative'):''}">${h(value)}</b>${played&&m.extra?`<span>${h(m.extra)}</span>`:''}</span>
    ${m.round?`<span class="cal-round">${roundNames[m.round]}</span>`:''}
  </a>`
}

const calendarWeek=()=>'<div class="cal-week">'+['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=>'<span>'+d+'</span>').join('')+'</div>'
const moscowDay=()=>Math.floor((Date.now()+3*3600000)/dayMs)

function calendarCells(key:string,cell:(day:number,date:number,iso:string)=>string){
  const first=new Date(key+'-01T00:00Z')
  const offset=(first.getUTCDay()+6)%7
  const end=new Date(first)
  end.setUTCMonth(end.getUTCMonth()+1,0)
  const days=end.getUTCDate()
  const slots=Math.ceil((days+offset)/7)*7
  return Array.from({length:slots},(_,i)=>{
    const day=i-offset+1
    if(day<1||day>days)return '<div class="cal-blank" aria-hidden="true"></div>'
    return cell(day,first.getTime()/dayMs+day-1,key+'-'+String(day).padStart(2,'0'))
  }).join('')
}

function calendarGrid(t:Team,key:string,rows:Meeting[],today:number){
  const byDay=new Map<number,Meeting[]>()
  for(const g of rows){
    const date=fixtureDay(season,g)
    if(!byDay.has(date))byDay.set(date,[])
    byDay.get(date)!.push(g)
  }
  return `<div class="cal-grid" data-month="${key}" hidden>${calendarCells(key,(day,date,iso)=>{
    const games=byDay.get(date)
    return `<div class="cal-cell" data-day="${iso}" ${date===today?'aria-current="date"':''}>
      ${games?games.map(g=>calendarGame(t,g,day)).join(''):`<time datetime="${iso}">${day}</time>`}
    </div>`
  })}</div>`
}

function gamesPage(t:Team,root:HTMLElement,initialMonth?:string){
  const other=outsideGames(season).filter(m=>m.home===t.name||m.away===t.name)
  const played=[...recentGames(t),...other.filter(g=>'a' in g)]
  const future=[...upcoming(t),...(season.playoffs?.upcoming.filter(g=>g.home===t.name||g.away===t.name)??[])]
  const officialFuture=future.length
  future.push(...other.filter((g):g is Fixture=>!('a' in g)))
  const saved=calendarReturn?.team===t?calendarReturn:undefined
  calendarReturn=undefined
  const today=moscowDay()
  root.innerHTML=`<article class="panel box game-calendar">
    <div class="box-title"><h2>Календарь матчей</h2>
      ${officialFuture?`<a href="${scheduleHref(t)}">Сложность календаря →</a>`:''}
    </div>
    <div class="cal-tools">
      <div class="cal-nav">
        <button id="month-prev" aria-label="Предыдущий месяц">${icon('down')}</button>
        <select id="game-month" aria-label="Месяц календаря"></select>
        <button id="month-next" aria-label="Следующий месяц">${icon('down')}</button>
      </div>
      <div class="club-controls">
        ${calendarStages('game-stage',!!other.length)}
        <select id="when" aria-label="Статус матча"><option value="">Все матчи</option>
          <option value="played">Сыграно</option><option value="future">Предстоит</option></select>
        <select id="where" aria-label="Площадка"><option value="">Все площадки</option><option value="home">Дома</option><option value="away">На выезде</option></select>
      </div>
    </div>
    <div id="matches">
      <div class="cal-summary" role="status"></div>
      ${calendarWeek()}
      <div class="cal-months"></div>
      <div class="cal-footer"><small>Счёт со стороны клуба «${h(t.name)}». Время по Москве. Нажмите на игру для подробностей.</small>${scheduleLegend()}</div>
    </div>
  </article>`
  const stage=root.querySelector<HTMLSelectElement>('#game-stage')
  const when=el<HTMLSelectElement>('#when'),where=el<HTMLSelectElement>('#where')
  const month=el<HTMLSelectElement>('#game-month')
  const prev=el<HTMLButtonElement>('#month-prev'),next=el<HTMLButtonElement>('#month-next')
  const months=el('.cal-months')
  if(saved){
    when.value=saved.status
    where.value=saved.venue
    if(stage)stage.value=saved.stage
  }
  const grouped=new Map<string,Meeting[]>()
  function showMonth(changeUrl=true){
    const key=month.value
    const rows=grouped.get(key)??[]
    prev.disabled=month.selectedIndex<=0
    next.disabled=month.selectedIndex>=month.options.length-1
    each('.cal-grid',grid=>grid.hidden=grid.dataset.month!==key)
    const home=rows.filter(g=>g.home===t.name).length
    el('.cal-summary').innerHTML=key?`<span>${gameCount(rows.length)}</span><span class="home">Дома · ${home}</span><span class="away">Выезд · ${rows.length-home}</span>`:'Матчей по этим условиям нет.'
    el('.cal-week').hidden=el('.cal-footer').hidden=!key
    el('.game-calendar .schedule-key').hidden=!rows.some(g=>!g.tournament&&!('a' in g))
    if(changeUrl)history.replaceState(null,'',clubHref(t,'games')+(key?'/month/'+key:''))
  }
  function refresh(preferred:string){
    const include=(g:Meeting)=>inStage(g,stage?.value)&&(!where.value||(g.home===t.name)===(where.value==='home'))
    const results=played.filter(include),fixtures=future.filter(include)
    const counts=[results.length+fixtures.length,results.length,fixtures.length]
    ;['Все матчи','Сыграно','Предстоит'].forEach((label,i)=>when.options[i].text=label+' ('+counts[i]+')')
    const rows:Meeting[]=when.value==='played'?results:when.value==='future'?fixtures:[...results,...fixtures]
    grouped.clear()
    for(const g of rows.sort((a,b)=>fixtureDay(season,a)-fixtureDay(season,b))){
      const key=monthKey(g)
      if(!grouped.has(key))grouped.set(key,[])
      grouped.get(key)!.push(g)
    }
    const keys=[...grouped.keys()]
    month.innerHTML=keys.map(k=>`<option value="${k}">${monthName(k)} ${k.slice(0,4)}</option>`).join('')
    const upcomingGame=rows.find(g=>!('a' in g))
    month.value=grouped.has(preferred)?preferred:upcomingGame?monthKey(upcomingGame):keys.at(-1)??''
    month.disabled=!rows.length
    if(!rows.length)month.innerHTML='<option value="">Нет игр</option>'
    months.innerHTML=keys.map(k=>calendarGrid(t,k,grouped.get(k)!,today)).join('')
    if(other.length)bindOutside(months,t)
    showMonth(location.hash.includes('/games/month/')&&month.value!==preferred)
  }
  prev.onclick=()=>{month.selectedIndex--;showMonth()}
  next.onclick=()=>{month.selectedIndex++;showMonth()}
  month.onchange=()=>showMonth()
  when.onchange=where.onchange=()=>refresh(month.value)
  if(stage)stage.onchange=()=>refresh(month.value)
  months.onclick=e=>{
    if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&(e.target as Element).closest('a:not([target])'))calendarReturn={team:t,month:month.value,stage:stage?.value??'',status:when.value,venue:where.value}
  }
  refresh(initialMonth??saved?.month??'')
}
