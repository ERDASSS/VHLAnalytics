function seasonTotals(t:Team,games:Game[]) {
  let gf=0,ga=0,clean=0,blank=0,w=0,otw=0,sw=0,l=0,otl=0,sl=0
  for(const g of games) {
    const home=g.home===t.name
    const a=home?g.a:g.b,b=home?g.b:g.a
    gf+=a
    ga+=b
    if(!b) clean++
    if(!a) blank++
    if(g.extra==='Б') a>b?sw++:sl++
    else if(g.extra) a>b?otw++:otl++
    else a>b?w++:l++
  }
  const n=games.length,wins=w+otw+sw,points=2*wins+otl+sl
  return {points,efficiency:50*points/n,lostPoints:n*2-points,gf,ga,diff:gf-ga,gfAvg:gf/n,gaAvg:ga/n,clean,blank,
    wins,winRate:100*wins/n,w,otw,sw,l,otl,sl}
}
type SeasonTotals=ReturnType<typeof seasonTotals>

function seasonInsights(a:SeasonTotals,b:SeasonTotals) {
  const wins=2*(a.wins-b.wins),extra=a.otl+a.sl-b.otl-b.sl
  const attack=a.gf-b.gf,defense=b.ga-a.ga
  const value=(n:number)=>`<b class="${n>0?'positive':n<0?'negative':''}">${signed(n)}</b>`
  const more=(n:number)=>n>0?'больше':'меньше'
  const result=wins+extra
  const goalChange=attack+defense
  const driver=Math.abs(attack)>Math.abs(defense)?'заброшенных': 'пропущенных'
  return `<h2>Что изменилось</h2>
    <div class="season-impact">Очки ${value(result)}</div>
    <p>${wins?`Побед на ${Math.abs(wins)/2} ${more(wins)}. За них команда получила на ${Math.abs(wins)} ${plural(Math.abs(wins),'очко','очка','очков')} ${more(wins)}.`:'Число побед не изменилось.'}
      ${extra?`После поражений в овертайме и по буллитам команда набрала на ${Math.abs(extra)} ${plural(Math.abs(extra),'очко','очка','очков')} ${more(extra)}.`:
      'Поражения в ОТ и по буллитам принесли столько же очков.'}</p>
    <div class="season-impact">Разница шайб ${value(goalChange)}</div>
    <p>${goalChange===0?'Разница шайб осталась прежней.':Math.abs(attack)===Math.abs(defense)?'Атака и оборона внесли равный вклад.':
        `На разницу шайб сильнее повлияло изменение числа ${driver} шайб.`}
      ${attack?`Забросили на ${Math.abs(attack)} ${more(attack)}.`:'Забросили столько же.'}
      ${defense?`Пропустили на ${Math.abs(defense)} ${more(-defense)}.`:'Пропустили столько же.'}</p>`
}

function compareSeasons(t:Team,root:HTMLElement,params='') {
  const other=seasons.find(s=>s!==season&&s.teams.some(team=>team.name===t.name))
  if(!other) {
    root.innerHTML=`<article class="panel box"><div class="box-title"><h2>Сравнение сезонов</h2>
      <a href="${clubHref(t,'analytics')}">Динамика клуба →</a></div>Нет данных клуба за другой сезон.</article>`
    return
  }
  const filter=params.match(/^(all|home|away)-(\d+)$/)
  const seasonsPair=[season,other]
  root.innerHTML=`<article class="panel box season-box">
    <div class="box-title"><h2>Сравнение сезонов</h2>
      <div class="club-controls">
        <select id="season-venue" aria-label="Площадка для сравнения"><option value="all">Все площадки</option>
          <option value="home">Дома</option><option value="away">На выезде</option></select>
        <a href="${clubHref(t,'analytics')}">Динамика клуба →</a>
      </div>
    </div>
    <div class="season-range">
      <label for="season-distance">Игр со старта · <b id="season-count"></b></label>
      <input id="season-distance" type="range" min="1">
      <button id="season-max" class="map-jump">Весь отрезок</button>
    </div>
    <div id="season-results"></div>
  </article>`
  const picker=el<HTMLSelectElement>('#season-venue'),range=el<HTMLInputElement>('#season-distance')
  const max=el<HTMLButtonElement>('#season-max')
  const content=el('#season-results')
  picker.value=filter?.[1]??'all'
  function loadVenue(initial?:number) {
    const pair=seasonsPair.map(s=>s.matches.filter(g=>
      (picker.value!=='away'&&g.home===t.name)||(picker.value!=='home'&&g.away===t.name)).reverse())
    const limit=Math.min(pair[0].length,pair[1].length)
    range.disabled=max.disabled=!limit
    range.max=String(Math.max(limit,1))
    range.value=String(initial??limit)
    function show(){
      const n=limit?+range.value:0
      el('#season-count').textContent=n+' из '+limit
      max.disabled=n===limit
      const href=clubHref(t,'seasons')+(picker.value==='all'&&n===limit?'':'/'+picker.value+'-'+n)
      if(location.hash!==href) history.replaceState(null,'',href)
      if(!limit) {
        content.innerHTML='<p>На этой площадке пока нет игр для сравнения двух сезонов.</p>'
        return
      }
      const [a,b]=pair.map(games=>seasonTotals(t,games.slice(0,n)))
      const row=(k:keyof SeasonTotals)=>{
        const delta=a[k]-b[k],better=lower.includes(k)?-delta:delta
        const amount=k==='efficiency'||k==='winRate'?decimal(delta)+' п. п.':
          k==='gfAvg'||k==='gaAvg'?decimal(delta,2):String(delta)
        return `<tr data-total="${k}"><td>${columns[k][1]}</td><td>${format(k,a[k])}</td><td>${format(k,b[k])}</td>
          <td class="${better>0?'positive':better<0?'negative':''}">${delta>0?'+':''}${amount}</td></tr>`
      }
      const bars=(v:SeasonTotals,s:Season)=>`<div class="outcome-bar"><b>${s.label}</b><div>
        ${[v.wins,v.otl+v.sl,v.l].map((x,i)=>x?`<span class="outcome-${i}" style="flex:${x}">${x}</span>`:'').join('')}
      </div></div>`
      content.innerHTML=`<p class="analysis-note">Сравниваем с начала каждого сезона по ${h(pair[0][n-1].day)} (${season.label}) и ${h(pair[1][n-1].day)} (${other!.label}) включительно. Изменение — ${season.label} минус ${other!.label}.</p>
        <div class="season-layout">
          <table class="season-table" aria-label="Показатели двух сезонов"><thead><tr>
            <th>Показатель</th><th>${season.label}</th><th>${other!.label}</th><th>Δ</th></tr></thead>
          <tbody>${(Object.keys(a) as (keyof SeasonTotals)[]).map(row).join('')}</tbody></table>
          <aside><div class="season-insights">${seasonInsights(a,b)}</div>
            <h3>Результаты матчей</h3>${bars(a,season)}${bars(b,other!)}
            <div class="outcome-key">${['Победы','Поражения в ОТ и по буллитам','Поражения в основное время'].map((title,i)=>`<small><i class="outcome-${i}"></i>${title}</small>`).join('')}</div>
            <small>Цифры на полосах — количество матчей. В таблице учтён итоговый счёт ВХЛ, включая решающий буллит.</small>
          </aside>
        </div>`
    }
    range.oninput=show
    max.onclick=()=>{range.value=range.max;show()}
    show()
  }
  picker.onchange=()=>loadVenue()
  loadVenue(filter?+filter[2]:undefined)
}
