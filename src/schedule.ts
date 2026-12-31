const scheduleHref=(t?:Team,s=season)=>`#schedule/${s.id}${t?'/'+t.code:''}`
const calendarMonths='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ')
const dayMs=86400000
function fixtureDay(s:Season,m:Meeting) {
  const [day,month]=m.day.trim().split(/\s+/)
  const i=calendarMonths.indexOf(month)
  return i<0?NaN:Date.UTC(Number(s.label.slice(0,4))+Number(i<6),i,+day)/dayMs
}
function restBetween(s:Season,m:Fixture,previous?:Meeting) {
  if(!previous) return null
  const gap=fixtureDay(s,m)-fixtureDay(s,previous)
  return Number.isFinite(gap)&&gap>0?gap-1:null
}

const scheduleBand=(t:Team)=>!t.all.games||!t.all.rank?'unrated':t.all.rank<=8?'elite':t.all.rank<=16?'middle':'outside'
const scheduleLegend=()=>`<div class="schedule-key"><small>Место соперника</small><span class="elite">1–8</span>
  <span class="middle">9–16</span><span class="outside">17 и ниже</span></div>`

function remainingSchedule(s:Season,updated:string,windowDays:number) {
  const clubs=new Map(s.teams.map(t=>[t.name,t]))
  // Calendar windows start on the Moscow date of the snapshot, including that day.
  const start=Math.floor((Date.parse(updated)+3*3600000)/dayMs)
  const mean=(values:number[])=>values.length?values.reduce((a,b)=>a+b,0)/values.length:NaN
  return s.teams.map(team=>{
    const involved=(m:Meeting)=>m.home===team.name || m.away===team.name
    let previous:Meeting|undefined=s.matches.find(involved)
    const fixtures=s.upcoming.filter(involved).map(m=>{
      const home=m.home===team.name
      const rival=clubs.get(home?m.away:m.home)!
      const split=home?rival.away:rival.home
      const rate=(stats:Stats)=>stats.games?50*stats.points/stats.games:NaN
      const rest=restBetween(s,m,previous)
      previous=m
      return {m,rival,home,rest,offset:fixtureDay(s,m)-start,overall:rate(rival.all),
        strength:rate(split.games?split:rival.all)}
    })
    const inWindow=(days:number)=>fixtures.filter(f=>f.offset>=0 && f.offset<days)
    const games=windowDays?inWindow(windowDays):fixtures
    const rests=games.flatMap(f=>f.rest===null?[]:[f.rest])
    let road=0,streak=0
    for(const f of games) {
      road=f.home?0:road+1
      streak=Math.max(streak,road)
    }
    const home=games.filter(f=>f.home).length
    const top=games.filter(f=>scheduleBand(f.rival)==='elite').length
    const middle=games.filter(f=>scheduleBand(f.rival)==='middle').length
    const outside=games.filter(f=>scheduleBand(f.rival)==='outside').length
    return {team,games,home,away:games.length-home,top,middle,outside,streak,
      days:[7,14,30].map(n=>inWindow(n).length),rest:mean(rests),short:rests.filter(d=>d<=1).length,
      overall:mean(games.map(f=>f.overall).filter(Number.isFinite)),
      difficulty:mean(games.map(f=>f.strength).filter(Number.isFinite))}
  }).sort((a,b)=>Number(Number.isFinite(b.difficulty))-Number(Number.isFinite(a.difficulty))||
    b.difficulty-a.difficulty || b.games.length-a.games.length || a.team.all.rank-b.team.all.rank)
}
type ScheduleRow=ReturnType<typeof remainingSchedule>[number]

function schedulePage(root:HTMLElement,code:string,params='') {
  const teams=season.teams
  const teamByCode=(id:string)=>teams.find(t=>t.code===id)
  const [period,otherCode]=params.split('-')
  const windows=[0,7,14,30]
  let days=windows.includes(+period)?+period:0
  let selected=teamByCode(code)??teams.find(t=>t.name==='Югра')??teams[0]
  const links=leagueSwitch('schedule',selected)
  if(!season.upcoming.length) {
    root.innerHTML=`<article class="panel box">${links}<div class="box-title"><h2>В календаре нет предстоящих игр</h2></div></article>`
    return
  }
  const neighbor=()=>teams.find(t=>t.all.rank===selected.all.rank+1)??teams.find(t=>t.all.rank===selected.all.rank-1)??teams.find(t=>t!==selected)!
  let other=teamByCode(otherCode)??neighbor()
  if(other===selected) other=neighbor()
  root.innerHTML=`<article class="panel box schedule-panel">
    ${links}
    <div class="box-title">
      <div class="trend-options" role="group" aria-label="Период календаря">
        ${windows.map(n=>`<button data-period="${n}">${n?n+' дней':'До конца сезона'}</button>`).join('')}
      </div></div>
    <div class="schedule-select club-controls">
      <label>Клуб<select id="schedule-team"></select></label>
      <label>Сравнить с<select id="schedule-other"></select></label>
    </div>
    <div id="schedule-comparison"></div>
    <details><summary>Как считаем сложность и отдых</summary>
      Для каждой игры берём долю очков соперника на соответствующей площадке. Если ваш клуб играет дома, используем выездные результаты соперника, и наоборот.
      Если таких игр ещё нет, берём все его матчи. Соперников без результатов пропускаем. У каждой встречи одинаковый вес.
      Отдых — полные дни с предыдущей игры по календарю, включая матчи до начала периода. Выездная серия — максимум выездов подряд в выбранном отрезке.
      Окна на 7, 14 и 30 дней начинаются в дату обновления по Москве включительно.
    </details>
  </article>
  <article class="panel box schedule-panel">
    <div class="box-title"><h2>Рейтинг сложности</h2><small>Сначала самые сложные календари</small></div>
    <p class="analysis-note">Сложность учитывает площадку. «За сезон» — средняя доля очков тех же соперников по всем их играм. Выберите строку клуба для сравнения.</p>
    <div class="scroll"><table class="analysis-table" aria-label="Сложность оставшегося календаря">
      <thead><tr><th>Клуб</th><th>Сложность</th><th>За сезон</th><th>Игры</th><th>Дома</th><th>Выезд</th><th>Топ-8</th>
        <th>Отдых, дни</th><th>Серия выездов</th><th>За 7 дн.</th><th>За 14 дн.</th><th>За 30 дн.</th></tr></thead>
      <tbody id="schedule-ranking"></tbody></table></div>
  </article>`
  const first=el<HTMLSelectElement>('#schedule-team'),second=el<HTMLSelectElement>('#schedule-other')
  for(const picker of [first,second]) {
    picker.innerHTML=teams.map(t=>`<option value="${t.code}">${h(t.name)}</option>`).join('')
  }
  function show(save=true) {
    updateLeagueLinks(selected)
    if(save) history.replaceState(null,'',scheduleHref(selected)+'/'+days+'-'+other.code)
    first.value=selected.code
    second.value=other.code
    for(const opt of second.options) opt.disabled=opt.value===selected.code
    each('[data-period]',b=>b.setAttribute('aria-pressed',String(Number(b.dataset.period)===days)))
    const rows=remainingSchedule(season,data.updated,days)
    const rank=(r:ScheduleRow)=>Number.isFinite(r.difficulty)?rows.indexOf(r)+1:'—'
    const rest=(n:number)=>Number.isFinite(n)?decimal(n):'—'
    const [a,b]=[selected,other].map(t=>rows.find(r=>r.team===t)!)
    function card(row:ScheduleRow) {
      const {team:t,games,top,middle,outside,days:counts}=row
      return `<section class="schedule-card">
        <div class="schedule-id">${logo(t)}<div><h2>${h(t.name)}</h2><small>${t.all.rank}-е место в ВХЛ</small></div>
          <div class="schedule-score"><b>${format('efficiency',row.difficulty)}</b><small>Сложность · № ${rank(row)}</small></div>
        </div>
        <div class="schedule-load">${[7,14,30].map((n,i)=>`<span>${n} дней · <b>${gameCount(counts[i])}</b></span>`).join('')}</div>
        ${games.length?`<div class="schedule-strip" aria-label="Распределение игр по силе соперника">${[top,middle,outside,games.length-top-middle-outside].map((n,i)=>n?`<span class="${['elite','middle','outside','unrated'][i]}" style="flex:${n}">${n}</span>`:'').join('')}</div>
        <small>Топ-8 · ${top} &nbsp; 9–16 · ${middle} &nbsp; Вне топ-16 · ${outside}</small>
        <div class="fixture-nav"><span>Отдых 0–1 день · <b>${gameCount(row.short)}</b></span>
          <div><button aria-label="Назад по календарю клуба ${h(t.name)}">←</button><button aria-label="Вперёд по календарю клуба ${h(t.name)}">→</button></div></div>
        <div class="fixture-list">${games.map(f=>`<a class="fixture-chip ${scheduleBand(f.rival)}" href="${clubHref(t,'games')}/${fixtureKey(t,f.m)}"
          aria-label="${h(f.m.day)}, ${h(f.rival.name)}, ${f.home?'дома':'на выезде'}, отдых в днях ${f.rest??'неизвестен'}. Превью">
          <small>${h(shortDay(f.m.day))}</small>${logo(f.rival)}<b>${h(f.rival.name)}</b>
          <span>${f.home?'Дома':'Выезд'} · № ${f.rival.all.rank}</span><small>Отдых · ${f.rest??'—'} дн.</small></a>`).join('')}</div>`:
          '<p>На этом отрезке игр нет.</p>'}
        <a class="map-jump" href="${clubHref(t,'games')}">Все матчи клуба →</a>
      </section>`
    }
    el('#schedule-comparison').innerHTML=`<div class="trip-stats">
      <div class="split-head"><b>${h(selected.name)}</b><b>${h(other.name)}</b></div>
      ${splitStat('Сложность',a.difficulty,b.difficulty,{format:n=>format('efficiency',n)})}
      ${splitStat('Всего игр',a.games.length,b.games.length)}
      ${splitStat('Дома',a.home,b.home)}
      ${splitStat('На выезде',a.away,b.away)}
      ${splitStat('Отдых, дни',a.rest,b.rest,{format:rest})}
      ${splitStat('Выездов подряд',a.streak,b.streak)}
    </div>${scheduleLegend()}<div class="schedule-pair">${card(a)}${card(b)}</div>
      <small>Выберите матч для превью. Номер у соперника — его текущее место в таблице ВХЛ.</small>`
    disconnectLeagueObserver()
    const listeners:(()=>void)[]=[]
    leagueObserver=new ResizeObserver(()=>listeners.forEach(sync=>sync()))
    each('.fixture-list',list=>{
      const nav=list.previousElementSibling!
      const [prev,next]=nav.querySelectorAll('button')
      const sync=()=>{
        prev.disabled=list.scrollLeft<1
        next.disabled=list.scrollLeft+list.clientWidth>=list.scrollWidth-1
      }
      const step=()=>Math.max(1,list.clientWidth-list.firstElementChild!.clientWidth/2)
      prev.onclick=()=>list.scrollBy(-step(),0)
      next.onclick=()=>list.scrollBy(step(),0)
      list.onscroll=sync
      listeners.push(sync)
      leagueObserver!.observe(list)
      sync()
    })
    el('#schedule-ranking').innerHTML=rows.map(r=>`<tr data-schedule="${r.team.code}" class="${r.team===selected?'chosen':r.team===other?'second-club':''}">
      <td><button aria-pressed="${r.team===selected}">${rank(r)} · ${logo(r.team)}${h(r.team.name)}</button></td>
      <td>${percentBar(r.difficulty)}</td><td>${format('efficiency',r.overall)}</td>
      <td>${r.games.length}</td><td>${r.home}</td><td>${r.away}</td><td>${r.top}</td><td>${rest(r.rest)}</td><td>${r.streak}</td>
      ${r.days.map(n=>`<td>${n}</td>`).join('')}</tr>`).join('')
    each('[data-schedule]',tr=>tr.onclick=()=>{
      choose(teamByCode(tr.dataset.schedule!)!)
      el('.schedule-panel').scrollIntoView()
    })
  }
  function choose(team:Team) {
    if(team===other) other=selected
    selected=team
    show()
  }
  first.onchange=()=>choose(teamByCode(first.value)!)
  second.onchange=()=>{other=teamByCode(second.value)!;show()}
  each('[data-period]',b=>b.onclick=()=>{days=+b.dataset.period!;show()})
  show(false)
}
