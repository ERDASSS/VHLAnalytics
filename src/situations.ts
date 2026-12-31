function analysisNav(t:Team,active:'trend'|'periods'|'insights') {
  const trend=clubHref(t,'analytics'),periods=trend+'/periods',insights=trend+'/insights'
  return sectionSwitch('Аналитика клуба',{trend,periods,insights}[active],[
    {label:'Динамика клуба',short:'Динамика',href:trend,icon:'chart'},
    {label:'Периоды и игровые ситуации',short:'Периоды',href:periods,icon:'clock'},
    {label:'Выводы',short:'Выводы',href:insights,icon:'trend'}
  ])
}

const pointValue=(t:Team,g:Game)=>earned(t,t.name,g)
const clubPoints=(t:Team,games:Game[])=>games.reduce((sum,g)=>sum+pointValue(t,g),0)
const scoreColor=(value:number)=>value>0?'positive':value<0?'negative':''
const periodName=['Первый период','Второй период','Третий период','Овертайм']
const stateName=['Забили первыми','Пропустили первыми','Вели после 1-го','Ничья после 1-го','Уступали после 1-го',
  'Вели после 2-го','Ничья после 2-го','Уступали после 2-го','Решилось в ОТ','Серия буллитов']
const strengthName=['В равных составах','В большинстве','В меньшинстве','Штрафные броски','Состав не указан']

function situationStats(t:Team,games:Game[]) {
  const periods=periodName.map(label=>({label,gf:0,ga:0,w:0,d:0,l:0}))
  const states=stateName.map(label=>({label,games:[] as Game[],wins:0,points:0}))
  const strengths=strengthName.map(label=>({label,gf:0,ga:0}))
  const late={gf:0,ga:0}
  const played=games.filter(g=>g.goals)
  for(const g of played) {
    const goals=g.goals!
    const home=t.name===g.home
    const scores=periods.map(()=>({gf:0,ga:0}))
    const state=(index:number)=>{
      const row=states[index]
      row.games.push(g)
      row.points+=pointValue(t,g)
      row.wins+=Number(won(t,g))
    }
    if(goals.length) state((goals[0][0]>0)===home?0:1)
    if(g.extra) state(g.extra==='Б'?9:8)
    for(const [side,time,kind] of goals) {
      const ours=(side>0)===home
      const key=ours?'gf':'ga'
      const p=Math.abs(side)-1
      scores[p][key]++
      if(p===2 && time>=3300) late[key]++
      const group={eq:0,pp:ours?1:2,sh:ours?2:1,ps:3,other:4}[kind]
      strengths[group][key]++
    }
    let lead=0
    scores.forEach(({gf,ga},i)=>{
      if(i===3&&!g.extra) return
      const row=periods[i]
      row.gf+=gf
      row.ga+=ga
      row[gf===ga?'d':gf>ga?'w':'l']++
      lead+=gf-ga
      if(i<2) state(3+i*3-Math.sign(lead))
    })
  }
  return {periods,states,strengths,late,n:played.length}
}
type Situations=ReturnType<typeof situationStats>

function goalBars(gf:number,ga:number) {
  return `<div class="goal-bars"><b>${gf}</b><b>${ga}</b>${comparisonBar(gf,ga)}</div>`
}
function periodChart(data:Situations) {
  return `<div class="period-graph">
    <div class="period-legend"><span>Заброшено</span><span>Пропущено</span></div>
    ${data.periods.map(p=>`<div class="period-line">
      <div><b>${p.label}</b><small>${p.w} В · ${p.d} Н · ${p.l} П</small></div>
      ${goalBars(p.gf,p.ga)}
      <strong class="${scoreColor(p.gf-p.ga)}">${signed(p.gf-p.ga)}</strong></div>`).join('')}
    <small>В, Н, П — победы, ничьи и поражения в отдельном периоде. Ничья в ОТ означает переход к буллитам.</small>
  </div>`
}

function strengthBreakdown(data:Situations) {
  const row=({label,gf,ga}:{label:string,gf:number,ga:number})=>`<div>
    <span>${label}</span>${goalBars(gf,ga)}<strong class="${scoreColor(gf-ga)}">${signed(gf-ga)}</strong></div>`
  return `<div class="period-legend"><span>Заброшено</span><span>Пропущено</span></div>
    <div class="strength-breakdown"><div><b>Ситуация</b><b>Шайбы</b><b>+/−</b></div>
    ${data.strengths.filter((r,i)=>i<3||r.gf+r.ga).map(row).join('')}
    ${row({label:'Последние 5 минут',...data.late})}</div>
    <small>Учитываем голы в игре, включая ОТ. Голы с 55:00 до конца основного времени также входят в строки выше.
    ${data.strengths[4].gf+data.strengths[4].ga?'В протоколах есть голы без указания состава. Поэтому разбивка может отличаться от сводной статистики спецбригад ВХЛ.':''}</small>`
}

function reportLine(t:Team,g:Game) {
  const home=g.home===t.name
  const scores=Array.from({length:g.extra?4:3},()=>[0,0])
  for(const [side] of g.goals!) scores[Math.abs(side)-1][(side>0)===home?0:1]++
  const first=g.goals![0]
  const time=(n:number)=>String(n).padStart(2,'0')
  const opener=first?`${(first[0]>0)===home?'Забили':'Пропустили'} первыми в ${time(Math.floor(first[1]/60))}:${time(first[1]%60)}`:'Без голов до буллитов'
  return `<div class="report-game">${gameLine(t,g)}
    <small>По периодам · ${scores.map(pair=>pair.join(':')).join(' · ')}</small><small>${opener}</small></div>`
}

function periodInsight(data:Situations) {
  if(data.n<5) return ''
  const rows=data.periods.slice(0,3).map((p,i)=>({name:['первом','втором','третьем'][i],diff:p.gf-p.ga})).sort((a,b)=>b.diff-a.diff)
  const [best,mid,worst]=rows
  if(best.diff===worst.diff) return `Разница шайб одинакова во всех трёх периодах (${signed(best.diff)}).`
  const high=best.diff!==mid.diff?`в ${best.name} периоде`:`в ${best.name} и ${mid.name} периодах`
  const low=worst.diff!==mid.diff?`в ${worst.name} периоде`:`в ${mid.name} и ${worst.name} периодах`
  return `Лучшая разница шайб ${high} (${signed(best.diff)}), худшая — ${low} (${signed(worst.diff)}).`
}

function stateRows(t:Team,states:Situations['states']) {
  return states.map((row,i)=>{
    const n=row.games.length
    if(!n) return ''
    return `<details class="state-row" data-state="${i}"><summary>
      <span>${row.label}</span><b>${row.wins} из ${n}</b>${percentBar(100*row.wins/n)}<span>${row.points} из ${maximum(t)*n}</span>
    </summary><div class="state-games"><small>Очки — ${row.points} из ${maximum(t)*n}. Счёт указан со стороны клуба «${h(t.name)}».</small>
      ${row.games.map(g=>reportLine(t,g)).join('')}</div></details>`
  }).join('')
}

function periodsPage(t:Team,root:HTMLElement) {
  root.innerHTML=`<article class="panel box reports">
    ${analysisNav(t,'periods')}
    <div class="box-title"><h2>Шайбы по периодам</h2>
      <div class="club-controls">
        <select id="report-venue" aria-label="Площадка"><option value="all">Все площадки</option><option value="home">Дома</option><option value="away">На выезде</option></select>
        <select id="report-limit" aria-label="Отрезок сезона"><option value="0">Весь сезон</option>
          ${[5,10,15].map(n=>`<option value="${n}">Последние ${n} игр</option>`).join('')}</select>
      </div>
    </div>
    <small id="report-count" role="status"></small>
    <p id="period-insight"></p>
    <div id="report-content"></div>
  </article>
  <article class="panel box game-states">
    <div class="box-title"><h2>Как меняется исход матча</h2></div>
    <p class="analysis-note">Выберите строку, чтобы увидеть матчи. Процент побед учитывает овертаймы и серии буллитов.</p>
    <div class="state-labels"><span>Ситуация</span><span>Победы</span><span>% побед</span><span>Очки</span></div>
    <div id="state-list"></div>
  </article>`
  const venue=el<HTMLSelectElement>('#report-venue'),limit=el<HTMLSelectElement>('#report-limit')
  function refresh() {
    const games=matches(t,venue.value as Venue).slice(0,+limit.value||Infinity)
    const data=situationStats(t,games)
    const technical=games.filter(g=>g.technical).length
    const [,pp,pk]=data.strengths
    const mismatch=games.length===t.all.games&&(pp.gf!==t.power.ppGoals||pp.ga!==t.power.ppLost||pk.gf!==t.power.pkGoals||pk.ga!==t.power.pkLost)
    el('#report-count').textContent=`Проверено протоколов ВХЛ — ${data.n} из ${games.length-technical}. ${technical?'Технических результатов вне расчёта — '+technical+'. ':''}Послематчевые буллиты не входят в счёт периодов.`
    el('.game-states').hidden=!data.n
    el('#period-insight').textContent=periodInsight(data)
    el('#report-content').innerHTML=data.n?`${periodChart(data)}
      <div><h3>Игровые ситуации</h3>${strengthBreakdown(data)}
        ${mismatch?`<p class="analysis-note">Итоги протоколов отличаются от таблицы ВХЛ. В разделе «Спецбригады» за сезон указаны шайбы в большинстве ${t.power.ppGoals}:${t.power.ppLost}, в меньшинстве ${t.power.pkGoals}:${t.power.pkLost}.</p>`:''}</div>`:
      `<p>${games.length?'Подробные протоколы пока недоступны.':'На выбранной площадке пока нет матчей.'}</p>`
    el('#state-list').innerHTML=stateRows(t,data.states)
  }
  venue.onchange=limit.onchange=refresh
  refresh()
  const state=location.hash.split('/')[5]
  if(state && /^\d$/.test(state)){
    const row=root.querySelector<HTMLDetailsElement>(`[data-state="${state}"]`)
    if(row) {
      row.open=true
      requestAnimationFrame(()=>{
        if(!row.isConnected) return
        row.querySelector('summary')?.focus({preventScroll:true})
        row.scrollIntoView({block:'center'})
      })
    }
  }
}

function formInsight(t:Team,games:Game[],length:number) {
  const recent=games.slice(0,length),previous=games.slice(length,length*2)
  if(recent.some(g=>g.round)){
    const points=recent.filter(g=>won(t,g)).length,before=previous.filter(g=>won(t,g)).length
    const summary=`С учётом плей-офф. Побед за последние ${gameCount(recent.length)} — ${points}, за предыдущие ${previous.length} — ${before}.`
    return {recent,previous,points,before,diff:points-before,summary}
  }
  const points=clubPoints(t,recent),before=clubPoints(t,previous)
  const diff=points-before
  const label=diff>0?'Команда прибавила':diff<0?'Команда набрала меньше очков':'Темп набора очков сохранился'
  const summary=previous.length===length?
    `${label}. За последние ${length} игр — ${points} из ${maximum(t)*length} очков, за предыдущие ${length} — ${before}.`:
    `Со старта сезона команда набрала ${clubPoints(t,games)} из ${maximum(t)*games.length} очков.`
  return {recent,previous,points,before,diff,summary}
}

function insightSummary(t:Team,games:Game[]) {
  if(!games.length) return ''
  return `<a class="panel club-insight" href="${clubHref(t,'analytics')}/insights">
    <strong>${icon('trend')}Форма клуба</strong>
    <span>${formInsight(t,games,5).summary}</span><b>Все выводы ${icon('external')}</b></a>`
}

type Benchmark={title:string,description:string,value:number,base:number,state?:number}
function benchmarks(s:Season,t:Team) {
  const result:Benchmark[]=[]
  const compare=(title:string,description:string,success:number,n:number,baseSuccess:number,reference:number,min=5,state?:number)=>{
    if(n<min||!reference) return
    const value=100*success/n,base=100*baseSuccess/reference
    result.push({title,description,value,base,state})
  }
  const sum=(fn:(club:Team)=>number)=>s.teams.reduce((total,club)=>total+fn(club),0)
  for(const [venue,title] of [['home','Очки дома'],['away','Очки на выезде']] as const) {
    const stats=t[venue]
    compare(title,`Набрано ${stats.points} из ${maximum(t)*stats.games} возможных очков за ${gameCount(stats.games)}.`,
      stats.points,maximum(t)*stats.games,sum(c=>c[venue].points),sum(c=>maximum(c)*c[venue].games),5*maximum(t))
  }
  const p=t.power
  compare('Большинство',`Реализовано ${p.ppGoals} из ${p.pp} попыток большинства.`,
    p.ppGoals,p.pp,sum(c=>c.power.ppGoals),sum(c=>c.power.pp),20)
  compare('Меньшинство',`Команда нейтрализовала ${p.pk-p.pkLost} из ${p.pk} попыток большинства соперников.`,
    p.pk-p.pkLost,p.pk,sum(c=>c.power.pk-c.power.pkLost),sum(c=>c.power.pk),20)
  const league=s.teams.map(team=>situationStats(team,s.matches.filter(g=>g.home===team.name||g.away===team.name)))
  const data=league[s.teams.indexOf(t)]
  const total=(fn:(stats:Situations)=>number)=>league.reduce((value,stats)=>value+fn(stats),0)
  const situations=[
    [0,'Первый гол','открывала счёт'],[1,'Пропустили первыми','пропускала первой'],
    [5,'Лидерство после 40 минут','вела после второго периода'],
    [6,'Равный счёт после 40 минут','начинала третий период при равном счёте'],
    [7,'Отставание после 40 минут','уступала после второго периода'],
    [8,'Овертаймы без буллитов','завершала матч в овертайме'],[9,'Серии буллитов','играла серию буллитов']
  ] as const
  for(const [i,title,when] of situations) {
    const state=data.states[i],n=state.games.length
    const outcome=state.wins===n?'Победила во всех этих матчах':!state.wins?'Ни одной победы в этих матчах':`Побед в этих матчах — ${state.wins} из ${n}`
    compare(title,`В ${n} из ${data.n} игр команда ${when}. ${outcome}.`,
      state.wins,n,total(d=>d.states[i].wins),total(d=>d.states[i].games.length),5,i)
  }
  data.periods.slice(0,3).forEach((row,i)=>{
    compare(periodName[i],`Выиграно периодов — ${row.w} из ${data.n}. Шайбы — ${row.gf}:${row.ga} (${signed(row.gf-row.ga)}).`,
      row.w,data.n,total(d=>d.periods[i].w),total(d=>d.n))
  })
  return result.sort((a,b)=>Math.abs(b.value-b.base)-Math.abs(a.value-a.base))
}

function benchmarkRow(t:Team,b:Benchmark) {
  const gap=+(b.value-b.base).toFixed(1)
  const verdict=gap===0?'На уровне лиги':`${gap>0?'Выше':'Ниже'} на ${decimal(Math.abs(gap))} п. п.`
  return `<div class="benchmark">
    <div><b>${b.state===undefined?b.title:`<a href="${clubHref(t,'analytics')}/periods/${b.state}">${b.title}</a>`}</b><p>${b.description}</p></div>
    ${comparisonBar(b.value,b.base)}
    <div class="benchmark-numbers"><strong class="${scoreColor(gap)}">${verdict}</strong>
      <small><b>Клуб ${decimal(b.value)}%</b> · <b>Лига ${decimal(b.base)}%</b></small></div>
  </div>`
}

function insightsPage(t:Team,root:HTMLElement) {
  const games=recentGames(t)
  const rows=benchmarks(season,t)
  const lengths=[5,10,15].filter(n=>games.length>=2*n)
  root.innerHTML=`<article class="panel box insights">
    ${analysisNav(t,'insights')}
    <div class="box-title"><h2>Что изменилось в игре клуба</h2>
      ${lengths.length>1?`<div class="club-controls"><select aria-label="Сравнить отрезки" id="insight-window">
        ${lengths.map(n=>`<option value="${n}">По ${n} игр</option>`).join('')}</select></div>`:''}</div>
    <div id="insight-form" aria-live="polite"></div>
  </article>
  <article class="panel box season-findings">
    <div class="box-title"><h2>Чем клуб отличается от лиги</h2><small>Регулярный чемпионат · ${gameCount(t.all.games)}</small></div>
    <p class="analysis-note">Сначала самые большие отклонения от среднего по лиге. Зелёная часть полосы — показатель клуба, синяя — среднее по лиге.</p>
    ${rows.length?rows.slice(0,4).map(b=>benchmarkRow(t,b)).join(''):'<p>Пока недостаточно данных для сравнения.</p>'}
    ${rows.length>4?`<details><summary>Остальные показатели (${rows.length-4})</summary>${rows.slice(4).map(b=>benchmarkRow(t,b)).join('')}</details>`:''}
    <details><summary>Как получены выводы</summary>Сравниваем долю побед в одной и той же ситуации или периоде, долю очков на каждой площадке и эффективность спецбригад.
    Для лиги складываем все успешные случаи и делим на общее число случаев, включая выбранный клуб.
    Минимум для вывода — 5 игр в ситуации или 20 попыток спецбригад. По периодам и ходу игры используем только проверенные протоколы.
    Разницу считаем до округления в процентных пунктах. Небольшие выборки могут сильно меняться после одного матча.</details>
  </article>`
  const picker=root.querySelector<HTMLSelectElement>('#insight-window')
  function refresh() {
    const length=Number(picker?.value??5)
    const {recent,previous,summary,points,before,diff}=formInsight(t,games,length)
    const block=el('#insight-form')
    if(!lengths.length) {
      block.textContent=(games.length?summary+' ':'')+'Для сравнения двух отрезков нужно 10 игр.'
      return
    }
    const post=recent.some(g=>g.round)
    const strip=(label:string,list:Game[],value:number)=>`<div class="form-strip">
      <small>${label}</small><div>${[...list].reverse().map(g=>{
        const pts=post?(won(t,g)?2:0):pointValue(t,g)
        return `<span class="points-${pts}" title="${stageLabel(g)} · ${h(result(g))}">${post?(pts?'В':'П'):pts}</span>`
      }).join('')}</div><b>${value} из ${post?length:maximum(t)*length}</b></div>`
    const goals=(list:Game[],ours:boolean)=>list.reduce((v,g)=>{
      const count=(g.home===t.name)===ours?g.a:g.b
      return v+count-Number(g.extra==='Б' && won(t,g)===ours)
    },0)
    const change=(ours:boolean)=>{
      const now=goals(recent,ours),then=goals(previous,ours)
      const delta=now-then
      const label=ours?'Заброшено':'Пропущено'
      return splitStat(`${label} <em class="${scoreColor(ours?delta:-delta)}">(${signed(delta)})</em>`,now,then)
    }
    block.innerHTML=`<div class="form-change"><div>
      <strong class="${scoreColor(diff)}">${signed(diff)} ${post?plural(Math.abs(diff),'победа','победы','побед'):plural(Math.abs(diff),'очко','очка','очков')}</strong>
      <p>${summary}</p>
      <div class="split-head"><b>Последние ${length}</b><b>Предыдущие ${length}</b></div>
      ${splitStat(post?'Победы':'Очки',points,before)}${change(true)}${change(false)}</div>
      <div>${strip('Предыдущие',previous,before)}${strip('Последние',recent,points)}
      <small>${post?'Результаты':'Очки за матч'} от ранних игр к последним. В скобках — изменение числа шайб без послематчевых буллитов.</small></div></div>`
  }
  if(picker) picker.onchange=refresh
  refresh()
}
