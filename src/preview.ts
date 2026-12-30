function fixtureKey(t:Team,m:Meeting) {
  return m.game || calendarKey(t,m)
}

function calendarKey(t:Team,m:Meeting) {
  const home=m.home===t.name
  return encodeURIComponent([home?'home':'away',home?m.away:m.home,m.day].join('-'))
}

// Use only earlier results for each prediction, including the home-win benchmark.
function matchOdds(s:Season,fixture:Fixture) {
  const ratings=new Map(s.teams.map(t=>[t.name,1500]))
  const games=new Map(s.teams.map(t=>[t.name,0]))
  const probability=(m:Meeting)=>1/(1+10**((ratings.get(m.away)!-ratings.get(m.home)!-35)/400))
  const ready=(m:Meeting)=>games.get(m.home)!>=10 && games.get(m.away)!>=10
  let wins=0, count=0, error=0, baseline=0
  for(const [i,m] of [...s.matches].reverse().entries()) {
    const p=probability(m), outcome=Number(m.a>m.b)
    if(ready(m)) {
      count++
      error+=(outcome-p)**2
      baseline+=(outcome-wins/i)**2
    }
    wins+=outcome
    const change=20*(outcome-p)
    ratings.set(m.home,ratings.get(m.home)!+change)
    ratings.set(m.away,ratings.get(m.away)!-change)
    for(const name of [m.home,m.away]) games.set(name,games.get(name)!+1)
  }
  return {percent:ready(fixture)?Math.round(100*probability(fixture)):null,count,error,baseline}
}

function oddsPanel(m:Fixture) {
  const {percent,count,error,baseline}=matchOdds(season,m)
  if(percent===null) return '<small>Прогноз появится после 10 матчей каждой команды.</small>'
  return `<div class="odds">
    <small>Шанс победы · с учётом ОТ и буллитов</small>
    <div><b>${percent}%</b><b>${100-percent}%</b></div>
    <div class="odds-bar" aria-hidden="true"><i style="width:${percent}%"></i></div>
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
  if(!previous) return '—'
  const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ')
  function date(day:string) {
    const [d,month]=day.split(' ')
    const i=months.indexOf(month)
    return i<0?NaN:Date.UTC(Number(season.label.slice(0,4))+Number(i<6),i,+d)
  }
  const gap=(date(m.day)-date(previous.day))/86400000
  return Number.isFinite(gap)&&gap>0?String(gap-1):'—'
}

function previewForm(t:Team) {
  const recent=matches(t,'all').slice(0,10)
  const points=(n:number)=>{
    const part=recent.slice(0,n)
    return part.length===n?part.reduce((sum,g)=>sum+(won(t,g)?2:g.extra?1:0),0)+' из '+2*n:'—'
  }
  return `<div><b>${h(t.name)}</b>
    <div class="form">${[...recent].reverse().map(g=>{
      const win=won(t,g)
      return `<span class="${win?'win':'loss'}" title="${h(result(g))}">${win?'В':'П'}${h(g.extra)}</span>`
    }).join('') || 'Нет матчей'}</div>
    <small>За 5 игр · <b>${points(5)}</b> &nbsp; За 10 игр · <b>${points(10)}</b></small></div>`
}

function previewStats(home:Team,away:Team,m:Fixture) {
  const row=(label:string,a:string,b:string)=>`<div class="match-stat"><b>${a}</b><span>${label}</span><b>${b}</b></div>`
  function stats(split:boolean) {
    const a=metrics(home,split?'home':'all'), b=metrics(away,split?'away':'all')
    const keys:Key[]=['games','efficiency','gfAvg','gaAvg','minAvg']
    return keys.map(k=>row(columns[k][1],format(k,a[k]),format(k,b[k]))).join('')
  }
  const special=(t:Team,k:'ppRate'|'pkRate')=>t.power[k==='ppRate'?'pp':'pk']?format(k,t.power[k]):'—'
  return `<article class="panel box">
    <div class="box-title"><h2>Сравнение команд</h2></div>
    ${row('Показатель',h(home.name),h(away.name))}
    ${row('Дней отдыха по календарю',restDays(home,m),restDays(away,m))}
    <h3>Весь сезон</h3>${stats(false)}
    ${row('Реализация большинства',special(home,'ppRate'),special(away,'ppRate'))}
    ${row('Игра в меньшинстве',special(home,'pkRate'),special(away,'pkRate'))}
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

function previewMeetings(home:Team,away:Team) {
  const rows=seasons.slice(seasons.indexOf(season)).flatMap(s=>s.matches
    .filter(g=>g.home===home.name && g.away===away.name || g.home===away.name && g.away===home.name)
    .map(g=>{
      const line=`<small>${h(g.day)} · ${h(s.label)}</small><span>${h(g.home)} <b>${g.a}:${g.b} ${h(g.extra)}</b> ${h(g.away)}</span>`
      return g.game?externalLink(`https://vhlru.ru/report/${s.id}/?idgame=${g.game}`,line,'past-game'):`<div class="past-game">${line}</div>`
    }))
  return rows.join('') || '<small>В доступных сезонах очных встреч ещё не было.</small>'
}

function previewPlayers(t:Team) {
  const roster=squad(t)
  const list=(goalie:boolean)=>eligible(roster.filter(p=>(p.role===0)===goalie),goalie?13:3,1,goalie)
    .slice(0,goalie?2:3).map(p=>externalLink(playerLink(p),`${face(t,p)}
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
  const back=`<a class="back" href="${clubHref(t,'games')}">← Матчи клуба «${h(t.name)}»</a>`
  const title=el('#club-title')
  title.innerHTML=back+'<h1>Превью матча</h1>'
  if(!m) {
    const played=matches(t,'all').find(sameMatch)
    clubPage.innerHTML=`<article class="panel box">${played?'Матч завершён.'+gameLine(t,played):'Матча больше нет в расписании.'}</article>`
    return
  }
  const [home,away]=[m.home,m.away].map(name=>season.teams.find(team=>team.name===name)!)
  document.title=`${m.home} — ${m.away} · Превью матча | Хоккейная Югра`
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
