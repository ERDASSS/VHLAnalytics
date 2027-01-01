function reviewPlays(m:Game):ScoringPlay[]|undefined {
  const events=m.periods?.scoring
  if(!m.goals)return events
  // Prefer the official protocol for period boundaries. Never attach a name to a different goal.
  return m.goals.map((goal,i)=>{
    const event=events?.[i]
    const same=event&&event.goal[0]*goal[0]>0&&event.goal[1]===goal[1]
    return {goal,players:same?event.players:[]}
  })
}

const reviewPeriods=(m:Game)=>m.extra?['1','2','3','ot']:['1','2','3']
const playPeriod=(side:number)=>Math.abs(side)===4?'ot':String(Math.abs(side))
const goalClock=(seconds:number)=>[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')

function periodFigures(m:Game,key:string,plays?:ScoringPlay[]){
  const rows=m.periods?.rows
  const figures:PeriodRow=[null,...periodMetrics.map((_,i)=>{
    // Playoff overtime may span several periods. The fourth table alone is then incomplete.
    const all=rows?.all?.[i+1]
    if(key==='ot'&&m.round&&all){
      const parts=['1','2','3'].map(k=>rows?.[k]?.[i+1])
      if(parts.every(p=>p!=null)){
        const diff:PeriodPair=[...all]
        for(const p of parts){diff[0]-=p[0];diff[1]-=p[1]}
        return Math.min(...diff)<0?null:diff
      }
    }
    const value=rows?.[key]?.[i+1]
    if(value||key!=='all')return value??null
    const sum:PeriodPair=[0,0]
    for(const period of reviewPeriods(m)){
      const part=rows?.[period]?.[i+1]
      if(!part)return null
      sum[0]+=part[0]
      sum[1]+=part[1]
    }
    return sum
  })]
  if(plays){
    const goals:PeriodPair=[0,0]
    for(const {goal:[side]} of plays)if(key==='all'||playPeriod(side)===key)goals[side>0?0:1]++
    figures[0]=goals
  }else if(key==='all'){
    const tied=Math.min(m.a,m.b)
    figures[0]=m.extra==='Б'?[tied,tied]:[m.a,m.b]
  }else figures[0]=rows?.[key]?.[0]??null
  return figures
}

function reviewStats(m:Game,key:string,plays?:ScoringPlay[]){
  const figures=periodFigures(m,key,plays)
  const goals=figures[0],shots=figures[2],draws=figures[3]
  const line=(label:string,pair:PeriodPair|null,percent=false)=>splitStat(label,pair?.[0]??NaN,pair?.[1]??NaN,
    {className:'match-stat',format:percent?n=>decimal(n,1)+'%':String})
  const rate=(a:number,b:number)=>b?100*a/b:NaN
  const conversion=goals&&shots?line('Реализация бросков',[rate(goals[0],shots[0]),rate(goals[1],shots[1])],true):''
  const faceoffs=draws&&draws[0]+draws[1]?line('Доля вбрасываний',
    [rate(draws[0],draws[0]+draws[1]),rate(draws[1],draws[0]+draws[1])],true):''
  const special=plays?(['pp','sh'] as const).map(kind=>{
    const counts:PeriodPair=[0,0]
    for(const {goal:[side,,type]} of plays){
      if(type===kind&&(key==='all'||playPeriod(side)===key))counts[side>0?0:1]++
    }
    return line(kind==='pp'?'Голы в большинстве':'Голы в меньшинстве',counts)
  }).join(''):''
  return `<div class="box-title"><h2>Статистика</h2><small>${periodNames[key]}</small></div>
    <div class="split-head"><b>${h(m.home)}</b><b>${h(m.away)}</b></div>
    ${line('Голы',goals)}
    ${periodMetrics.map((name,i)=>line(name,figures[i+1])+(i===1?conversion:i===2?faceoffs:'')).join('')}
    ${special}
    ${m.extra==='Б'&&key==='all'?'<p class="analysis-note">Решающий буллит учтён только в итоговом счёте.</p>':''}`
}

function goalTimeline(m:Game,key:string,plays?:ScoringPlay[]){
  let a=0,b=0
  const strength={eq:'В равных составах',pp:'В большинстве',sh:'В меньшинстве',ps:'Штрафной бросок',other:''}
  function event(home:boolean,clock:string,players:string[],kind:string,score:string,replay=''){
    const team=home?m.home:m.away
    const info=[clock,team,players[0]].filter(Boolean).map(h).join(' · ')
    const title=`Смотреть гол ${score} · ${info}`
    return `<li class="goal-event ${home?'home':'away'}">
      <time>${clock}</time><b>${score}</b>
      <div><strong>${h(players[0]||team)}</strong>
        <small>${[players.length?team:'',kind].filter(Boolean).map(s=>h(s)).join(' · ')}</small>
        ${players.length>1?`<small>Пас · ${h(players.slice(1).join(', '))}</small>`:''}</div>
      ${replay?`<a class="goal-replay" href="${replay}" target="_blank" rel="noopener noreferrer"
        aria-haspopup="dialog" aria-label="${title}" title="${title}" data-score="${score}" data-info="${info}">${icon('play')}<span>Видео</span></a>`:''}</li>`
  }
  const lines=plays?.map(({goal:[side,seconds,type],players})=>{
    if(side>0)a++
    else b++
    return {part:playPeriod(side),html:event(side>0,goalClock(seconds),players,strength[type],a+':'+b,goalReplay(m,a,b,side,seconds))}
  })
  const groups=(key==='all'?reviewPeriods(m):[key]).map(part=>{
    const events=lines?.filter(e=>e.part===part)
    const goals=periodFigures(m,part,plays)[0]
    if(!goals&&!events)return ''
    return `<div class="goal-period"><b>${periodNames[part]}</b><span>${goals?.join(':')??'—'}</span></div>
      ${events?.length?`<ol>${events.map(e=>e.html).join('')}</ol>`:goals?.every(n=>!n)?'<small>Без голов</small>':''}`
  }).join('')
  const scorer=m.periods?.shootout
  const decider=m.extra==='Б'&&key==='all'?`<div class="goal-period"><b>Серия буллитов</b></div>
    <ol>${event(m.a>m.b,'Б',scorer?[scorer]:[],'Решающий буллит',finalScore(m))}</ol>`:''
  return `<div class="box-title"><h2>Ход матча</h2><small>Время · счёт после гола</small></div>
    ${plays?'':'<p class="analysis-note">Нет подтверждённых данных о времени голов.</p>'}
    ${groups}${decider}`
}

function reviewLeaders(teams:Team[],plays:ScoringPlay[]|undefined,post:boolean){
  if(!plays?.length||plays.some(p=>!p.players.length))return ''
  const rosters=playerTeams(season,post)
  return teams.map((team,i)=>{
    const totals=new Map<string,{goals:number,assists:number,points:number}>()
    for(const {goal,players} of plays){
      if((goal[0]>0)!==(i===0))continue
      players.forEach((name,index)=>{
        const stats=totals.get(name)??{goals:0,assists:0,points:0}
        if(index===0)stats.goals++
        else stats.assists++
        stats.points++
        totals.set(name,stats)
      })
    }
    const roster=rosters.find(t=>t.code===team.code)?.players??[]
    const top=[...totals].sort(([,a],[,b])=>b.points-a.points||b.goals-a.goals).slice(0,3)
    const rows=top.map(([name,r])=>{
      const players=roster.filter(p=>p.name===name)
      const player=players.length===1?players[0]:undefined
      const line=`${player?face(team,player):''}<span>${h(name)}<small>Голы · ${r.goals}   Передачи · ${r.assists}</small></span><b>${r.points}</b>`
      return player?playerAnchor(player,line,'leader-line',post):`<div class="leader-line">${line}</div>`
    }).join('')
    return `<article class="panel box"><div class="box-title"><h2>${h(team.name)}</h2><small>Бомбардиры матча · очки</small></div>
      ${rows||'<small>Без голов в игровое время.</small>'}</article>`
  }).join('')
}

function reviewBefore(m:Game,teams:Team[]){
  const earlier=allGames(season).filter(g=>fixtureDay(season,g)<fixtureDay(season,m))
  const stage=earlier.filter(g=>!!g.round===!!m.round)
  const recent=(t:Team)=>earlier.filter(g=>g.home===t.name||g.away===t.name)
  const lines=teams.map(t=>{
    const games=stage.filter(g=>g.home===t.name||g.away===t.name)
    const previous=recent(t)[0]
    const rest=previous?fixtureDay(season,m)-fixtureDay(season,previous)-1:NaN
    return {games:games.length,rest,...seasonTotals(t,games)}
  })
  type StatKey=Key & keyof typeof lines[0]
  const keys:StatKey[]=m.round?['games','wins','gfAvg','gaAvg']:['games','wins','points','efficiency','gfAvg','gaAvg']
  const [a,b]=teams
  const elo=seasonElo({...season,matches:stage})
  const chance=elo.ready(m)?Math.round(100*elo.probability(m)):null
  const values=(k:StatKey)=>splitStat(columns[k][1],lines[0][k],lines[1][k],{format:n=>format(k,n)})
  return `<article class="panel box review-before">
    <div class="box-title"><h2>До матча</h2><small>${m.round?'Плей-офф':'Регулярный чемпионат'} · ${season.label}</small></div>
    <div class="split-head"><b>${h(a.name)}</b><b>${h(b.name)}</b></div>
    ${chance===null?'':splitStat('Шанс победы · Elo',chance,100-chance,{format:n=>n+'%'})}
    ${splitStat('Дней отдыха',lines[0].rest,lines[1].rest)}
    ${keys.map(values).join('')}
    <small>Показатели команд рассчитаны по предыдущим игровым дням этого этапа. Отдых отсчитывается от последнего матча.</small></article>
    <div class="match-side"><article class="panel box match-form"><div class="box-title"><h2>Форма перед игрой</h2><small>Свежие игры справа</small></div>
      ${teams.map(t=>previewForm(t,recent(t))).join('')}</article>
      <article class="panel box"><div class="box-title"><h2>Предыдущие встречи</h2></div>${previewMeetings(a,b,m)}</article>
    </div>`
}

function matchReview(m:Game,back:string){
  const teams=[m.home,m.away].map(name=>season.teams.find(t=>t.name===name)!)
  const protocol=m.game?reportHref(season,m):''
  if(protocol)el<HTMLAnchorElement>('#source').href=protocol
  document.title=displayText(`${m.home} ${finalScore(m)} ${m.away} · Аналитика матча | Хоккейная Югра`)
  el('#club-title').innerHTML=back+`<h1>Аналитика матча</h1>
    <p class="league-caption">${h(m.day)} · ${stageLabel(m)}${protocol?' · '+externalLink(protocol,'Протокол ВХЛ ↗'):''}</p>`
  const team=(i:number)=>`<a class="match-team" href="${clubHref(teams[i])}">
    <small>${i?'Гости':'Хозяева'}</small>${logo(teams[i])}<strong>${h(teams[i].name)}</strong></a>`
  const outcome=m.technical?'Технический результат':m.extra==='ОТ'?'Победа в овертайме':m.extra==='Б'?'Победа по буллитам':'Матч завершён'
  clubPage.innerHTML=`<div class="match-preview review">
    <article class="panel box match-banner">${team(0)}
      <div class="review-score"><small>${outcome}</small><b>${finalScore(m)}</b>
        ${m.technical?'':`<a class="review-crowd" href="${attendanceHref(season,!!m.round,teams[0])}">${icon('users')}${m.attendance==null?'Посещаемость не указана':spectators(m.attendance)}</a>`}
        ${m.arena&&m.attendance!=null?`<small class="review-arena">${h(m.arena.name)} · ${crowdNumber(m.arena.seats)} мест · ${arenaPercent(100*m.attendance/m.arena.seats)}</small>`:''}
        ${m.technical?'':'<div id="review-parts" role="group" aria-label="Отрезок матча"></div>'}</div>${team(1)}</article>
    ${m.technical?'<article class="panel box review-message">Технический результат. Игровая статистика не учитывается.</article>':
      `<div class="review-message" role="status" hidden></div>
      <article class="panel box review-stats"></article><article class="panel box goal-timeline"></article>`}
    <div class="review-leaders"></div>
    ${reviewBefore(m,teams)}
  </div>`
  if(m.technical)return
  const picker=el('#review-parts'),status=el('.review-message')
  const stats=el('.review-stats'),timeline=el('.goal-timeline'),leaders=el('.review-leaders')
  timeline.onclick=e=>{
    const link=(e.target as Element).closest<HTMLAnchorElement>('.goal-replay')
    if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
    e.preventDefault()
    openGoalPlayer(timeline,link)
  }
  let key='all'
  function render(){
    const plays=reviewPlays(m)
    leaders.innerHTML=reviewLeaders(teams,plays,!!m.round)
    const buttons=['all',...reviewPeriods(m)]
    picker.innerHTML=buttons.map(k=>{
      const score=k==='all'?finalScore(m):periodFigures(m,k,plays)[0]?.join(':')??'—'
      const name=k==='all'?'Матч':k==='ot'?'ОТ':k+' П'
      return `<button type="button" data-part="${k}" aria-label="${periodNames[k]} · ${score}" aria-pressed="${key===k}">
        <span>${name}</span><b>${score}</b></button>`
    }).join('')
    function show(){
      stats.innerHTML=reviewStats(m,key,plays)
      timeline.innerHTML=goalTimeline(m,key,plays)
    }
    const parts=picker.querySelectorAll('button')
    for(const button of parts)button.onclick=()=>{
      key=button.dataset.part!
      parts.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
      show()
    }
    show()
  }
  render()
  if(m.goalVideo?.url&&!m.goalVideo.markers)void loadGoalMarkers(m).then(changed=>{
    if(changed&&timeline.isConnected)timeline.innerHTML=goalTimeline(m,key,reviewPlays(m))
  })
  if(m.periods?.final&&m.periods.scoring)return
  status.hidden=false
  async function load(){
    status.textContent='Загружаем статистику ВХЛ…'
    try{
      const data=await requestPeriods(m)
      if(!data?.final||!data.score)throw Error('Нет итоговой сводки')
      m.periods=data
      if(!picker.isConnected)return
      status.hidden=true
      status.textContent=''
      render()
    }catch{
      status.innerHTML='Часть данных ВХЛ недоступна. Пропуски отмечены прочерком. <button class="map-jump">Повторить</button>'
      status.querySelector('button')!.onclick=load
    }
  }
  if(m.game)void load()
  else status.textContent='Подробной статистики ВХЛ нет. Пропуски отмечены прочерком.'
}
