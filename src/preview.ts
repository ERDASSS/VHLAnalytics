const gameHref=(t:Team,g:Meeting,s=season)=>clubHref(t,'games',s)+'/'+fixtureKey(t,g)

function fixtureKey(t:Team,m:Meeting) {
  return m.tournament?'ext-'+calendarKey(t,m):m.game || calendarKey(t,m)
}

function calendarKey(t:Team,m:Meeting) {
  const home=m.home===t.name
  return encodeURIComponent([home?'home':'away',home?m.away:m.home,m.day].join('-'))
}

function oddsPanel(m:Fixture) {
  const {probability,ready,count,error,baseline}=seasonElo(season)
  if(!ready(m)) return '<small>Прогноз появится после 10 матчей каждой команды.</small>'
  const percent=Math.round(100*probability(m))
  return `<div class="odds">
    <small>Шанс победы · с учётом ОТ и буллитов</small>
    <div><b>${percent}%</b><b>${100-percent}%</b></div>
    ${comparisonBar(percent,100-percent)}
    <details><summary>Как рассчитан прогноз</summary>
      У всех клубов на старте 1500 баллов Elo. Поправка за свой лёд +35, коэффициент изменения 20.
      Учитываются только известные результаты этого сезона. Составы, травмы и будущие игры в расчёт не входят.
      ${count?`<p>Проверка за сезон охватывает ${count} ${plural(count,'матч','матча','матчей')}. Для каждой встречи использованы только предыдущие результаты после того, как оба клуба сыграли минимум 10 раз.
      Средняя квадратичная ошибка вероятности (оценка Брайера) — ${decimal(error/count,3)}.
      При прогнозе по доле побед хозяев в лиге к моменту игры — ${decimal(baseline/count,3)}. Чем меньше, тем лучше.</p>`:''}
    </details></div>`
}

function restDays(t:Team,m:Fixture) {
  const schedule=upcoming(t)
  const previous=schedule[schedule.indexOf(m)-1] ?? matches(t,'all')[0]
  return restBetween(season,m,previous)??NaN
}

function previewForm(t:Team,games=recentGames(t)) {
  const recent=games.slice(0,10)
  const points=(n:number)=>{
    const part=recent.slice(0,n)
    if(part.some(g=>g.round))return part.length===n?part.filter(g=>won(t,g)).length+' побед из '+n:'—'
    return part.length===n?clubPoints(t,part)+' из '+maximum(t)*n:'—'
  }
  return `<div><b>${h(t.name)}</b>
    <div class="form">${[...recent].reverse().map(g=>{
      const win=won(t,g)
      return `<span class="${win?'win':'loss'}" title="${h(result(g))}">${win?'В':'П'}${h(g.extra)}</span>`
    }).join('') || 'Нет матчей'}</div>
    <small>За 5 игр · <b>${points(5)}</b> &nbsp; За 10 игр · <b>${points(10)}</b></small></div>`
}

function previewStats(home:Team,away:Team,m:Fixture) {
  const row=(label:string,a:number,b:number,k?:Key)=>splitStat(label,a,b,{className:'match-stat',format:k?n=>format(k,n):String})
  function stats(split:boolean) {
    const a=metrics(home,split?'home':'all'), b=metrics(away,split?'away':'all')
    const keys:Key[]=['games','efficiency','gfAvg','gaAvg','minAvg']
    return keys.map(k=>row(columns[k][1],a[k],b[k],k)).join('')
  }
  const special=(t:Team,k:'ppRate'|'pkRate')=>t.power[k==='ppRate'?'pp':'pk']?t.power[k]:NaN
  return `<article class="panel box">
    <div class="box-title"><h2>Сравнение команд</h2></div>
    <div class="split-head"><b>${h(home.name)}</b><b>${h(away.name)}</b></div>
    ${row('Дней отдыха по календарю',restDays(home,m),restDays(away,m))}
    <h3>Весь сезон</h3>${stats(false)}
    ${row('Реализация большинства',special(home,'ppRate'),special(away,'ppRate'),'ppRate')}
    ${row('Игра в меньшинстве',special(home,'pkRate'),special(away,'pkRate'),'pkRate')}
    <h3>Хозяева дома · гости на выезде</h3>${stats(true)}
  </article>`
}

function matchFactors(home:Team,away:Team) {
  const gap=Math.abs(home.all.points-away.all.points)
  const ahead=home.all.points>away.all.points?home:away
  const lines:string[]=[]
  if(home.all.games && away.all.games) {
    const lead=gap?`«${h(ahead.name)}» впереди на ${gap} ${plural(gap,'очко','очка','очков')}.`:'У команд поровну очков.'
    const cutoff=season.teams.find(team=>team.all.rank===16)
    const margins=cutoff?[home,away].map(t=>`«${h(t.name)}» ${signed(t.all.points-cutoff.all.points)}`).join(', '):''
    lines.push(lead+(cutoff?` Разница в очках с 16-м местом — ${margins}.`:''))
  }
  if(home.home.games && away.away.games)
    lines.push(`«${h(home.name)}» дома набирает ${format('efficiency',metrics(home,'home').efficiency)} возможных очков, «${h(away.name)}» на выезде — ${format('efficiency',metrics(away,'away').efficiency)}.`)
  const duels=[[home,away],[away,home]].filter(([a,b])=>a.power.pp && b.power.pk)
  const strength=([a,b]:Team[])=>a.power.ppRate-b.power.pkRate
  const best=duels.sort((a,b)=>strength(b)-strength(a))[0]
  if(best) {
    const [a,b]=best
    lines.push(`«${h(a.name)}» реализует ${format('ppRate',a.power.ppRate)} попыток большинства. «${h(b.name)}» нейтрализует ${format('pkRate',b.power.pkRate)} попыток соперников.`)
  }
  return lines.length?`<article class="panel box match-factors"><div class="box-title"><h2>Ключевые факторы</h2></div>
    ${lines.map(line=>`<p>${line}</p>`).join('')}</article>`:''
}

function previewMeetings(home:Team,away:Team,before?:Game) {
  const editions=data.seasons.includes(season)?data.seasons.slice(data.seasons.indexOf(season)):[season]
  const rows=editions.flatMap(s=>allGames(s)
    .filter(g=>!before||s!==season||fixtureDay(s,g)<fixtureDay(s,before))
    .filter(g=>[g.home,g.away].every(n=>[clubKey(home.name),clubKey(away.name)].includes(clubKey(n))))
    .map(g=>{
      const line=`<small>${h(g.day)} · ${h(s.label)}${g.round?` · ${stageLabel(g)}`:''}</small><span>${h(g.home)} <b>${g.a}:${g.b} ${h(g.extra)}</b> ${h(g.away)}</span>`
      const team=relativeClub(s,home.name)!
      return `<a class="past-game" href="${gameHref(team,g,s)}">${line}</a>`
    }))
  return rows.join('')+`<a class="map-jump" href="${seriesHref({s:season,t:home},{s:season,t:away})}">Вся история встреч</a>`
}

function previewPlayers(t:Team) {
  const roster=squad(t)
  const list=(goalie:boolean)=>eligible(roster.filter(p=>(p.role===0)===goalie),goalie?13:3,1,goalie)
    .slice(0,goalie?2:3).map(p=>playerAnchor(p,`${face(t,p)}
      <span>${h(p.name)}<small>${gameCount(statNumber(p,0))} · ${goalie?
        'КН '+valueOfStat(p,8):valueOfStat(p,1)+' гол. + '+valueOfStat(p,2)+' пер.'}</small></span>
      <b>${valueOfStat(p,goalie?7:3)}</b>`,'leader-line')).join('') || '<small>Нет статистики</small>'
  return `<article class="panel box"><div class="box-title"><h2>${h(t.name)}</h2>
    <a href="${clubHref(t,'players')}">Все игроки →</a></div>
    <h3>Бомбардиры · очки</h3>${list(false)}
    <h3>Вратари · отражённые броски</h3>${list(true)}
    <small>По игровому времени за клуб. Стартовый вратарь неизвестен.</small></article>`
}

function matchPreview(t:Team,key:string) {
  // Links made before the league assigned an ID must survive the next update.
  const sameMatch=(g:Meeting)=>g.game===key || calendarKey(t,g)===key
  const m=upcoming(t).find(sameMatch)
  const back=calendarMatchReturn?.match===location.hash?
    `<a class="back" href="${escapeHtml(calendarMatchReturn.href)}">← К календарю лиги</a>`:
    `<a class="back" href="${clubHref(t,'games')}">← Матчи клуба «${h(t.name)}»</a>`
  const title=el('#club-title')
  title.innerHTML=back+'<h1>Превью матча</h1>'
  if(!m) {
    const played=recentGames(t).find(sameMatch)
    if(played)return matchReview(played,back)
    clubPage.innerHTML='<article class="panel box">Матча больше нет в расписании.</article>'
    return
  }
  const [home,away]=[m.home,m.away].map(name=>season.teams.find(team=>team.name===name)!)
  document.title=displayText(`${m.home} — ${m.away} · Превью матча | Хоккейная Югра`)
  const online=m.game?`https://online.vhlru.ru/online/${m.game}.html`:''
  el<HTMLAnchorElement>('#source').href='https://vhlru.ru/calendar/'+season.id+'/'
  title.innerHTML+=`<p class="league-caption">${h(m.day)} · ${m.time?h(m.time)+' МСК':'Время не указано'}
    ${online?' · '+externalLink(online,'Онлайн ВХЛ ↗'):''}</p>`
  const team=(a:Team)=>`<a class="match-team" href="${clubHref(a)}">
    <small>${a===home?'Хозяева':'Гости'}</small>${logo(a)}<strong>${h(a.name)}</strong>
    <small>${a.all.rank}-е место · ${a.all.points} ${plural(a.all.points,'очко','очка','очков')} · ${gameCount(a.all.games)}</small></a>`
  clubPage.innerHTML=`<div class="match-preview">
    <article class="panel box match-banner">${team(home)}${oddsPanel(m)}${team(away)}</article>
    ${previewStats(home,away,m)}
    <div class="match-side">${matchFactors(home,away)}
      <article class="panel box match-form"><div class="box-title"><h2>Текущая форма</h2><small>Свежие игры справа</small></div>
        ${previewForm(home)}${previewForm(away)}</article>
      <article class="panel box"><div class="box-title"><h2>Личные встречи</h2></div>${previewMeetings(home,away)}</article>
    </div>
    ${previewPlayers(home)}${previewPlayers(away)}
  </div>`
}
