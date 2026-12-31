const opponentLabels=['Топ-8','9–16 места','Вне топ-16','Без места','Зона плей-офф','Все соперники']

function opponentGroups(s:Season,t:Team,before:boolean,venue:Venue,limit=Infinity) {
  const clubs=new Map(s.teams.map(team=>[team.name,team]))
  const dayIndex=new Map(s.days.map((day,i)=>[day,i]))
  const relevant=(g:Meeting)=>(venue!=='away' && t.name===g.home) || (venue!=='home' && t.name===g.away)
  const played=limit?s.matches.filter(g=>t.name===g.home||t.name===g.away).slice(-limit):[]
  const groups=opponentLabels.map(label=>({label,max:maximum(s),games:[] as Meeting[],n:0,wins:0,points:0,gf:0,ga:0,left:0}))
  for(const g of [...played,...s.upcoming]) {
    if(!relevant(g)) continue
    const home=t.name===g.home
    const rival=clubs.get(home?g.away:g.home)!
    const rank=before && 'a' in g?rival.ranks[dayIndex.get(g.day)!-1]:rival.all.rank
    const band=!rank?3:rank<=8?0:rank<=16?1:2
    for(const i of band<2?[band,4,5]:[band,5]) {
      const row=groups[i]
      row.games.push(g)
      if(!('a' in g)) { row.left++; continue }
      row.n++
      const win=won(t,g)
      row.wins+=Number(win)
      row.points+=earned(s,t.name,g)
      row.gf+=home?g.a:g.b
      row.ga+=home?g.b:g.a
    }
  }
  return groups
}
type OpponentGroup=ReturnType<typeof opponentGroups>[number]
const earnedRate=(r:OpponentGroup)=>100*r.points/(r.max*r.n)
const percentBar=(value:number)=>Number.isFinite(value)?
  `<span class="rate-bar"><i style="width:${value}%"></i><b>${decimal(value)}%</b></span>`:'—'

function opponentsPage(t:Team,root:HTMLElement) {
  const pastSeason=previousSeason(season)
  const pastClub=pastSeason&&relativeClub(pastSeason,t.name)
  const distance=pastClub?Math.min(t.all.games,pastClub.all.games):0
  root.innerHTML=`<article class="panel box rivals">
    <div class="box-title"><h2>Сила соперников</h2>
      <a href="${forecastHref(t)}">${season.upcoming.length?'Прогноз таблицы':'Итоги сезона'} →</a></div>
    <div class="club-controls">
      <select id="rank-date" aria-label="Когда определять место соперника">
        <option>По таблице сезона</option><option>Перед матчем</option></select>
      <select id="rival-venue" aria-label="Площадка"><option value="all">Все площадки</option>
        <option value="home">Дома</option><option value="away">На выезде</option></select>
    </div>
    <div id="rival-summary"></div>
  </article>
  <article class="panel box rivals">
    <div class="box-title"><h2>Разбор по группам</h2><div class="club-controls">
      <select id="rival-band" aria-label="Группа соперников">${opponentLabels.map((label,i)=>`<option value="${i}">${label}</option>`).join('')}</select>
    </div></div>
    <div id="rival-detail"></div>
  </article>`
  const date=el<HTMLSelectElement>('#rank-date')
  const where=el<HTMLSelectElement>('#rival-venue')
  const band=el<HTMLSelectElement>('#rival-band')
  const filters=location.hash.split('/')[4]?.match(/^(all|home|away)-([01])-([0-5])$/)
  if(filters) {
    where.value=filters[1]
    date.selectedIndex=+filters[2]
    band.value=filters[3]
  }
  function refresh() {
    const before=!!date.selectedIndex, venue=where.value as Venue
    const groups=opponentGroups(season,t,before,venue)
    band.options[3].hidden=!before
    if(!before && band.value==='3') band.value='0'
    const comparison=distance&&pastSeason?opponentGroups(pastSeason,pastClub!,before,venue,distance):null
    const current=distance===t.all.games?groups:opponentGroups(season,t,before,venue,distance)
    const cells=(r:OpponentGroup)=>`<td>${r.n}</td><td>${r.n?r.points+' из '+r.max*r.n:'—'}</td>
      <td>${percentBar(earnedRate(r))}</td><td>${r.n?decimal(100*r.wins/r.n)+'%':'—'}</td>
      <td>${r.n?r.gf+'–'+r.ga:'—'}</td><td>${r.n?signed(r.gf-r.ga):'—'}</td><td>${r.n?r.max*r.n-r.points:'—'}</td><td>${r.left}</td>`
    const headers='<th>Игры</th><th>Очки</th><th>% очков</th><th>% побед</th><th>Шайбы</th><th>+/−</th><th>Потеряно</th><th>Осталось</th>'
    el('#rival-summary').innerHTML=`<p class="analysis-note">${before?
      'Берём место на конец предыдущего игрового дня. До первой игры соперника его место неизвестно. Для будущих встреч берём текущую таблицу.':
      'Соперники сгруппированы по последней таблице выбранного сезона. Зона плей-офф объединяет места с 1-го по 16-е.'} Выберите группу, чтобы увидеть матчи и рейтинг клубов.</p>
      <div class="scroll"><table class="analysis-table" aria-label="Результаты по силе соперников">
      <thead><tr><th>Соперники</th>${headers}</tr></thead><tbody>
      ${groups.map((r,i)=>i===3&&!r.n?'':`<tr data-band="${i}"><td><button>${r.label}</button></td>${cells(r)}</tr>`).join('')}
      </tbody></table></div>
      ${comparison?`<h3>Доля очков со старта сезона · ${gameCount(distance)}</h3>
        <div class="band-comparison">${[0,1,2].map(i=>{
          const a=earnedRate(current[i]),b=earnedRate(comparison[i]),delta=a-b
          return `<div><b>${opponentLabels[i]}</b><strong class="${delta>0?'positive':delta<0?'negative':''}">${Number.isFinite(delta)?(delta>0?'+':'')+decimal(delta)+' п. п.':'—'}</strong>
            <div class="band-season"><small>${season.label} · ${gameCount(current[i].n)}</small><b>${format('efficiency',a)}</b></div>
            <div class="band-season"><small>${pastSeason!.label} · ${gameCount(comparison[i].n)}</small><b>${format('efficiency',b)}</b></div>
            ${comparisonBar(a,b)}</div>`
        }).join('')}</div>`:''}`
    function detail(){
      const i=+band.value
      const suffix=venue==='all'&&!before&&!i?'':`/${venue}-${Number(before)}-${i}`
      const href=(club:Team)=>clubHref(club,'opponents')+suffix
      if(location.hash!==href(t)) history.replaceState(null,'',href(t))
      const group=groups[i]
      each('[data-band]',tr=>tr.querySelector('button')!.setAttribute('aria-pressed',String(tr.dataset.band===band.value)))
      const ranking=season.teams.map(team=>({team,row:opponentGroups(season,team,before,venue)[i]}))
        .filter(x=>x.row.n).sort((a,b)=>earnedRate(b.row)-earnedRate(a.row)||b.row.n-a.row.n||a.team.all.rank-b.team.all.rank)
      const fixtureList=group.games.filter(g=>!('a' in g))
      const results=group.games.filter(g=>'a' in g)
      el('#rival-detail').innerHTML=`<div class="rival-breakdown">
        <div><h3>Матчи · ${h(t.name)}</h3><div class="scores rival-matches">
        ${fixtureList.length?`<small>Предстоит · ${fixtureList.length} · МСК</small>${fixtureList.map(g=>gameLine(t,g,true)).join('')}`:''}
        ${results.length?`<small>Сыграно · ${results.length} · счёт со стороны клуба</small>${results.map(g=>gameLine(t,g,true)).join('')}`:''}
        ${group.games.length?'':'В этой группе нет матчей.'}</div></div>
        <div><h3>Рейтинг клубов по доле очков</h3>
        ${ranking.length?`<div class="scroll"><table class="analysis-table" aria-label="Рейтинг по группе соперников">
          <thead><tr><th>Клуб</th>${headers}</tr></thead><tbody>
          ${ranking.map(({team,row},j)=>`<tr class="${team===t?'chosen':''}"><td><a href="${href(team)}">${j+1}. ${h(team.name)}</a></td>${cells(row)}</tr>`).join('')}
        </tbody></table></div>`:'Нет сыгранных матчей.'}</div></div>`
    }
    band.onchange=detail
    each('[data-band]',tr=>tr.onclick=()=>{
      band.value=tr.dataset.band!
      detail()
      band.scrollIntoView({block:'center'})
    })
    detail()
  }
  date.onchange=where.onchange=refresh
  refresh()
}
