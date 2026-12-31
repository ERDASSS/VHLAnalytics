function playerStanding(row:PlayerRow,key:string,players:PlayerRow[],minimum:number) {
  const x=row.values[key]
  const qualifies=(r:PlayerRow)=>!!r.p.role===!!row.p.role && (!minimum||r.values.time>=minimum*60) && Number.isFinite(r.values[key])
  if(!qualifies(row)) return null
  let better=0,count=0,ahead=0,equal=0,peers=0
  for(const candidate of players) {
    if(!qualifies(candidate)) continue
    const diff=(candidate.values[key]-x)*(playerMetrics[key].low?-1:1)
    count++
    if(diff>0) better++
    if(candidate.p.role!==row.p.role) continue
    peers++
    if(diff>0) ahead++
    if(diff===0) equal++
  }
  const percentile=peers<2?null:Math.round(100*(peers-ahead-equal+(equal-1)/2)/(peers-1))
  return {rank:better+1,count,position:ahead+1,peers,percentile}
}
type Standing=ReturnType<typeof playerStanding>

function playerRadar(keys:string[],ranks:Record<string,Standing>[]) {
  const xy=(i:number,r:number)=>{
    const angle=Math.PI*2*i/keys.length
    return [185+Math.sin(angle)*r,148-Math.cos(angle)*r]
  }
  const grid=[.25,.5,.75,1].map(n=>`<polygon points="${keys.map((_,i)=>xy(i,n*105).join(',')).join(' ')}"/>`).join('')
  const spokes=keys.map((k,i)=>{
    const [x,y]=xy(i,105),[tx,ty]=xy(i,137)
    return `<line x1="185" y1="148" x2="${x}" y2="${y}"/><text x="${tx}" y="${ty}">${playerMetrics[k].short}</text>`
  }).join('')
  const shapes=ranks.map((rank,j)=>{
    if(keys.some(k=>rank[k]?.percentile==null)) return ''
    const points=keys.map((k,i)=>xy(i,1.05*rank[k]!.percentile!))
    return `<g class="radar-line series-${j}"><polygon points="${points.map(p=>p.join(',')).join(' ')}"/>
      ${points.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.5"/>`).join('')}</g>`
  }).join('')
  return shapes?`<svg class="player-radar" viewBox="0 0 370 300" role="img" aria-label="Процентили по амплуа. Числа приведены в таблице.">
    ${grid}${spokes}${shapes}</svg>`:'<p>Для диаграммы недостаточно данных. Попробуйте уменьшить порог игрового времени.</p>'
}

function profileHistory(id:string,goalie:boolean,post:boolean) {
  const keys=goalie?['games','time','wins','clean',...advancedKeys(true).filter(k=>!['wins','clean'].includes(k))]:
    ['games','goals','assists','points','time',...advancedKeys(false).filter(k=>!['goals','assists','points'].includes(k))]
  const career=seasons.flatMap(s=>advancedStats(s,post).rows.filter(r=>r.p.id===id&&!!r.p.role!==goalie))
  const totalFor=(key:string)=>career.reduce((sum,r)=>sum+(r.values[key]||0),0)
  const lines=seasons.map(s=>{
    const data=advancedStats(s,post)
    const total=data.rows.find(r=>r.p.id===id)
    if(!total || !!total.p.role===goalie) return ''
    function line(r:PlayerRow,combined=false) {
      const t=r.p.clubs[0]
      return `<tr class="${combined?'chosen':''}"><td>${s.label} · ${combined?'Все клубы':`<a href="${clubPlayersHref(t,post,s)}">${h(t.name)}</a>`}</td>
        ${keys.map(k=>`<td title="${playerMetrics[k].title}">${playerValue(r,k)}</td>`).join('')}</tr>`
    }
    return (total.p.clubs.length>1?line(total,true):'')+total.p.clubs.map(t=>line(data.clubRows.get(t)!.get(id)!)).join('')
  }).join('')
  if(!lines) return ''
  return `<article class="panel box history-players">
    <div class="box-title"><h2>Сезоны и клубы</h2><small>Показатели за каждый клуб · Время в минутах и секундах</small></div>
    <p class="analysis-note">${post?'Плей-офф':'Регулярные чемпионаты'} ВХЛ · Сезонов — ${career.length} · ${gameCount(totalFor('games'))} ·
      ${goalie?`Победы — ${totalFor('wins')} · Сухие матчи — ${totalFor('clean')}`:`Очки — ${totalFor('points')} (${totalFor('goals')} + ${totalFor('assists')})`}</p>
    <div class="scroll"><table class="analysis-table"><thead><tr><th>Сезон · Клуб</th>
      ${keys.map(k=>`<th title="${playerMetrics[k].title}">${playerMetrics[k].short}</th>`).join('')}</tr></thead><tbody>${lines}</tbody></table></div></article>`
}

function playerBio(r:PlayerRow,i:number,post:boolean) {
  const {p}=r
  const bio=[roleLabel[p.role],p.number?'№ '+p.number:'',p.birth,p.country].filter(Boolean).join(' · ')
  const keys=p.role?['games','time','points','points60']:['games','time','save','gsaa']
  return `<div class="bio series-${i}">
    <div class="bio-head">${face(p.clubs[0],p)}<div>
      <h2>${h(p.name)}</h2><small>${h(bio)}</small>
      <div>${p.clubs.map(t=>`<a href="${clubPlayersHref(t,post)}">${h(t.name)}</a>`).join(' · ')}</div>
      ${externalLink(playerLink(p),'Карточка ВХЛ ↗','source-player')}
    </div></div>
    <div class="bio-facts">${keys.map((k,j)=>`<div><small>${j===0?'Игры':j===1?'Мин:сек':k==='points'?'Очки':playerMetrics[k].short}</small>
      <b>${playerValue(r,k)}</b></div>`).join('')}</div>
    ${!(r.values.time>=12000)?'<small>Меньше 200 минут на льду или время не указано. Учитывайте размер выборки.</small>':''}
    ${i?`<a class="source-player" href="${profileHref(p.id,undefined,season,post)}">Открыть профиль →</a>`:''}
  </div>`
}

function profilePage(root:HTMLElement,id:string,second:string|undefined,post:boolean) {
  const data=advancedStats(season,post)
  const main=data.rows.find(r=>r.p.id===id)
  const roster=playerTeams(season,post).flatMap(t=>t.players.filter(p=>p.id===id).map(p=>({p,t})))
  if(!main && !roster.length) {
    root.innerHTML=`<article class="panel box">На этом этапе у игрока нет статистики. <a class="map-jump" href="${leaderHref(season,post)}">Лидеры лиги →</a></article>`
    return
  }
  const p=main?.p??roster[0].p
  const goalie=!p.role
  el<HTMLAnchorElement>('#source').href=playerLink(p)
  for(const opt of select.options) {
    const s=loadedSeason(catalog[+opt.value].id)
    opt.disabled=!s||!playerTeams(s,post).some(t=>t.players.some(x=>x.id===id))
  }
  const back=`<a href="${advancedHref(goalie,null,season,post)}">← ${goalie?'Аналитика вратарей':'Показатели за 60 минут'}</a>`
  if(!main) {
    root.innerHTML=`<article class="panel box"><div class="box-title"><h2>${h(p.name)}</h2>${back}</div>
      <p>${h(roster[0].t.name)} · ${roleLabel[p.role]} · На этом этапе пока нет сыгранных матчей.</p>
      ${externalLink(playerLink(p),'Карточка ВХЛ ↗','map-jump')}</article>${profileHistory(p.id,goalie,post)}`
    return
  }
  const candidates=data.rows.filter(r=>r.p.id!==id&&!!r.p.role===!!p.role)
    .sort((a,b)=>a.p.name.localeCompare(b.p.name,'ru'))
  const rival=candidates.find(r=>r.p.id===second)
  const pair=rival?[main,rival]:[main]
  document.title=pair.map(r=>r.p.name).join(' и ')+' · '+season.label+' | Хоккейная Югра'
  const metrics=[...advancedKeys(goalie),'games','time']
  const axes=goalie?['gsaa','save','gaa','shutouts','load','wins']:['points60','goals60','shots60','hits60','blocks60','assists60']
  const initial=!post&&pair.every(r=>r.values.time>=12000)?200:0
  root.innerHTML=`<article class="panel box profile-box">
    <div class="box-title">${back}
      <a href="${clubPlayersHref(main.p.clubs[0],post)}">Статистика клуба →</a>
    </div>
    <div class="bio-pair">${pair.map((r,i)=>playerBio(r,i,post)).join('')}</div>
    <div class="club-controls compare-players">
      <b>Сравнить с</b>
      <input id="compare-query" type="search" aria-label="Поиск для сравнения" placeholder="Фамилия или клуб">
      <select id="compare-player" aria-label="Второй игрок"></select>
      ${rival?`<a class="map-jump" href="${profileHref(id,undefined,season,post)}">Снять сравнение</a>`:''}
    </div>
  </article>
  <article class="panel box profile-box">
    <div class="box-title"><h2>Место среди игроков ВХЛ</h2><div class="club-controls">
      <select aria-label="Минимум времени для рейтинга" id="profile-min">${minuteOptions(initial)}</select>
    </div></div>
    <div class="profile-layout"><div id="radar"></div><div class="scroll" id="player-comparison"></div></div>
    ${metricGuide(goalie,data.average)}
  </article>
  ${profileHistory(id,goalie,post)}`
  const query=el<HTMLInputElement>('#compare-query')
  const comparison=el<HTMLSelectElement>('#compare-player')
  function suggestions(){
    const q=playerQuery(query.value)
    const found=candidates.filter(r=>playerQuery(playerSearch(r.p)).includes(q))
    comparison.innerHTML=`<option value="">${found.length?'Выберите игрока · '+found.length:'Нет совпадений'}</option>`+
      found.map(({p})=>`<option value="${p.id}" ${!q&&p.id===second?'selected':''}>${h(p.name)} · ${h(playerClubs(p))}</option>`).join('')
    comparison.disabled=!found.length
  }
  query.oninput=suggestions
  comparison.onchange=()=>{location.hash=profileHref(id,comparison.value,season,post)}
  suggestions()
  const minimum=el<HTMLSelectElement>('#profile-min')
  function show() {
    const ranks=pair.map(r=>Object.fromEntries(metrics.map(k=>[k,playerStanding(r,k,data.rows,+minimum.value)])))
    el('#radar').innerHTML=`<div class="player-legend">${pair.map(({p},i)=>`<b class="series-${i}">${h(p.name)}</b>`).join('')}</div>
      ${playerRadar(axes,ranks)}
      <small>Чем дальше от центра, тем выше процентиль среди игроков своего амплуа. Кольца соответствуют 25, 50, 75 и 100.
      ${goalie?'Для КН лучше меньше. БВ/60 показывает нагрузку.':'Для штрафных минут лучше меньше.'}
      При неполных данных или ниже порога линия игрока не строится.</small>`
    el('#player-comparison').innerHTML=`<table class="profile-table"><thead><tr><th>Показатель</th>
      ${pair.map(({p},i)=>`<th class="series-${i}">${h(p.name)}</th>`).join('')}</tr></thead>
      <tbody>${metrics.map(k=>`<tr data-player-metric="${k}"><td><b>${playerMetrics[k].short}</b><small>${playerMetrics[k].title}</small>
        ${rival&&playerMetrics[k].unit!=='signed'&&playerMetrics[k].unit!=='delta'?comparisonBar(pair[0].values[k],rival.values[k]):''}</td>
        ${pair.map((r,j)=>{
          const rank=ranks[j][k]
          return `<td class="series-${j}"><b>${playerValue(r,k)}</b>
          ${rank?`<small>№ ${rank.rank} из ${rank.count} · ${goalie?'вратари':'полевые'}</small>
            ${goalie?'':`<small>№ ${rank.position} из ${rank.peers} · ${roleNames[r.p.role].toLowerCase()}</small>`}
            ${rank.percentile==null?'':`<div class="percentile"><i style="width:${rank.percentile}%"></i><span>${rank.percentile}</span></div>`}`:
          '<small>Без рейтинга</small>'}</td>`
        }).join('')}</tr>`).join('')}</tbody></table>`
  }
  minimum.onchange=show
  show()
}
