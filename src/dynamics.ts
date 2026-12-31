// Match numbers align seasons. League gaps instead follow the calendar of all teams.
function clubProgress(s:Season, name:string) {
  let points=0, gf=0, ga=0
  const games=s.matches.filter(m=>m.home===name || m.away===name).reverse()
  return games.map((game,i)=>{
    const home=game.home===name
    const scored=home?game.a:game.b, conceded=home?game.b:game.a
    points+=earned(s,name,game)
    gf+=scored
    ga+=conceded
    const n=i+1
    return {game,n,points,lostPoints:maximum(s)*n-points,gf,ga,diff:gf-ga,efficiency:100*points/(maximum(s)*n)}
  })
}
type Progress = ReturnType<typeof clubProgress>[number]

function leagueMargins(s:Season,name:string) {
  const totals=new Map<string,number>(s.teams.map(t=>[t.name,0]))
  const games=[...s.matches].reverse()
  let cursor=0, played=0
  return s.days.map(day=>{
    while(cursor<games.length && games[cursor].day===day) {
      const m=games[cursor++]
      if(m.home===name || m.away===name) played++
      const victor=winner(m), loser=victor===m.home?m.away:m.home
      totals.set(victor,totals.get(victor)!+earned(s,victor,m))
      if(m.extra) totals.set(loser,totals.get(loser)!+1)
    }
    const sorted=[...totals.values()].sort((a,b)=>b-a)
    const points=totals.get(name)!
    return {day,played,leader:points-sorted[0],cutoff:sorted.length>=16?points-sorted[15]:null}
  }).filter(row=>row.played)
}

type Curve = {label:string,values:number[],color:string}
const trendGreen='var(--green)', trendBlue='var(--blue)', trendRed='var(--negative)'
const decimal=(v:number,places=1)=>v.toFixed(places).replace('.',',')
const signed=(v:number)=>v>0?'+'+v:String(v)
const gameCount=(n:number)=>n+' '+plural(n,'игра','игры','игр')
const shortDay=(day:string)=>day.split(' ').map((word,i)=>i?word.slice(0,3):word).join(' ')

// The invisible range control makes the same readout available by touch and keyboard.
function drawTrend(root:HTMLElement,options:{
  label:string, lines:Curve[], ticks:(i:number)=>string, caption:(i:number)=>string,
  format?:(value:number)=>string, percent?:boolean, rank?:boolean, initial?:number, selected?:(i:number)=>void
}) {
  const {lines,ticks,caption,selected}=options
  const last=lines[0].values.length-1
  const values=lines.flatMap(line=>line.values)
  const min=Math.min(...values,0), max=Math.max(...values,0)
  const rough=(max-min || 1)/4
  const scale=10**Math.floor(Math.log10(rough))
  const step=options.percent?25:Math.max(values.every(Number.isInteger)?1:0,scale*([1,2,2.5,5,10].find(v=>v*scale>=rough)??10))
  const low=options.rank?1:options.percent?0:Math.floor(min/step)*step
  const high=options.percent?100:low+Math.max(1,Math.ceil((max-low)/step))*step
  const x=(i:number)=>last?100*i/last:50
  const y=(value:number)=>100*(options.rank?value-low:high-value)/(high-low)
  const grid=Array.from({length:Math.round((high-low)/step)+1},(_,i)=>low+i*step)
  const tickCount=Math.min(last+1,5)
  const gradient='fill-'+root.id
  root.innerHTML=`<div class="trend-values">${lines.map(l=>`<span style="--ink-line:${l.color}"><i></i>${h(l.label)} <b></b></span>`).join('')}</div>
    <div class="trend-graph">
      ${grid.map(v=>`<span class="gridline ${v===0?'baseline':''}" style="top:${y(v)}%"><i>${String(+v.toFixed(2)).replace('.',',')}${options.percent?'%':''}</i></span>`).join('')}
      <svg viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="${gradient}" x1="0" x2="0" y1="0" y2="1">
          <stop stop-color="${lines[0].color}" stop-opacity=".18"/><stop offset="1" stop-color="${lines[0].color}" stop-opacity=".01"/>
        </linearGradient></defs>
        ${lines.map(({values,color},j)=>{
          const coords=values.map((v,i)=>`${(x(i)*10).toFixed(2)},${(y(v)*2.4).toFixed(2)}`).join(' ')
        return `${!j&&min>=0&&last>0?`<polygon stroke="none" fill="url(#${gradient})" points="0,240 ${coords} 1000,240"/>`:''}
          <polyline stroke="${color}" points="${coords}" stroke-width="2.7" ${j?'stroke-dasharray="6 5"':''} vector-effect="non-scaling-stroke"/>`
        }).join('')}
      </svg>
      <div class="cursor-line">${lines.map(l=>`<i style="background:${l.color}"></i>`).join('')}</div>
      <input type="range" min="0" max="${last}" step="1" value="${last}" aria-label="${h(options.label)}">
    </div>
    <div class="trend-axis">${Array.from({length:tickCount},(_,i)=>{
      const index=Math.round(i*last/Math.max(1,tickCount-1))
      return `<span style="left:${x(index)}%">${h(ticks(index))}</span>`
    }).join('')}</div>
    <div class="trend-foot"><span></span><button type="button" aria-label="Последняя точка графика">К концу →</button></div>`
  const control=root.querySelector('input')!
  const marker=root.querySelector<HTMLElement>('.cursor-line')!
  const dots=marker.querySelectorAll('i')
  const labels=root.querySelectorAll('.trend-values b')
  const info=root.querySelector('.trend-foot span')!
  const reset=root.querySelector('button')!
  const move=(i:number)=>{
    control.value=String(i)
    marker.style.left=x(i)+'%'
    info.textContent=displayText(caption(i))
    reset.disabled=i===last
    const text=lines.map((l,j)=>{
      const v=l.values[i]
      dots[j].hidden=v===undefined
      if(v!==undefined) dots[j].style.top=y(v)+'%'
      labels[j].textContent=v===undefined?'—':options.format?.(v)??String(v)
      return l.label+' '+labels[j].textContent
    })
    control.setAttribute('aria-valuetext',displayText([caption(i),...text].join(', ')))
    selected?.(i)
  }
  control.oninput=()=>move(+control.value)
  control.onpointermove=e=>{
    if(e.pointerType==='mouse') move(Math.max(0,Math.min(last,Math.round(last*e.offsetX/control.clientWidth))))
  }
  reset.onclick=()=>move(last)
  move(options.initial??last)
}

function dynamicsPage(team:Team,root:HTMLElement) {
  const games=clubProgress(season,team.name)
  if(!games.length) {
    root.innerHTML=`<article class="panel box">${analysisNav(team,'trend')}Графики появятся после первой игры клуба.</article>`
    return
  }
  const other=comparisonSeason(team)
  const past=other?clubProgress(other,relativeClub(other,team.name)!.name).slice(0,games.length):[]
  const history=leagueMargins(season,team.name)
  const choices={points:'Очки',lostPoints:'Потерянные очки',diff:'Разница шайб',efficiency:'% очков'}
  type Metric=keyof typeof choices
  const windows=[5,10,15]
  const matchText=(g:Progress)=>`№ ${g.n} · ${result(g.game).trim()}`
  const numberTick=(i:number)=>String(i+1)
  root.innerHTML=`<div class="dynamics">
    <article class="panel box trend-main">
      ${analysisNav(team,'trend')}
      <div class="box-title"><h2>Динамика клуба</h2>
        <div class="trend-options" role="group" aria-label="Показатель динамики">
          ${Object.entries(choices).map(([k,title])=>`<button data-trend="${k}">${title}</button>`).join('')}
        </div>
      </div>
      <div class="trend-summary"><div id="season-trend"></div>
        <div class="season-comparison"></div>
      </div>
      <small>По горизонтали — номер матча. Наведите курсор или коснитесь графика, чтобы выбрать игру.</small>
    </article>
    <article class="panel box">
      <div class="box-title"><h2>Форма команды</h2><div class="trend-options" role="group" aria-label="Матчей для расчёта формы">
        ${windows.map(n=>`<button data-window="${n}" ${games.length<n?'disabled':''}>${n} игр</button>`).join('')}
      </div></div>
      <div id="form-trend"></div>
      <small>Доля набранных очков за выбранное число последних игр. Первая точка — после полного отрезка.</small>
    </article>
    <article class="panel box">
      <div class="box-title"><h2>Шайбы за матч</h2></div>
      <div id="goals-trend"></div>
      <small>Среднее с начала сезона до выбранного матча включительно.</small>
    </article>
    <article class="panel box">
      <div class="box-title"><h2>Лидер и граница плей-офф</h2><small>Разница в очках</small></div>
      <div id="race-trend"></div>
      <small>Очки клуба минус очки соперника на указанном месте к концу игрового дня. При равенстве очков место решают дополнительные показатели.</small>
    </article>
    <article class="panel box venue-analysis">
      <div class="box-title"><h2>Дома и на выезде</h2></div>
      ${venueBreakdown(team)}
    </article>
  </div>`

  let selectedGame=games.length-1
  function compare(i:number) {
    selectedGame=i
    const current=games[i], previous=past[i]
    const rows=['points','lostPoints','gf','ga','diff','efficiency'] as const
    const formatCell=(k:typeof rows[number],p:Progress)=>k==='efficiency'?decimal(p[k])+'%':format(k,p[k])
    const panel=el('.season-comparison')
    panel.innerHTML=`<strong>${previous?'Сравнение сезонов':'Итоги'} · ${current.n} ${plural(current.n,'матч','матча','матчей')}</strong>
      <div class="trend-row"><span>Показатель</span><span>${season.label}</span>${previous?`<span>${other!.label}</span><span>Δ</span>`:''}</div>
      ${rows.map((k,j)=>{
        const delta=previous?current[k]-previous[k]:0
        const quality=['ga','lostPoints'].includes(k)?-delta:delta
        const diff=k==='efficiency'?((delta>0?'+':'')+decimal(delta)+' п. п.'):signed(delta)
        return `<div class="trend-row"><span>${['Очки','Потеряно','Заброшено','Пропущено','Разница','% очков'][j]}</span><b>${formatCell(k,current)}</b>
          ${previous?`<span>${formatCell(k,previous)}</span><b class="${quality>0?'positive':quality<0?'negative':''}">${diff}</b>`:''}</div>`
      }).join('')}
      ${!previous?`<small>${past.length?'Для сравнения выберите матч до № '+past.length+' включительно.':'Нет данных клуба за другой сезон.'}</small>`:
        `<a class="map-jump" href="${clubHref(team,'seasons')}/all-${current.n}">Подробное сравнение →</a>`}`
  }
  function showMetric(metric:Metric) {
    each('[data-trend]',b=>b.setAttribute('aria-pressed',String(b.dataset.trend===metric)))
    const lines:Curve[]=[{label:season.label,color:trendGreen,values:games.map(g=>g[metric])}]
    if(other && past.length) lines.push({label:other.label,color:trendBlue,values:past.map(g=>g[metric])})
    drawTrend(el('#season-trend'),{
      label:choices[metric]+' по матчам',lines,ticks:numberTick,caption:i=>matchText(games[i]),selected:compare,initial:selectedGame,
      percent:metric==='efficiency',format:v=>format(metric,v)
    })
  }
  each('[data-trend]',b=>b.onclick=()=>showMetric(b.dataset.trend as Metric))
  showMetric('points')
  function showForm(n:number) {
    each('[data-window]',b=>b.setAttribute('aria-pressed',String(Number(b.dataset.window)===n)))
    if(games.length<n) {
      el('#form-trend').innerHTML='<p>График появится после пятого матча.</p>'
      return
    }
    const recent=games.slice(n-1)
    const points=(i:number)=>recent[i].points-(games[i-1]?.points??0)
    drawTrend(el('#form-trend'),{
      label:'Форма за '+gameCount(n),ticks:i=>String(i+n),
      lines:[{label:'За '+gameCount(n),values:recent.map((_,i)=>100*points(i)/(maximum(team)*n)),color:trendGreen}],
      caption:i=>`Матчи ${i+1}–${i+n} · ${points(i)} из ${maximum(team)*n} очков · ${recent[i].game.day}`,
      percent:true,format:v=>decimal(v)+'%'
    })
  }
  each('[data-window]',b=>b.onclick=()=>showForm(+b.dataset.window!))
  showForm(games.length>=10?10:5)
  drawTrend(el('#goals-trend'),{
    label:'Средние шайбы за матч',ticks:numberTick,caption:i=>matchText(games[i]),format:v=>decimal(v,2),
    lines:[{label:'Заброшено',color:trendGreen,values:games.map(g=>g.gf/g.n)},
           {label:'Пропущено',color:trendRed,values:games.map(g=>g.ga/g.n)}]
  })
  const race:Curve[]=[{label:'К лидеру',color:trendBlue,values:history.map(d=>d.leader)}]
  if(season.teams.length>=16) race.push({label:'К 16-му месту',color:trendGreen,values:history.map(d=>d.cutoff!)})
  drawTrend(el('#race-trend'),{
    label:'Разница в очках по игровым дням',lines:race,ticks:i=>shortDay(history[i].day),
    caption:i=>history[i].day+' · '+gameCount(history[i].played),format:signed
  })
}

function venueBreakdown(team:Team) {
  const venues=[metrics(team,'home'),metrics(team,'away')]
  const labels=['Дома','На выезде']
  const keys=['efficiency','winRate','gfAvg','gaAvg'] as const
  const goalsMax=Math.max(1,...venues.flatMap(v=>v.games?[v.gfAvg,v.gaAvg]:[]))
  return `<div class="trend-values">${venues.map((v,i)=>`<span style="--ink-line:${i?trendBlue:trendGreen}"><i></i>${labels[i]} · ${gameCount(v.games)}</span>`).join('')}</div>
    ${keys.map((key,j)=>{
      const max=j<2?100:goalsMax
      return `<div class="venue-stat"><span>${['% очков','% побед','Заброшено за матч','Пропущено за матч'][j]}</span>
        ${venues.map((v,i)=>`<div aria-label="${labels[i]}"><div><i style="width:${v.games?100*v[key]/max:0}%"></i></div><b>${format(key,v[key])}</b></div>`).join('')}</div>`
    }).join('')}`
}
