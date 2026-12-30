const forecastHref=(t?:Team,s=season)=>`#forecast/${s.id}${t?'/'+t.code:''}`
const simulations=10000

// Each draw is a complete calendar. Both sides of a game share one score.
function simulateSeason(s:Season) {
  const size=s.teams.length
  const index=new Map(s.teams.map((t,i)=>[t.name,i]))
  const elo=seasonElo(s)
  const calendar=s.upcoming.map(m=>({home:index.get(m.home)!,away:index.get(m.away)!,chance:elo.probability(m)}))
  const scores=s.matches.map(g=>({high:Math.max(g.a,g.b),low:Math.min(g.a,g.b),extra:g.extra}))
  const points=new Int32Array(size), goals=new Int32Array(size), diff=new Int32Array(size)
  const wins=new Int32Array(size), ot=new Int32Array(size), so=new Int32Array(size)
  const pairPoints=new Int32Array(size*size), pairGoals=new Int32Array(size*size)
  function record(w:number,l:number,high:number,low:number,extra:string) {
    points[w]+=2
    pairPoints[w*size+l]+=2
    if(extra) {
      points[l]++
      pairPoints[l*size+w]++
    }
    const kind=extra==='Б'?so:extra==='ОТ'?ot:wins
    kind[w]++
    goals[w]+=high
    goals[l]+=low
    diff[w]+=high-low
    diff[l]-=high-low
    pairGoals[w*size+l]+=high
    pairGoals[l*size+w]+=low
  }
  for(const g of s.matches) {
    const a=index.get(g.home)!, b=index.get(g.away)!
    if(g.a>g.b) record(a,b,g.a,g.b,g.extra)
    else record(b,a,g.b,g.a,g.extra)
  }
  const state=[points,goals,diff,wins,ot,so,pairPoints,pairGoals]
  const initial=state.map(arr=>arr.slice())
  const rows=s.teams.map(team=>({team,total:0,rankSum:0,places:new Int32Array(size),remaining:0}))
  for(const {home,away} of calendar) { rows[home].remaining++; rows[away].remaining++ }
  // Fixed seed keeps the probabilities stable when switching clubs or reopening a link.
  let seed=12731
  function random() { seed=seed*16807%2147483647; return seed/2147483647 }
  const order=s.teams.map((_,i)=>i)
  const direct=new Int32Array(size), directDiff=new Int32Array(size), directGoals=new Int32Array(size)
  const draw=new Float64Array(size)
  const cutoff:number[]=[]
  for(let n=0;n<simulations;n++) {
    state.forEach((v,i)=>v.set(initial[i]))
    for(const {home,away,chance} of calendar) {
      const homeWin=random()<chance
      const {high,low,extra}=scores[Math.floor(random()*scores.length)]
      record(homeWin?home:away,homeWin?away:home,high,low,extra)
    }
    // Same tied-group criteria as scripts/positions.mjs, with a draw only for exact ties.
    for(let i=0;i<size;i++) {
      direct[i]=directDiff[i]=directGoals[i]=0
      draw[i]=random()
      for(let j=0;j<size;j++) {
        if(i===j || points[i]!==points[j]) continue
        direct[i]+=pairPoints[i*size+j]
        directGoals[i]+=pairGoals[i*size+j]
        directDiff[i]+=pairGoals[i*size+j]-pairGoals[j*size+i]
      }
    }
    order.sort((a,b)=>points[b]-points[a] || direct[b]-direct[a] || directDiff[b]-directDiff[a] ||
      directGoals[b]-directGoals[a] || wins[b]-wins[a] || ot[b]-ot[a] || so[b]-so[a] ||
      diff[b]-diff[a] || goals[b]-goals[a] || draw[b]-draw[a])
    if(size>=16) cutoff.push(points[order[15]])
    order.forEach((i,j)=>{
      rows[i].total+=points[i]
      rows[i].rankSum+=j+1
      rows[i].places[j]++
    })
  }
  cutoff.sort((a,b)=>a-b)
  return {cutoff:cutoff[Math.floor(cutoff.length/2)],rows:rows.sort((a,b)=>a.rankSum-b.rankSum||b.total-a.total)}
}

type Projection=ReturnType<typeof simulateSeason>
type Prediction=Projection['rows'][number]
const forecastCache=new WeakMap<Season,Projection>()
function rankRange(row:Prediction) {
  function quantile(p:number){
    let total=0
    return row.places.findIndex(n=>(total+=n)>=simulations*p)+1
  }
  const lo=quantile(.1), hi=quantile(.9)
  return lo===hi?String(lo):lo+'–'+hi
}
function chanceText(n:number) {
  if(!n) return '0%'
  if(n===simulations) return '100%'
  if(n*1000<simulations) return '&lt;0,1%'
  if((simulations-n)*1000<simulations) return '&gt;99,9%'
  return decimal(100*n/simulations)+'%'
}
const topChance=(r:Prediction,k:number)=>chanceText(r.places.slice(0,k).reduce((a,b)=>a+b,0))

function forecastPage(root:HTMLElement,code:string) {
  const teams=season.teams
  const link=`<a href="#analytics/${season.id}">← Аналитика лиги</a>`
  if(!season.upcoming.length || !season.matches.length) {
    root.innerHTML=`<article class="panel box"><div class="box-title"><h2>${season.upcoming.length?'Сезон ещё не начался':'Итоговая таблица'}</h2>${link}</div>
      ${season.upcoming.length?'Прогноз появится после первых матчей.':`<p>В календаре нет предстоящих игр. Показаны места и очки по данным ВХЛ.</p>
        <div class="scroll"><table class="analysis-table"><thead><tr><th>Клуб</th><th>Место</th><th>Игры</th><th>Очки</th></tr></thead>
        <tbody>${teams.map(t=>`<tr><td><a href="${clubHref(t)}">${h(t.name)}</a></td><td>${t.all.rank}</td><td>${t.all.games}</td><td>${t.all.points}</td></tr>`).join('')}</tbody></table></div>`}</article>`
    return
  }
  if(!forecastCache.has(season)) forecastCache.set(season,simulateSeason(season))
  const {rows,cutoff}=forecastCache.get(season)!
  const initial=teams.find(t=>t.code===code)??teams.find(t=>t.name==='Югра')??teams[0]
  root.innerHTML=`<article class="panel box forecast-head">
    <div class="box-title">${link}<div class="club-controls">
      <select aria-label="Клуб для прогноза" id="forecast-club">${teams.map(t=>`<option value="${t.code}">${h(t.name)}</option>`).join('')}</select>
    </div></div>
    <div id="forecast-focus"></div>
  </article>
  <article class="panel box forecast-table">
    <div class="box-title"><h2>Ожидаемая таблица</h2><small>Осталось ${season.upcoming.length} ${plural(season.upcoming.length,'матч','матча','матчей')} · 10 000 симуляций</small></div>
    <p class="analysis-note">Клубы упорядочены по среднему месту. Диапазон — от 10-го до 90-го процентиля места. Выберите клуб для расчёта сценария.</p>
    <div class="scroll"><table class="analysis-table" aria-label="Прогноз итоговой таблицы">
      <thead><tr><th>Прогноз · клуб</th><th>Сейчас</th><th>Игр осталось</th><th>Очки сейчас</th><th>Очки на финише</th><th>Места</th>
      <th>Плей-офф</th><th>Топ-8</th><th>Топ-4</th><th>1-е место</th></tr></thead>
      <tbody>${rows.map((r,i)=>`<tr data-forecast="${r.team.code}" class="${i===15?'cutoff-row':''}">
        <td><button>${i+1}. ${logo(r.team)}${h(r.team.name)}</button></td><td>${r.team.all.rank}</td><td>${r.remaining}</td><td>${r.team.all.points}</td>
        <td><b>${decimal(r.total/simulations)}</b></td><td>${rankRange(r)}</td>${[16,8,4,1].map(k=>`<td>${topChance(r,k)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <details><summary>Как устроен прогноз</summary>
      Для каждой оставшейся встречи используем рейтинг Elo из превью на дату обновления, включая поправку +35 хозяевам.
      В каждом сценарии победителя выбираем по этой вероятности. Счёт победителя и проигравшего вместе с типом победы берём из случайного завершённого матча сезона.
      За победу начисляем 2 очка, за поражение в ОТ или по буллитам — 1. При равенстве очков учитываем личные встречи в группе, затем виды побед и шайбы. При полном равенстве используем жребий.
      Шансы — доля сценариев с попаданием в указанную группу. 0% и 100% относятся только к симуляциям. В начале сезона оценка особенно неопределённа.
    </details>
  </article>`
  const picker=el<HTMLSelectElement>('#forecast-club')
  function choose(team:Team) {
    picker.value=team.code
    const row=rows.find(r=>r.team===team)!
    each('[data-forecast]',tr=>{
      const selected=tr.dataset.forecast===team.code
      tr.classList.toggle('chosen',selected)
      tr.querySelector('button')!.setAttribute('aria-pressed',String(selected))
    })
    const peak=Math.max(...row.places)
    const pace=team.all.games?decimal(team.all.points*(team.all.games+row.remaining)/team.all.games):'—'
    el('#forecast-focus').innerHTML=`<div class="forecast-card">
      <div class="forecast-team">${logo(team)}<div><h2>${h(team.name)}</h2>
      <a href="${clubHref(team,'opponents')}">Сила соперников →</a></div></div>
      <div class="forecast-kpi"><div>Место<b>${rows.indexOf(row)+1}</b></div><div>Очки<b>${decimal(row.total/simulations)}</b></div>
        <div>Плей-офф<b>${topChance(row,16)}</b></div><div>Топ-8<b>${topChance(row,8)}</b></div></div>
      <small>Сейчас ${team.all.rank}-е место · Очки при сохранении темпа — ${pace}</small>
      <div class="box-title"><h3>Вероятность по местам</h3><span id="place-readout" aria-live="polite"></span></div>
      <div class="place-chart">${Array.from(row.places,(n,i)=>`<div class="${i<16?'qualify':''}" style="--height:${100*n/peak}%">
        <i></i><small>${[1,8,16,24,teams.length].includes(i+1)?i+1:''}</small></div>`).join('')}
        <input aria-label="Итоговое место" type="range" min="1" max="${teams.length}" value="${row.places.indexOf(peak)+1}"></div>
      <small>Зелёные столбцы — зона плей-офф. Выберите место на графике.</small>
    </div><div id="point-calculator"></div>`
    const range=el<HTMLInputElement>('.place-chart input')
    const highlight=()=>{
      const i=+range.value-1
      each('.place-chart>div',bar=>bar.classList.toggle('highlight',bar===range.parentElement!.children[i]))
      const info=el('#place-readout')
      info.innerHTML=`${i+1}-е место · ${chanceText(row.places[i])}`
      range.setAttribute('aria-valuetext',info.textContent!)
    }
    range.oninput=highlight
    range.onpointermove=e=>{
      if(e.pointerType!=='mouse') return
      range.value=String(1+Math.floor(e.offsetX*teams.length/range.clientWidth))
      highlight()
    }
    highlight()
    pointsCalculator(row,cutoff)
  }
  function change(team:Team) {
    history.replaceState(null,'',forecastHref(team))
    choose(team)
  }
  picker.onchange=()=>change(teams[picker.selectedIndex])
  each('[data-forecast]',tr=>tr.onclick=()=>{
    change(teams.find(t=>t.code===tr.dataset.forecast)!)
    el('.forecast-head').scrollIntoView({block:'start'})
  })
  choose(initial)
}

function pointsCalculator(row:Prediction,cutoff:number|undefined) {
  const root=el('#point-calculator')
  const {remaining:n,team}=row
  const start=team.all.points, max=start+2*n
  const target=Math.max(start,Math.min(max,cutoff??Math.round(row.total/simulations)))
  if(!n) { root.innerHTML='<h2>Все матчи клуба сыграны</h2>'; return }
  const extra=Math.min(n,Math.round(n*(team.all.otl+team.all.sl)/(team.all.games||1)))
  const wins=Math.min(n-extra,Math.max(0,Math.round((row.total/simulations-start-extra)/2)))
  const slider=(id:string,label:string,min:number,max:number,value:number)=>`<label for="${id}">${label}<output id="${id}-value"></output></label>
    <input type="range" min="${min}" max="${max}" value="${value}" id="${id}">`
  root.innerHTML=`<div class="box-title"><h2>Калькулятор очков</h2><button class="map-jump" id="reset-points">Сбросить</button></div>
    <small>Сейчас ${start} · Осталось ${gameCount(n)} · Максимум ${max}</small>
    ${slider('target-points','Цель по очкам',start,max,target)}
    <div id="points-needed"></div>
    ${slider('scenario-wins','Победы',0,n,wins)}
    ${slider('scenario-extra','Поражения в ОТ и по буллитам',0,n-wins,extra)}
    <div class="scenario-total" aria-live="polite"></div>
    <small>${cutoff!==undefined?`Медиана очков на 16-м месте — ${cutoff}. Она не гарантирует выход в плей-офф.`:''} Сценарий не меняет прогноз лиги.</small>`
  const goal=el<HTMLInputElement>('#target-points'), w=el<HTMLInputElement>('#scenario-wins'), ot=el<HTMLInputElement>('#scenario-extra')
  function update() {
    ot.max=String(n-Number(w.value))
    ot.value=String(Math.min(+ot.value,+ot.max))
    for(const input of [w,ot,goal]) el('#'+input.id+'-value').textContent=input.value
    const needed=+goal.value-start
    el('#points-needed').textContent=`Нужно ${needed} из ${2*n} очков · ${decimal(50*needed/n)}%`
    const total=start+2*Number(w.value)+Number(ot.value)
    const delta=total-Number(goal.value)
    el('.scenario-total').innerHTML=`<div>Поражения в основное время · ${n-Number(w.value)-Number(ot.value)}<br>
      <b>Итог · ${total} ${plural(total,'очко','очка','очков')}</b></div><strong class="${delta<0?'negative':'positive'}">${delta?'К цели '+signed(delta):'Цель достигнута'}</strong>`
  }
  goal.oninput=w.oninput=ot.oninput=update
  el('#reset-points').onclick=()=>{
    goal.value=String(target)
    w.value=String(wins)
    ot.max=String(n-wins)
    ot.value=String(extra)
    update()
  }
  update()
}
