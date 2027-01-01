let calendarMatchReturn:{match:string,href:string}|undefined

function leagueFixture(m:Meeting,showCity=false){
  const [home,away]=[m.home,m.away].map(name=>season.teams.find(t=>t.name===name)!)
  const played='a' in m
  const score=played?finalScore(m):m.time||'—'
  const note=played?(m.technical?'Тех.':m.extra):m.time?'МСК':'Время уточняется'
  if(m.tournament){
    const side=(name:string)=>`<span class="lc-side ${played&&m.a!==m.b&&winner(m)===name?'lc-winner':''}"><span>${h(name)}</span>${clubEmblem(season,name)}</span>`
    const label=h([m.home,score,note,m.away,'Вне ВХЛ',m.tournament].filter(Boolean).join(' · '))
    return `<button class="lc-game" data-outside="${season.outside!.games.indexOf(m)}" title="${label}" aria-label="${label}">
      ${side(m.home)}<span class="lc-score"><b>${h(score)}</b><small>${note?h(note)+' · ':''}Вне ВХЛ</small></span>${side(m.away)}
      ${icon('down')}</button>`
  }
  const action=played?'Разбор матча':m.round?(m.game?'Онлайн ВХЛ':'Серия'):'Превью матча'
  const label=[m.home,score,note,m.away,stageLabel(m),action].filter(Boolean).join(' · ')
  const team=(t:Team)=>`<span class="lc-side ${played&&won(t,m)?'lc-winner':''}"><span>${h(t.name)}${showCity&&t.city?`<small>${h(t.city)}</small>`:''}</span>${logo(t)}</span>`
  return `<a class="lc-game ${played?'review-link':m.round?'':'preview-link'}" ${calendarTarget(home,m)}
    title="${h(label)}" aria-label="${h(label)}">
    ${team(home)}<span class="lc-score"><b>${h(score)}</b>${note?`<small>${h(note)}</small>`:''}</span>${team(away)}
    ${icon(!played&&m.round&&m.game?'external':'down')}
  </a>`
}

function leagueCalendar(root:HTMLElement,route=''){
  const [date,queryString]=route.split('?')
  const params=new URLSearchParams(queryString)
  let listMode=false
  const today=moscowDay()
  const dateKey=(day:number)=>new Date(day*dayMs).toISOString().slice(0,10)
  const other=outsideGames(season)
  const games:Meeting[]=[...other,...allGames(season),...season.upcoming,...season.playoffs?.upcoming??[]]
  const teams=season.teams.slice().sort((a,b)=>displayText(a.name).localeCompare(displayText(b.name),'ru'))
  root.innerHTML=`<div class="league-calendar">
    <div class="club-controls lc-filters">
      <div class="lc-view" role="group" aria-label="Вид расписания">
        <button id="lc-calendar-view">${icon('calendar')}Календарь</button>
        <button id="lc-list-view">${icon('list')}Список</button>
      </div>
      <select id="lc-team" aria-label="Клуб"><option value="">Все клубы</option>
        ${teams.map(t=>`<option value="${t.code}">${h(t.name)}</option>`).join('')}</select>
      ${calendarStages('lc-stage',!!other.length)}
      <select id="lc-status" aria-label="Статус матча"><option value="">Все матчи</option>
        <option value="played">Сыграно</option><option value="future">Предстоит</option></select>
      <button class="map-jump" id="lc-jump"></button>
    </div>
    <div class="panel box lc-month">
      <div class="cal-nav">
        <button id="lc-prev" aria-label="Предыдущий месяц">${icon('down')}</button>
        <select id="lc-month" aria-label="Месяц календаря"></select>
        <button id="lc-next" aria-label="Следующий месяц">${icon('down')}</button>
      </div>
      ${calendarWeek()}<div class="cal-grid"></div>
      <div class="lc-legend"></div>
    </div>
    <article class="panel lc-day">
      <div class="lc-heading cal-nav">
        <button id="lc-before" aria-label="Предыдущий игровой день">${icon('down')}</button>
        <div aria-live="polite"></div>
        <button id="lc-after" aria-label="Следующий игровой день">${icon('down')}</button>
      </div>
      <div class="lc-games"></div>
    </article>
    <div class="panel box lc-empty" hidden>По этим условиям матчей нет. <button class="map-jump">Сбросить фильтры</button></div>
  </div>`
  const team=el<HTMLSelectElement>('#lc-team'),status=el<HTMLSelectElement>('#lc-status')
  const stage=root.querySelector<HTMLSelectElement>('#lc-stage')
  const month=el<HTMLSelectElement>('#lc-month')
  const prev=el<HTMLButtonElement>('#lc-prev'),next=el<HTMLButtonElement>('#lc-next')
  const before=el<HTMLButtonElement>('#lc-before'),after=el<HTMLButtonElement>('#lc-after')
  const jump=el<HTMLButtonElement>('#lc-jump')
  const grid=el('.lc-month .cal-grid'),list=el('.lc-games')
  const container=el('.league-calendar'),controls=el('.lc-filters'),monthPanel=el('.lc-month')
  const monthNav=el('.lc-month .cal-nav')
  const calendarButton=el('#lc-calendar-view'),listButton=el('#lc-list-view')
  const filters=stage?[team,status,stage]:[team,status]
  const byDay=new Map<number,Meeting[]>()
  let days:number[]=[],selected=today,nearest=today
  function calendarUrl(day:number){
    const search=new URLSearchParams()
    if(listMode)search.set('view','list')
    for(const filter of filters)if(filter.value)search.set(filter.id.slice(3),filter.value)
    const suffix=search.size?'?'+search:''
    return '#calendar/'+season.id+'/'+dateKey(day)+suffix
  }
  function dayHeading(day:number,rows:Meeting[]){
    const when=new Date(day*dayMs)
    const heading=when.toLocaleString('ru-RU',{day:'numeric',month:'long',weekday:'long',timeZone:'UTC'})
    const rounds=[...new Set(rows.map(stageLabel))]
    return `<h2><time datetime="${dateKey(day)}">${heading[0].toUpperCase()+heading.slice(1)}</time></h2>
      <small>${gameCount(rows.length)} · ${rounds.join(' / ')}</small>`
  }
  function showList(key:string){
    const inMonth=days.filter(d=>dateKey(d).startsWith(key))
    list.innerHTML=inMonth.map(d=>{
      const rows=byDay.get(d)!
      return `<section class="panel lc-group" data-date="${dateKey(d)}" ${d===selected?'data-selected':''} ${d===today?'aria-current="date"':''}>
        <div class="lc-heading">${dayHeading(d,rows)}</div>
        <div>${rows.map(m=>leagueFixture(m,true)).join('')}</div>
      </section>`
    }).join('')
    if(other.length)bindOutside(list,teams.find(t=>t.code===team.value))
    // The main router scrolls to the top after rendering a new page.
    requestAnimationFrame(()=>{
      if(!listMode||!list.isConnected)return
      const group=list.querySelector<HTMLElement>('[data-selected]')
      if(!group)return
      if(group===list.firstElementChild)window.scrollTo(0,0)
      else {
        const offset=getComputedStyle(controls).position==='sticky'?controls.offsetHeight:0
        window.scrollBy(0,group.getBoundingClientRect().top-offset-12)
      }
    })
  }
  function selectDay(day:number){
    selected=day
    history.replaceState(null,'',calendarUrl(day))
    const rows=byDay.get(day)
    if(!rows){
      grid.replaceChildren()
      list.replaceChildren()
      return
    }
    const key=dateKey(day).slice(0,7)
    month.value=key
    prev.disabled=month.selectedIndex<=0
    next.disabled=month.selectedIndex>=month.options.length-1
    if(listMode)return showList(key)
    before.disabled=day===days[0]
    after.disabled=day===days.at(-1)
    let played=0,future=0
    grid.innerHTML=calendarCells(key,(number,d,iso)=>{
      const matches=byDay.get(d)??[]
      const count=matches.filter(g=>'a' in g).length
      played+=count
      future+=matches.length-count
      const current=d===today?'aria-current="date"':''
      if(!matches.length)return `<span ${current}>${number}</span>`
      const kind=count===matches.length?'played':count?'mixed':'future'
      const label=number+' '+calendarMonths[new Date(d*dayMs).getUTCMonth()]+', '+gameCount(matches.length)
      return `<button data-day="${iso}" class="${kind}" aria-label="${label}" aria-pressed="${d===day}" ${current}>
        <time datetime="${iso}">${number}</time><b>${matches.length}</b></button>`
    })
    el('.lc-legend').innerHTML=`<strong>${gameCount(played+future)}</strong><span>Сыграно · ${played}</span><span>Предстоит · ${future}</span>`
    el('.lc-heading div').innerHTML=dayHeading(day,rows)
    list.innerHTML=rows.map(m=>leagueFixture(m)).join('')
    if(other.length)bindOutside(list,teams.find(t=>t.code===team.value))
  }
  function refresh(preferred:number){
    const club=teams.find(t=>t.code===team.value)
    byDay.clear()
    for(const m of games){
      if(club&&club.name!==m.home&&club.name!==m.away)continue
      if(!inStage(m,stage?.value))continue
      if(status.value&&('a' in m)!==(status.value==='played'))continue
      const day=fixtureDay(season,m)
      if(!byDay.has(day))byDay.set(day,[])
      byDay.get(day)!.push(m)
    }
    days=[...byDay.keys()].sort((a,b)=>a-b)
    for(const rows of byDay.values())rows.sort((a,b)=>
      (a.time||'99:99').localeCompare(b.time||'99:99')||displayText(a.home).localeCompare(displayText(b.home),'ru'))
    const months=[...new Set(days.map(d=>dateKey(d).slice(0,7)))]
    month.innerHTML=months.map(k=>`<option value="${k}">${monthName(k)} ${k.slice(0,4)}</option>`).join('')
    el('.lc-empty').hidden=!!days.length
    el('.lc-day').hidden=jump.hidden=monthNav.hidden=!days.length
    monthPanel.hidden=listMode||!days.length
    nearest=days.find(d=>d>=today)??days.at(-1)??today
    jump.innerHTML=icon('calendar')+(nearest===today?'Сегодня':nearest>today?'Ближайшие игры':'Последние игры')
    const key=listMode&&Number.isFinite(preferred)?dateKey(preferred).slice(0,7):''
    const sameMonth=key?days.find(d=>dateKey(d).startsWith(key)):undefined
    selectDay(byDay.has(preferred)?preferred:sameMonth??nearest)
  }
  for(const filter of filters){
    filter.value=params.get(filter.id.slice(3))??''
    if(filter.selectedIndex<0)filter.selectedIndex=0
    filter.onchange=()=>refresh(selected)
  }
  el('.lc-empty button').onclick=()=>{
    filters.forEach(f=>f.selectedIndex=0)
    refresh(today)
  }
  const showMonth=()=>selectDay(days.find(d=>dateKey(d).startsWith(month.value))!)
  month.onchange=showMonth
  prev.onclick=()=>{month.selectedIndex--;showMonth()}
  next.onclick=()=>{month.selectedIndex++;showMonth()}
  before.onclick=()=>selectDay(days[days.indexOf(selected)-1])
  after.onclick=()=>selectDay(days[days.indexOf(selected)+1])
  function revealGames(){
    if(!listMode&&matchMedia('(max-width:760px)').matches)list.firstElementChild?.scrollIntoView({block:'nearest'})
  }
  jump.onclick=()=>{selectDay(nearest);revealGames()}
  grid.onclick=e=>{
    const button=(e.target as Element).closest('button')
    if(!button)return
    selectDay(Date.parse(button.dataset.day!)/dayMs)
    grid.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true})
    revealGames()
  }
  list.onclick=e=>{
    const link=(e.target as Element).closest<HTMLAnchorElement>('a[href^="#club/"]')
    if(!link||e.ctrlKey||e.metaKey||e.shiftKey)return
    const date=link.closest<HTMLElement>('.lc-group')?.dataset.date
    if(date)history.replaceState(null,'',calendarUrl(Date.parse(date)/dayMs))
    calendarMatchReturn={match:link.hash,href:location.hash}
  }
  function setView(asList:boolean,day:number){
    listMode=asList
    container.classList.toggle('lc-list',listMode)
    calendarButton.setAttribute('aria-pressed',String(!listMode))
    listButton.setAttribute('aria-pressed',String(listMode))
    el('.lc-day > .lc-heading').hidden=listMode
    if(listMode)controls.insertBefore(monthNav,jump)
    else monthPanel.prepend(monthNav)
    refresh(day)
  }
  calendarButton.onclick=()=>{
    if(!listMode)return
    const top=controls.getBoundingClientRect().bottom
    const visible=(g:HTMLElement)=>{
      const rect=g.getBoundingClientRect()
      return rect.bottom>top+12&&rect.top<innerHeight
    }
    const current=list.querySelector<HTMLElement>('[data-selected]')
    const group=current&&visible(current)?current:Array.from(list.querySelectorAll<HTMLElement>('.lc-group')).find(visible)
    setView(false,group?Date.parse(group.dataset.date!)/dayMs:selected)
    window.scrollTo(0,0)
  }
  listButton.onclick=()=>{if(!listMode)setView(true,selected)}
  setView(params.get('view')==='list',Date.parse(date)/dayMs)
}
