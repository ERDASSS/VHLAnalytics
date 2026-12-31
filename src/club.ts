type Player = {
  id:string, name:string, role:number, number:string, birth?:string, country?:string,
  active?:boolean, stats?:(number|string|null)[], photo?:string
}
const clubPage = el('#club')
const leagueTitle = document.title
const sections = {overview:'Обзор', analytics:'Аналитика', seasons:'Сравнение сезонов', opponents:'Сила соперников', games:'Матчи', attendance:'Посещаемость', roster:'Состав', players:'Статистика игроков', news:'Новости'}
type Section = keyof typeof sections
let activeTeam: Team | undefined
let clubSection: Section = 'overview'
const clubHref = (t:Team, section:Section = 'overview', s=season) =>
  `#club/${s.id}/${t.code}${section==='overview'?'':'/'+section}`
const externalLink = (url:string,html:string,cls='') =>
  `<a class="${cls}" target="_blank" rel="noopener noreferrer" href="${h(url)}">${html}</a>`

type SectionLink = {label:string, short:string, icon:string, href:string, id?:string}
function sectionSwitch(label:string,active:string,links:SectionLink[]) {
  return `<div class="section-switch" role="navigation" aria-label="${label}">
    ${links.map(link=>`<a href="${link.href}" ${link.id?`id="${link.id}"`:''}
      ${link.href===active?'aria-current="page"':''} aria-label="${link.label}">
      ${icon(link.icon)}<span>${link.label}</span><span class="compact-label">${link.short}</span></a>`).join('')}
  </div>`
}

function leaveClub() {
  disconnectLeagueObserver()
  activeTeam = undefined
  document.title = leagueTitle
  el('#club-title').hidden = clubPage.hidden = true
  el('#league-title').hidden = false
  seasonAvailability()
  clubPage.replaceChildren()
}
function changeClubSeason(next:Season) {
  const [route,,id,detail]=location.hash.split('/')
  const players=playerRoute()
  if(players){
    location.hash=players.href(next)
    return
  }
  if(route==='#playoffs'){
    const old=season.teams.find(t=>t.code===id)
    const t=relativeClub(next,old?.name)
    location.hash=playoffHref(next,next.playoffs?.teams.some(p=>p.name===t?.name)?t:undefined)
    return
  }
  if(route==='#cards'){
    const team=relativeClub(next,season.teams.find(t=>t.code===id)?.name)
    location.hash=cardsHref(team,detail,'',next)
    return
  }
  if(route==='#forecast'||route==='#schedule'||route==='#analytics') {
    const name=season.teams.find(t=>t.code===id)?.name
    const href=route==='#schedule'?scheduleHref:route==='#forecast'?forecastHref:mapHref
    location.hash=href(relativeClub(next,name),next)
    return
  }
  if (!activeTeam) { location.hash = location.hash.split('/')[0] + '/' + next.id; return }
  const other = relativeClub(next,activeTeam.name)
  let distance=(clubSection==='seasons'||clubSection==='analytics') && location.hash.split('/')[4]
  if(clubSection==='seasons'){
    const [where='all',count='0',id]=(distance||'').split('-')
    distance=where+'-'+count+'-'+(id&&id!==next.id?id:season.id)
  }
  if(clubSection==='attendance'&&other){
    location.hash=attendanceHref(next,location.hash.split('/')[4]==='playoffs',other)
    return
  }
  if (other) location.hash = clubHref(other,clubSection,next)+(distance?'/'+distance:'')
}
function routeClub() {
  const [route,id,code,section,game] = location.hash.split('/')
  const cards=route==='#cards',playoffs=route==='#playoffs'
  const next = cards&&!id?seasons[0]:seasons.find(s=>s.id===id)
  const forecast=route==='#forecast', schedule=route==='#schedule'
  const advanced=route==='#advanced',profile=route==='#player'
  if(next&&playoffs&&section==='players'){
    history.replaceState(null,'',leaderHref(next,true,next.teams.find(t=>t.code===code)))
    routeClub()
    return
  }
  const players=next&&playerRoute(next)
  if (next && (playoffs || cards || players || forecast || schedule || route==='#analytics')) {
    const analytics=forecast||schedule||route==='#analytics'
    const title=playoffs?'Плей-офф ВХЛ':cards?'Карточки':profile?'Профиль игрока':advanced?(code==='goalies'?'Аналитика вратарей':'Полевые за 60 минут'):
      schedule?'Сложность календаря':forecast?(next.upcoming.length?'Прогноз таблицы':'Итоги сезона'):analytics?'Аналитика лиги':'Лидеры лиги'
    leaveClub()
    if (season !== next) pair = [0,1]
    season = next
    select.value = seasonOption(next)
    document.title = `${title} · ${season.label} | Хоккейная Югра`
    each('#league-title,#listing,#comparison,#leaders',node=>node.hidden=true)
    highlightView(playoffs?'clubs':cards?'cards':analytics?'analytics':'leaders')
    el('#club-title').hidden = clubPage.hidden = false
    const caption=players?stageSwitch(players.href(season,false),players.href(season,true),players.post):
      `<p class="league-caption">Регулярный чемпионат · ${season.teams.length} ${plural(season.teams.length,'клуб','клуба','клубов')}</p>`
    el('#club-title').innerHTML = `<h1>${title}</h1>${caption}`
    el<HTMLAnchorElement>('#source').href = players?playerSource(season,players.post,players.team):
      `https://vhlru.ru/stats/${analytics?'teams':'players'}/${season.id}/`
    if(players){
      const {post,team,rival}=players
      if(profile)seasonAvailability(item=>{
        const s=loadedSeason(item.id)
        if(post&&s&&!s.playoffs)return 'Не начался'
        if(s&&playerTeams(s,post).some(t=>t.players.some(p=>p.id===code)))return ''
        return post?'Нет в плей-офф':'Нет данных'
      })
      if(post&&!season.playoffs?.teams.length){
        const previous=catalog.find(c=>c.label<season.label)
        clubPage.innerHTML=`<article class="panel box"><div class="box-title"><h2>Плей-офф ${season.label} ещё не начался</h2></div>
          <p>Статистика игроков появится после первых матчей.</p>
          ${previous?`<a class="map-jump" href="#leaders/${previous.id}/playoffs">Лидеры плей-офф ${previous.label} →</a>`:''}</article>`
      }else if(post&&!profile&&!(team?[team]:playerTeams(season,post)).some(t=>t.players.length)){
        clubPage.innerHTML='<article class="panel box">Статистика игроков плей-офф пока недоступна.</article>'
      }else if(profile) profilePage(clubPage,code,rival,post)
      else if(advanced) advancedPage(clubPage,code==='goalies',team,post)
      else statsPage(team??null,clubPage,post)
    }
    else if(playoffs) playoffPage(clubPage,code)
    else if(cards) cardsPage(clubPage,code,section,game)
    else if(schedule) schedulePage(clubPage,code,section)
    else if(forecast) forecastPage(clubPage,code)
    else if(analytics) leagueAnalytics(clubPage,code)
    window.scrollTo(0,0)
    return
  }
  const t = next?.teams.find(team=>team.code===code)
  if (!location.hash.startsWith('#club/') || !next || !t) {
    if (!clubPage.hidden) { leaveClub(); render() }
    return
  }
  disconnectLeagueObserver()
  const changed = activeTeam !== t
  if (next !== season) pair = [0,1]
  season = next
  activeTeam = t
  clubSection = Object.hasOwn(sections,section) ? section as Section : 'overview'
  select.value = seasonOption(season)
  seasonAvailability(item=>hasClub(item,t.name)?'':'Вне ВХЛ')
  document.title = `${displayText(t.name)} · ${sections[clubSection]} · ${season.label} | Хоккейная Югра`
  each('#league-title,#listing,#comparison,#leaders',node=>node.hidden=true)
  el('#club-title').hidden = clubPage.hidden = false
  el<HTMLAnchorElement>('#source').href = `https://vhlru.ru/stats/players/${id}/all/${code}/`
  highlightView('clubs')
  if (clubSection==='games' && game) {
    matchPreview(t,game)
    window.scrollTo(0,0)
    return
  }
  el('#club-title').innerHTML = `<a href="#" class="back">← К таблице</a>
    <div class="club-id">${logo(t)}<div><h1>${h(t.name)}${cupFor(season,t)}</h1><p>${h(t.city||'')} · ${clubSection==='attendance'&&game==='playoffs'?'Плей-офф':'Регулярный чемпионат'}</p>
      <a class="archive-link" href="${historyHref(season,t)}">${icon('history')}История и рекорды</a>
      ${season.playoffs?.teams.some(p=>p.name===t.name)?`<a class="archive-link po-link" href="${playoffHref(season,t)}">${icon('trophy')}Плей-офф</a>`:''}</div></div>`
  const summary:Key[] = ['rank','games','wins','points','lostPoints','diff']
  const s = metrics(t,'all')
  clubPage.innerHTML = `<div class="club-bar panel">
    <div class="club-kpi">${summary.map((k,i)=>`<div><small>${['Место','Игры','Победы','Очки','Потеряно','Разница шайб'][i]}</small>
      <b class="${k==='diff'?(s.diff>0?'positive':s.diff<0?'negative':''):''}">${format(k,s[k])}</b></div>`).join('')}
    </div>
    <button id="versus" aria-label="Сравнить с другим клубом">${icon('compare')}Сравнить</button>
    <div class="club-tabs" role="navigation" aria-label="Разделы клуба">
      ${Object.entries(sections).map(([key,title])=>
        `<a href="${clubHref(t,key as Section)}" ${key===clubSection?'aria-current="page"':''}>${title}</a>`).join('')}
      <select aria-label="Раздел клуба" id="club-section">${Object.entries(sections).map(([key,title])=>
        `<option value="${key}" ${key===clubSection?'selected':''}>${title}</option>`).join('')}</select>
    </div>
    </div><div id="club-content"></div>`
  const sectionPicker=el<HTMLSelectElement>('#club-section')
  sectionPicker.onchange=()=>location.hash=clubHref(t,sectionPicker.value as Section)
  el('#versus').onclick = () => {
    const index = season.teams.indexOf(t)
    pair = [index,index===0?1:0]
    navigate('compare')
    window.scrollTo(0,0)
  }
  const content = el('#club-content')
  switch(clubSection) {
    case 'overview': overview(t,content); break
    case 'analytics':
      if(game==='periods') periodsPage(t,content)
      else if(game==='insights') insightsPage(t,content)
      else dynamicsPage(t,content)
      break
    case 'seasons': compareSeasons(t,content,game); break
    case 'opponents': opponentsPage(t,content); break
    case 'games': gamesPage(t,content); break
    case 'attendance': attendanceClub(t,content); break
    case 'roster': rosterPage(t,content); break
    case 'players': statsPage(t,content); break
    case 'news': content.innerHTML = newsPanel(t); break
  }
  if(changed) window.scrollTo(0,0)
  else if (el('.club-tabs').getBoundingClientRect().top<0) el('.club-tabs').scrollIntoView()
  const current = el('.club-tabs a[aria-current]')
  el('.club-tabs').scrollLeft = current.offsetLeft - 20
}

function newsPanel(t:Team,limit=8) {
  const articles = data.articles[t.name] || []
  return `<article class="panel box news"><div class="box-title"><h2>Новости клуба</h2>
    ${limit<8 ? `<a href="${clubHref(t,'news')}">Все новости →</a>` : externalLink('https://vhlru.ru/lenta/','Лента ВХЛ ↗')}</div>
    <small>Последние упоминания в заголовках ВХЛ · Независимо от выбранного сезона</small>
    ${articles.length ? articles.slice(0,limit).map(a=>externalLink('https://vhlru.ru/lenta/'+a.id+'/',
      `<span><small>${h(a.date)}</small>${h(a.title)}</span>${icon('external')}`,'article')).join('') :
      '<p>В последних публикациях ВХЛ упоминаний клуба нет.</p>'}</article>`
}

function overview(t:Team,root:HTMLElement) {
  const games = recentGames(t)
  const s = metrics(t,'all')
  const future = upcoming(t)
  const ranks = t.ranks.filter((r):r is number=>r!==null)
  root.innerHTML = `${insightSummary(t,games)}<div class="dashboard">
    <article class="panel box history">
      <div class="box-title"><h2>Место в таблице</h2><strong id="readout" aria-live="polite"></strong></div>
      <div class="plot"></div>
      <div class="position-labels"><b>Лучшее · ${ranks.length?Math.min(...ranks):'—'}</b>
      <b>Худшее · ${ranks.length?Math.max(...ranks):'—'}</b><span>Из ${season.teams.length} клубов</span></div>
      <details><summary>Как рассчитаны места</summary>На конец каждого игрового дня с первого матча клуба. При равенстве очков учитываются личные встречи, победы и шайбы. При полном равенстве показано общее место. Для архивных сезонов используем единую методику, поэтому промежуточные места могут отличаться от исторических. Последняя точка взята из таблицы ВХЛ.</details>
    </article>
    <article class="panel box scores">
      <div class="box-title"><h2>Последние матчи</h2><a href="${clubHref(t,'games')}">Все матчи →</a></div>
      ${games.slice(0,5).map(g=>gameLine(t,g,true)).join('')||'<p>Сезон ещё не начался.</p>'}
      ${future.length?`<h3>Ближайший матч${future[0].time?' · МСК':''}</h3>${gameLine(t,future[0],true)}`:''}
    </article>
    <article class="panel box"><div class="box-title"><h2>Командные показатели</h2><a href="${clubHref(t,'analytics')}">Аналитика →</a></div>
      <div class="splits"><strong>Матчи</strong><strong>И</strong><strong>Победы</strong><strong>Шайбы</strong><strong>Очки</strong>
      ${(['all','home','away'] as Venue[]).map((v,i)=>{
        const stats = metrics(t,v)
        return `<b>${['Все','Дома','На выезде'][i]}</b><span>${stats.games}</span><span>${stats.wins}</span>
          <span>${stats.gf}–${stats.ga}</span><b>${stats.points}</b>`
      }).join('')}</div>
      <div class="summary">${(['efficiency','clean','gfAvg','gaAvg','ppRate','pkRate','penalty','minAvg'] as Key[]).map(k=>
        `<div><b>${format(k,s[k])}</b>${columns[k][1]}</div>`).join('')}</div>
    </article>
    <article class="panel box"><div class="box-title"><h2>Лидеры клуба</h2>
      <a href="${clubHref(t,'players')}">Статистика →</a></div>
      ${[3,1,2,4].map(k=>{
        const players = eligible(t.players.filter(p=>p.role!==0),k,1,false)
        if (!players.length) return ''
        const p = players[0]
        const tied = players.filter(other=>other.stats![k]===p.stats![k]).length
        return playerAnchor(p,`${face(t,p)}<span><small>${fieldStats[k][1]}</small>${h(p.name)}${tied>1?` <small>и ещё ${tied-1}</small>`:''}</span><b>${valueOfStat(p,k)}</b>`,'leader-line')
      }).join('')}
    </article>
    ${attendanceOverview(t)}
    ${newsPanel(t,3)}
    <article class="panel box"><div class="box-title"><h2>Состав</h2><a href="${clubHref(t,'roster')}">Все игроки →</a></div>
      ${t.coach?`<p><small>Главный тренер</small> ${h(t.coach)}</p>`:''}
      ${roleNames.map((name,i)=>`<div class="role-total">${name} <b>${squad(t).filter(p=>p.role===i).length}</b></div>`).join('')}
    </article>
  </div>`
  drawHistory(t)
}

function drawHistory(t:Team) {
  const plot = el('.plot')
  const first = t.ranks.findIndex(r=>r!==null)
  if(first<0) { plot.textContent='График появится после первой игры'; return }
  const ranks = t.ranks.slice(first) as number[]
  const days = season.days.slice(first)
  const last = ranks.length-1
  const x = (i:number) => 1000*i/Math.max(1,last)
  const y = (rank:number) => 240*(rank-1)/(season.teams.length-1)
  const points = ranks.map((r,i)=>`${x(i).toFixed(2)},${y(r).toFixed(2)}`).join(' ')
  const ticks = [...new Set([1,8,16,24,season.teams.length])].filter(r=>r<=season.teams.length)
  plot.innerHTML = `<div class="trace">
    ${ticks.map(r=>`<span class="gridline" style="top:${y(r)/2.4}%"><i>${r}</i></span>`).join('')}
    <svg viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
      <polygon points="0,240 ${points} ${x(last)},240" fill="url(#wash)" stroke="none"/>
      <polyline points="${points}" stroke-width="3" vector-effect="non-scaling-stroke"/>
    </svg>
    <div id="marker"><i></i></div>
    <input type="range" min="0" max="${last}" value="${last}" aria-label="Игровой день">
    </div><div class="axis">${Array.from({length:Math.min(5,last+1)},(_,i)=>{
      const day = days[Math.round(last*i/Math.max(1,Math.min(last,4)))]
      return `<span>${h(day.slice(0,6))}</span>`
    }).join('')}</div>`
  const control = el<HTMLInputElement>('.trace input')
  const move = (i:number) => {
    const text = `${days[i]} · ${ranks[i]}-е место`
    el('#readout').textContent = text
    el('#marker').style.left = x(i)/10+'%'
    el('#marker i').style.top = y(ranks[i])/2.4+'%'
    control.value = String(i)
    control.setAttribute('aria-valuetext',text)
  }
  control.oninput = () => move(+control.value)
  control.onpointermove = event => {
    if(event.pointerType==='mouse') move(Math.max(0,Math.min(last,Math.round(last*event.offsetX/control.clientWidth))))
  }
  move(last)
}

const upcoming = (t:Team) => season.upcoming.filter(m=>m.home===t.name||m.away===t.name)
function gameLine(t:Team,m:Game|Fixture,short=false,calendar=false) {
  const home = t.name===m.home
  const rival = season.teams.find(o=>o.name===(home?m.away:m.home))!
  const played = 'a' in m
  const label = played ? (won(t,m)?'Победа':'Поражение') : 'Начало по Москве'
  const value = played ? `${finalScore(m,home)} ${h(m.extra)}` : h(m.time||(m.game?'Онлайн':'—'))
  const url = played ? reportHref(season,m) : `https://online.vhlru.ru/online/${m.game}.html`
  const score = `<b class="${played ? won(t,m)?'positive':'negative':''}" title="${label}">${value}</b>`
  const band=played||short?'':scheduleBand(rival)
  return `<div class="match-line ${band}" ${band?`title="Соперник · ${rival.all.rank}-е место"`:''}><small>${h(short?m.day.slice(0,6):m.day)}${m.round?`<span class="po-mark" title="${stageLabel(m)}">ПО · ${roundNames[m.round]}</span>`:''}</small>
    <a href="${clubHref(rival)}">${logo(rival)}${h(rival.name)}</a><small>${home?'Дома':'Выезд'}</small>
    ${played&&short?`<a href="${gameHref(t,m)}" title="Аналитика матча">${score}</a>`:m.game?externalLink(url,score+icon('external')):score}
    ${played?(calendar?`<a class="preview-link review-link" href="${gameHref(t,m)}"
      aria-label="Аналитика матча с командой «${h(rival.name)}» · ${h(m.day)}">Разбор →</a>`:''):m.round?'':`<a class="preview-link" href="${gameHref(t,m)}"
      aria-label="Превью матча с командой «${h(rival.name)}» · ${h(m.day)}">Превью →</a>`}</div>`
}
function gamesPage(t:Team,root:HTMLElement) {
  const played = recentGames(t), future = [...upcoming(t),...(season.playoffs?.upcoming.filter(g=>g.home===t.name||g.away===t.name)??[])]
  root.innerHTML = `<article class="panel box"><div class="box-title"><h2>Матчи сезона</h2>
    ${future.length?`<a href="${scheduleHref(t)}">Сложность календаря →</a>`:''}
    <div class="club-controls">
    ${season.playoffs?`<select id="game-stage" aria-label="Этап турнира">${stageOptions}</select>`:''}
    <select id="when" aria-label="Статус матча"><option>Все матчи (${played.length+future.length})</option>
    <option>Сыграно (${played.length})</option><option>Предстоит (${future.length})</option></select>
    <select id="where" aria-label="Площадка"><option>Все площадки</option><option>Дома</option><option>На выезде</option></select></div></div>
    <small>Счёт со стороны клуба «${h(t.name)}». Время начала по Москве. Нажмите на счёт для перехода к протоколу.</small><div id="matches"></div></article>`
  const stage=root.querySelector<HTMLSelectElement>('#game-stage')
  const when=el<HTMLSelectElement>('#when'), where=el<HTMLSelectElement>('#where')
  function refresh() {
    const include=(g:Meeting)=>inStage(g,stage?.value)
    const filter = (m:Fixture|Game) => include(m)&&(!where.selectedIndex || (m.home===t.name)===(where.selectedIndex===1))
    const n=played.filter(include).length,k=future.filter(include).length
    ;['Все матчи','Сыграно','Предстоит'].forEach((label,i)=>when.options[i].text=label+' ('+[n+k,n,k][i]+')')
    const group = (title:string,rows:(Fixture|Game)[]) => rows.length ?
      `<h3>${title} · ${rows.length}</h3>${rows.map(m=>gameLine(t,m,false,true)).join('')}` : ''
    const next=future.filter(filter)
    el('#matches').innerHTML = (when.selectedIndex!==1&&next.length?scheduleLegend()+group('Предстоящие',next):'')+
      (when.selectedIndex!==2?group('Результаты',played.filter(filter)):'') || '<p>Матчей по этим условиям нет.</p>'
  }
  if(stage)stage.onchange=refresh
  when.onchange = where.onchange = refresh
  refresh()
}

const roleNames = ['Вратари','Защитники','Нападающие']
const roleLabel = ['Вратарь','Защитник','Нападающий']
const playerLink = (p:Player) => `https://vhlru.ru/players/${p.id}/`
function squad(t:Team) {
  return t.players.some(p=>p.active) ? t.players.filter(p=>p.active) : t.players.filter(p=>p.stats?.[0])
}
function face(t:Team,p:Player) {
  const initials = p.name.split(' ').slice(0,2).map(n=>n[0]).join('')
  const url = p.photo || `https://img.khl.ru/teamplayers/${t.code}/${p.id}/320.jpg`
  return `<span class="face">${h(initials)}<img loading="lazy" referrerpolicy="no-referrer" alt="" src="${h(url)}"></span>`
}
clubPage.addEventListener('error',event=>{
  const image = event.target
  if (image instanceof HTMLImageElement && image.parentElement?.classList.contains('face')) image.remove()
},true)
function rosterPage(t:Team,root:HTMLElement) {
  const current = t.players.some(p=>p.active)
  const people = squad(t)
  root.innerHTML = `<article class="panel box"><div class="box-title"><h2>${current?'Заявка клуба':'Играли в сезоне'} · ${people.length}</h2>
    <div class="club-controls"><input type="search" aria-label="Поиск игрока" placeholder="Имя или номер" id="roster-search"></div>
    </div><small>${t.coach?'Главный тренер — '+h(t.coach)+'. ':''}Выберите игрока для просмотра профиля и сравнения. ${t.photoSource ? externalLink(t.photoSource,'Фото с сайта клуба ↗'):''}</small>
    <div id="squad"></div></article>`
  const search = el<HTMLInputElement>('#roster-search')
  function refresh() {
    const q = search.value.toLowerCase().trim().replaceAll('ё','е')
    el('#squad').innerHTML = roleNames.map((name,i)=>{
      const group = people.filter(p=>p.role===i && (p.name+' '+p.number).toLowerCase().replaceAll('ё','е').includes(q))
        .sort((a,b)=>a.name.localeCompare(b.name,'ru'))
      if (!group.length) return ''
      return `<h3>${name} · ${group.length}</h3><div class="roster-grid">${group.map(p=>playerAnchor(p,
        `${face(t,p)}<div><small>№ ${h(p.number)} · ${roleLabel[i]}</small><b>${h(p.name)}</b>
         <small>${p.birth?h(p.birth)+' · '+h(p.country||''):`Матчей · ${p.stats?.[0]??0}`}</small></div>`,'athlete')).join('')}</div>`
    }).join('') || '<p>Игрок не найден.</p>'
  }
  search.oninput=refresh
  refresh()
}

// Indices follow the VHL tables, starting immediately after the club column.
const fieldStats = [
  ['И','Игры'],['Ш','Голы'],['А','Передачи'],['О','Очки'],['+/−','Полезность'],['+','Плюсы'],['−','Минусы'],
  ['Штр','Штрафные минуты'],['ШР','Голы в равных составах'],['ШБ','Голы в большинстве'],['ШМ','Голы в меньшинстве'],
  ['ШО','Голы в овертайме'],['ШП','Победные голы'],['РБ','Решающие буллиты'],['БВ','Броски в створ'],
  ['%БВ','Реализация бросков'],['БВ/И','Броски за матч'],['Вбр','Вбрасывания'],['ВВбр','Выигранные вбрасывания'],
  ['%Вбр','Выиграно вбрасываний'],['ВП/И','Время на льду за матч'],['См/И','Смены за матч'],['СПр','Силовые приёмы'],['БлБ','Блокированные броски']
]
const goalieStats = [
  ['И','Игры'],['В','Победы'],['П','Поражения'],['ИБ','Игры с буллитами'],['БВ','Броски по воротам'],['ПШ','Пропущенные шайбы'],
  ['ОБ','Отражённые броски'],['%ОБ','Процент отражённых бросков'],['КН','Коэффициент надёжности'],
  ['Ш','Голы'],['А','Передачи'],['СМ','Сухие матчи'],['Штр','Штрафные минуты'],['ВП','Время на льду']
]
function valueOfStat(p:Player,key:number) {
  const val=p.stats?.[key]
  if(val==null) return '—'
  if(typeof val==='string') return h(val)
  if(!p.role && key===8) return val.toFixed(2).replace('.',',')
  if((p.role?fieldStats:goalieStats)[key][0].startsWith('%')) return val.toFixed(1).replace('.',',')+'%'
  return (key===4 && p.role && val>0?'+':'')+String(val).replace('.',',')
}
function statNumber(p:Player,key:number) {
  const v=p.stats?.[key]
  if(typeof v==='string') {
    const [min,sec]=v.split(':').map(Number)
    return 60*min+sec
  }
  return v??0
}
const preferLow = (goalie:boolean,k:number) => (goalie?[2,5,8,12]:[6,7]).includes(k)
function eligible<T extends Player>(players:T[],key:number,minimum:number,goalie:boolean) {
  const direction=preferLow(goalie,key)?1:-1
  return players.filter(p=>Number(p.stats?.[0])>=minimum && p.stats?.[key]!=null)
    .sort((a,b)=>direction*(statNumber(a,key)-statNumber(b,key)) || statNumber(b,0)-statNumber(a,0) || a.name.localeCompare(b.name,'ru'))
}
type RatedPlayer = Player & {clubs:Team[]}

// Combine stints before applying the minimum number of games or comparing players.
function leaguePlayers(teams:Team[]):RatedPlayer[] {
  const groups = new Map<string,RatedPlayer[]>()
  for (const team of teams) for (const player of team.players) {
    if (!player.stats || !player.stats[0]) continue
    const group = groups.get(player.id) ?? []
    group.push({...player, clubs:[team]})
    groups.set(player.id,group)
  }
  return [...groups.values()].map(group=>{
    if (group.length===1) return group[0]
    group.sort((a,b)=>Number(!!b.active)-Number(!!a.active) || statNumber(b,0)-statNumber(a,0))
    const player = group[0]
    const sum = (i:number)=>group.reduce((total,p)=>total+statNumber(p,i),0)
    const weighted = (i:number)=>group.reduce((total,p)=>total+statNumber(p,i)*statNumber(p,0),0)/sum(0)
    const rate = (n:number,d:number,digits=1)=>d ? Number((n/d).toFixed(digits)) : null
    const minutes = (s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
    const stats:NonNullable<Player['stats']> = player.stats!.map((_,i)=>sum(i))
    if (player.role) {
      stats[15]=rate(100*sum(1),sum(14))
      stats[16]=sum(14)?rate(sum(14),sum(0)):null
      stats[19]=rate(100*sum(18),sum(17))
      stats[20]=minutes(Math.round(weighted(20)))
      stats[21]=Number(weighted(21).toFixed(1))
    } else {
      stats[7]=rate(100*sum(6),sum(4))
      stats[8]=rate(3600*sum(5),sum(13),2)
      stats[13]=minutes(sum(13))
    }
    return {...player,stats,clubs:group.flatMap(p=>p.clubs)}
  })
}

function statsPage(t:Team|null,root:HTMLElement,post=false) {
  const anchor=(p:Player,body:string,cls='')=>playerAnchor(p,body,cls,post)
  const teams=playerTeams(season,post)
  const pool = t ? t.players.map(p=>({...p,clubs:[t]})) : leaguePlayers(teams)
  const teamNames = (p:RatedPlayer)=>p.clubs.map(c=>c.name).join(' · ')
  const source = playerSource(season,post,t)
  const played = post?0:t ? t.all.games : Math.max(...season.teams.map(team=>team.all.games))
  root.innerHTML=`<article class="panel box">
    ${playerSwitch(t,'ratings',post)}
    <div class="club-controls rating-filters">
      ${root===clubPage?playerTeamSelect('leader-team',t,post):''}
      <select aria-label="Амплуа" id="role"><option>Все полевые</option><option>Защитники</option><option>Нападающие</option><option>Вратари</option></select>
      <select aria-label="Минимум матчей" id="minimum">${[1,5,10,20].map(n=>`<option value="${n}" ${n===5&&played>=5?'selected':''}>От ${n} ${n===1?'матча':'матчей'}</option>`).join('')}</select>
      <select aria-label="Показатель" id="metric"></select>
    </div>
    <div id="ratings"></div></article>
    <article class="panel all-players ${t?'':'league-table'}"><div class="box-title"><h2>${t?'Статистика за клуб':'Статистика игроков лиги'}</h2>
      ${t?'':'<label class="search">'+icon('search')+'<input type="search" id="find-player" placeholder="Игрок или клуб" aria-label="Игрок или клуб"></label>'}
      ${externalLink(source,'Источник ВХЛ ↗')}</div>
      <small>${t?'Участники сезона с выбранным амплуа, включая покинувших клуб. Минимум матчей применяется только к рейтингу.':
        'Учитываются матчи за все клубы на выбранном этапе. После перехода среднее время на льду и число смен рассчитаны по клубным средним с учётом числа игр.'}</small>
      <div class="scroll"><table aria-label="Статистика игроков"><thead></thead><tbody></tbody></table></div>
      ${t?'':'<div class="player-count"><small role="status"></small><button type="button" class="primary">Показать ещё</button></div>'}
      <details><summary>Обозначения столбцов</summary><dl></dl></details></article>`
  if(root===clubPage)el('#leader-team').onchange=e=>{
    location.hash=leaderHref(season,post,teams.find(c=>c.code===(e.target as HTMLSelectElement).value))
  }
  const role=el<HTMLSelectElement>('#role'),metric=el<HTMLSelectElement>('#metric'),minimum=el<HTMLSelectElement>('#minimum')
  let key=3,ascending=false
  const isGoalie=()=>role.selectedIndex===3
  const fields=()=>isGoalie()?goalieStats:fieldStats
  const players=()=>pool.filter(p=>p.stats && (role.selectedIndex===0?p.role!==0:p.role===role.selectedIndex%3))
  const search = root.querySelector<HTMLInputElement>('#find-player')
  const normalize = (s:string)=>s.toLowerCase().replaceAll('ё','е')
  function leagueGroup(list:RatedPlayer[],k:number,best:boolean) {
    const order = best ? list : [...list].sort((a,b)=>
      (preferLow(isGoalie(),k)?-1:1)*(statNumber(a,k)-statNumber(b,k)))
    const count=Math.min(3,Math.floor(order.length/2))
    const cutoff = statNumber(order[count-1],k)
    const entries = order.filter((p,i)=>i<count || statNumber(p,k)===cutoff)
    const line = (p:RatedPlayer)=>anchor(p,
      `${face(p.clubs[0],p)}<span>${h(p.name)}<small>${h(teamNames(p))} · И ${p.stats![0]}</small></span><b>${valueOfStat(p,k)}</b>`,'leader-line')
    return `<div class="rank-group league-group">
      <h3 class="${best?'positive':'negative'}">${best?'Лучшие':'Худшие'} · ${fields()[k][1]}</h3>
      ${entries.slice(0,count).map(line).join('')}
      ${entries.length>count?`<details><summary>Ещё ${entries.length-count} с тем же результатом</summary>${entries.slice(count).map(line).join('')}</details>`:''}</div>`
  }
  function ranking() {
    const k=+metric.value
    const list=eligible(players(),k,+minimum.value,isGoalie())
    const rankBox=(best:boolean)=>{
      if (!t) return leagueGroup(list,k,best)
      const extreme=best?list[0]:list.at(-1)!
      const ties=list.filter(p=>statNumber(p,k)===statNumber(extreme,k))
      return `<div class="rank-group"><h3 class="${best?'positive':'negative'}">${best?'Лучший':'Худший'} показатель · ${valueOfStat(extreme,k)}</h3>
        ${ties.map(p=>anchor(p,`${face(t,p)}<span>${h(p.name)}</span><small>И · ${p.stats![0]}</small>`,'leader-line')).join('')}</div>`
    }
    const note=`${fields()[k][1]} · ${preferLow(isGoalie(),k)?'меньше':'больше'} — лучше. В выборке ${list.length}.`
    el('#ratings').innerHTML=`<small>${note}</small>`+(list.length<2?
      '<p>Недостаточно игроков с данными. Уменьшите минимум матчей.</p>':
      statNumber(list[0],k)===statNumber(list.at(-1)!,k)?
        `<p>У всех одинаковый результат · ${valueOfStat(list[0],k)}</p>`:
        `<div class="rating-pair">${rankBox(true)}${rankBox(false)}</div>`)
  }
  function statsTable(limit=50) {
    const all=players().filter(p=>t || statNumber(p,0)>=+minimum.value)
    const headers=fields()
    all.sort((a,b)=>{
      if(key===-1) return (ascending?1:-1)*a.name.localeCompare(b.name,'ru')
      const missing=Number(a.stats![key]==null)-Number(b.stats![key]==null)
      return missing || (ascending?1:-1)*(statNumber(a,key)-statNumber(b,key)) ||
        statNumber(b,0)-statNumber(a,0) || a.name.localeCompare(b.name,'ru')
    })
    const column=(i:number,label:string,title:string)=>`<th ${i===key?`aria-sort="${ascending?'ascending':'descending'}"`:''}>
      <button title="${title}" data-player-sort="${i}">${label}${i===key?icon('arrow'):''}</button></th>`
    el('.all-players thead').innerHTML=`<tr>${column(-1,'Игрок','Фамилия и имя')}${headers.map(([abbr,title],i)=>column(i,abbr,title)).join('')}</tr>`
    const q=normalize(search?.value.trim()??'')
    const results=all.map((p,i)=>({p,i})).filter(({p})=>!q || normalize(playerSearch(p)).includes(q))
    const shown=t?results:results.slice(0,limit)
    el('.all-players tbody').innerHTML=shown.map(({p,i})=>`<tr><td>${anchor(p,`<small>${t?h(p.number):i+1}</small> ${h(p.name)}`)}
      ${externalLink(playerLink(p),`<span aria-label="Профиль ВХЛ · ${h(p.name)}">↗</span>`,'vhl-profile')}
      ${t?'':`<div class="player-clubs">${p.clubs.map(c=>`<a href="${clubPlayersHref(c,post)}">${h(c.name)}</a>`).join(' · ')}</div>`}</td>
      ${headers.map(([,title],i)=>`<td title="${title}" class="${i===key?'sorted':''}">${valueOfStat(p,i)}</td>`).join('')}</tr>`).join('')
    if (!t) {
      el('.player-count small').textContent=results.length ? `Показано ${shown.length} из ${results.length}` : 'Игроки не найдены'
      const more=el('.player-count button')
      more.hidden=shown.length>=results.length
      more.onclick=()=>statsTable(limit+50)
    }
    el('.all-players dl').innerHTML=headers.map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('')
    each('[data-player-sort]',b=>b.onclick=()=>{
      const next=Number(b.dataset.playerSort)
      ascending=key===next?!ascending:next===-1||preferLow(isGoalie(),next)
      key=next
      statsTable()
    })
  }
  function refresh() {
    key=+metric.value
    ascending=preferLow(isGoalie(),key)
    ranking()
    statsTable()
    const scroll=el('.all-players .scroll')
    const sorted=el('.all-players th[aria-sort]')
    scroll.scrollLeft=Math.max(0,sorted.offsetLeft+sorted.offsetWidth-scroll.clientWidth+18)
  }
  function changeRole() {
    const first=isGoalie()?7:3
    const categories=[first,...fields().map((_,i)=>i).filter(i=>i!==first)]
    metric.innerHTML=categories.map(i=>`<option value="${i}">${fields()[i][1]}</option>`).join('')
    refresh()
  }
  role.onchange=changeRole
  metric.onchange=refresh
  minimum.onchange=t?ranking:refresh
  if(search) search.oninput=()=>statsTable()
  changeRole()
}
// Both deferred scripts are now ready, including direct links to a club.
void loadLeague()
