const advancedHref=(goalie:boolean,t?:Team|null,s=season)=>
  `#advanced/${s.id}/${goalie?'goalies':'skaters'}${t?'/'+t.code:''}`
const profileHref=(id:string,second?:string,s=season)=>
  `#player/${s.id}/${id}${second?'/'+second:''}`
const playerAnchor=(p:Player,body:string,cls='')=>`<a class="${cls}" href="${profileHref(p.id)}">${body}</a>`
const playerQuery=(text:string)=>text.toLowerCase().replaceAll('ё','е').trim()
const playerClubs=(p:RatedPlayer)=>p.clubs.map(t=>t.name).join(' · ')
const playerSearch=(p:RatedPlayer)=>p.name+' '+p.clubs.map(t=>clubSearch(t.name)).join(' · ')
const minuteOptions=(initial:number)=>[0,50,100,200,300,500,1000].map(n=>
  `<option value="${n}" ${n===initial?'selected':''}>${n?'От '+n+' мин':'Без порога минут'}</option>`).join('')

type PlayerMetric={short:string,title:string,unit?:'percent'|'delta'|'time'|'signed'|'count',low?:boolean}
const playerMetrics:Record<string,PlayerMetric>={
  games:{short:'И',title:'Матчи',unit:'count'}, time:{short:'ВП',title:'Время на льду',unit:'time'},
  points60:{short:'P/60',title:'Очки за 60 минут'},goals60:{short:'G/60',title:'Голы за 60 минут'},
  assists60:{short:'A/60',title:'Передачи за 60 минут'},shots60:{short:'SOG/60',title:'Броски в створ за 60 минут'},
  hits60:{short:'HIT/60',title:'Силовые приёмы за 60 минут'},blocks60:{short:'BLK/60',title:'Блокированные броски за 60 минут'},
  penalty60:{short:'PIM/60',title:'Штрафные минуты за 60 минут',low:true},
  gsaa:{short:'GSAA',title:'Предотвращённые шайбы относительно среднего по лиге',unit:'signed'},
  save:{short:'%ОБ',title:'Отражённые броски',unit:'percent'},
  gap:{short:'Δ %ОБ',title:'Разница со средним по лиге',unit:'delta'},
  load:{short:'БВ/60',title:'Броски по воротам за 60 минут'},
  share:{short:'%ВП',title:'Доля вратарского времени клуба',unit:'percent'},
  shutouts:{short:'%СМ',title:'Доля сухих матчей',unit:'percent'},
  gaa:{short:'КН',title:'Пропущенные шайбы за 60 минут',low:true},
  shots:{short:'БВ',title:'Броски по воротам',unit:'count'},saves:{short:'ОБ',title:'Отражено бросков',unit:'count'},
  goals:{short:'Ш',title:'Голы',unit:'count'},assists:{short:'А',title:'Передачи',unit:'count'},
  points:{short:'О',title:'Очки',unit:'count'},wins:{short:'В',title:'Победы',unit:'count'},
  clean:{short:'СМ',title:'Сухие матчи',unit:'count'}
}
const advancedKeys=(goalie:boolean)=>goalie?
  ['gsaa','save','gap','load','share','shutouts','gaa','shots','saves','wins','clean']:
  ['points60','goals60','assists60','shots60','hits60','blocks60','penalty60','points','goals','assists']
type PlayerRow={p:RatedPlayer,values:Record<string,number>}
const analysisCache=new WeakMap<Season,ReturnType<typeof calculatePlayers>>()

function calculatePlayers(s:Season) {
  const league=leaguePlayers(s.teams)
  const clubRows=new Map<Team,Map<string,PlayerRow>>()
  let shots=0,saves=0
  for(const t of s.teams) for(const p of t.players) {
    if(p.role || !p.stats?.[0] || !p.stats[4] || p.stats[6]==null) continue
    shots+=statNumber(p,4)
    saves+=statNumber(p,6)
  }
  const average=shots?saves/shots:NaN
  const seconds=(p:Player)=>p.role?statNumber(p,20)*statNumber(p,0):statNumber(p,13)
  function makeRow(p:RatedPlayer,stints:Player[],clubTime:number):PlayerRow {
    const time=stints.every(x=>seconds(x)>0)?stints.reduce((a,x)=>a+seconds(x),0):NaN
    const sum=(i:number)=>stints.every(x=>x.stats?.[i]!=null)?statNumber(p,i):NaN
    const games=sum(0)
    const perHour=(i:number)=>3600*sum(i)/time
    if(p.role) return {p,values:{games,time,points:sum(3),goals:sum(1),assists:sum(2),
      goals60:perHour(1),assists60:perHour(2),points60:perHour(3),shots60:perHour(14),
      hits60:perHour(22),blocks60:perHour(23),penalty60:perHour(7)}}
    const attempts=sum(4),stops=sum(6)
    const save=attempts?stops/attempts:NaN
    return {p,values:{games,time,shots:attempts,saves:stops,wins:sum(1),clean:sum(11),
      save:save*100,gap:100*(save-average),gsaa:attempts?stops-attempts*average:NaN,
      load:perHour(4),gaa:perHour(5),share:100*time/clubTime,shutouts:100*sum(11)/games}}
  }
  for(const t of s.teams) {
    const players=t.players.filter(p=>p.stats?.[0])
    const keepers=players.filter(p=>!p.role)
    const clubTime=keepers.every(p=>seconds(p)>0)?keepers.reduce((n,p)=>n+seconds(p),0):NaN
    clubRows.set(t,new Map(players.map(p=>[p.id,makeRow({...p,clubs:[t]},[p],clubTime)])))
  }
  const rows=league.map(p=>{
    const parts=p.clubs.map(t=>clubRows.get(t)!.get(p.id)!)
    return parts.length===1?parts[0]:makeRow(p,parts.map(r=>r.p),NaN)
  })
  return {average,rows,clubRows}
}
function advancedStats(s:Season) {
  if(!analysisCache.has(s)) analysisCache.set(s,calculatePlayers(s))
  return analysisCache.get(s)!
}

function playerValue(r:PlayerRow,k:string) {
  const n=r.values[k]
  if(!Number.isFinite(n)) return '—'
  switch(playerMetrics[k].unit) {
    case 'count': return String(n)
    case 'time': return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
    case 'percent': return decimal(n,2)+'%'
    case 'signed':
    case 'delta': return (n>=.005?'+':'')+decimal(Math.abs(n)<.005?0:n,2)+(k==='gap'?' п. п.':'')
    default: return decimal(n,2)
  }
}
function metricGuide(goalie:boolean,average:number) {
  return `<details class="metric-guide"><summary>Как рассчитаны показатели</summary>
    <p>${goalie?`Средний процент отражённых бросков в лиге — ${Number.isFinite(average)?decimal(average*100,2)+'%':'—'}.
      GSAA равен числу отражённых бросков минус число бросков по воротам, умноженное на среднюю долю отражённых бросков по всей лиге.
      Положительное значение означает, что вратарь пропустил меньше среднего при такой нагрузке. Опасность бросков не учитывается.
      Доля времени — минуты вратаря среди всех вратарей клуба. После перехода смотрите долю отдельно по клубам.
      Доля сухих матчей считается от числа игр.`:
      'Статистика за 60 минут учитывает все игровые ситуации. Время оценено по среднему времени за матч, умноженному на число игр в каждом клубе. Из-за округления исходных данных возможны небольшие отклонения.'}
      В лиге выступления за разные клубы суммируются. Прочерк означает, что данных для расчёта недостаточно.</p>
    <dl>${['games','time',...advancedKeys(goalie)].map(k=>`<dt>${playerMetrics[k].short}</dt><dd>${playerMetrics[k].title}</dd>`).join('')}</dl>
  </details>`
}

function playerSwitch(team:Team|null|undefined,active:'ratings'|'skaters'|'goalies') {
  const ratings=team?clubHref(team,'players'):'#leaders/'+season.id
  const skaters=advancedHref(false,team),goalies=advancedHref(true,team)
  return sectionSwitch('Статистика игроков',{ratings,skaters,goalies}[active],[
    {label:'Рейтинг игроков',short:'Рейтинг',icon:'trophy',href:ratings},
    {label:'Полевые за 60 минут',short:'За 60 мин',icon:'clock',href:skaters},
    {label:'Аналитика вратарей',short:'Вратари',icon:'shield',href:goalies}
  ])
}

function advancedPage(root:HTMLElement,goalie:boolean,code?:string) {
  const data=advancedStats(season)
  const team=season.teams.find(t=>t.code===code)
  const metrics=[...advancedKeys(goalie),'games','time']
  const rows=(team?[...data.clubRows.get(team)!.values()]:data.rows).filter(r=>!!r.p.role!==goalie)
  const initial=rows.some(r=>r.values.time>=12000)?200:0
  root.innerHTML=`<article class="panel box advanced">
    ${playerSwitch(team,goalie?'goalies':'skaters')}
    <div class="club-controls">
      <select aria-label="Клуб" id="advanced-team"><option value="">Вся лига</option>${season.teams.map(t=>`<option value="${t.code}" ${t===team?'selected':''}>${h(t.name)}</option>`).join('')}</select>
      ${goalie?'':'<select aria-label="Амплуа" id="advanced-role"><option value="0">Все полевые</option><option value="1">Защитники</option><option value="2">Нападающие</option></select>'}
      <select aria-label="Минимум времени" id="advanced-min">${minuteOptions(initial)}</select>
      <select aria-label="Показатель рейтинга" id="advanced-key">${metrics.map(k=>`<option value="${k}">${playerMetrics[k].short} · ${k==='gsaa'?'Предотвращённые шайбы':playerMetrics[k].title}</option>`).join('')}</select>
    </div>
    <div id="stat-podium"></div>
    ${metricGuide(goalie,data.average)}
  </article>
  <article class="panel box advanced"><div class="box-title"><h2>${goalie?'Вратари':'Полевые игроки'}</h2>
    <div class="club-controls"><input type="search" id="advanced-search" placeholder="Игрок или клуб" aria-label="Поиск по игроку или клубу"></div></div>
    <p class="analysis-note">${team?'Показатели только за выбранный клуб.':'Суммарные показатели за все клубы сезона.'} Выберите имя для просмотра профиля и сравнения. Время в минутах и секундах.</p>
    <div class="scroll"><table class="analysis-table advanced-table" aria-label="Расширенная статистика"><thead></thead><tbody></tbody></table></div>
    <div class="player-count"><small role="status"></small><button class="primary">Показать ещё</button></div>
  </article>`
  const key=el<HTMLSelectElement>('#advanced-key'),threshold=el<HTMLSelectElement>('#advanced-min')
  if(!goalie&&rows.length&&!rows.some(r=>r.values.time>0)){
    key.value='points'
    threshold.disabled=true
    el('#stat-podium').insertAdjacentHTML('beforebegin','<p class="analysis-note">ВХЛ не указала время на льду полевых игроков в этом сезоне. Доступны абсолютные показатели. В расчётах за 60 минут стоит прочерк.</p>')
  }
  const role=root.querySelector<HTMLSelectElement>('#advanced-role')
  const search=el<HTMLInputElement>('#advanced-search')
  let asc=false
  function renderRanking(){
    const k=key.value
    const included=rows.filter(r=>(!role||!+role.value||r.p.role===+role.value)&&(!+threshold.value||r.values.time>=+threshold.value*60))
    const sorted=included.sort((a,b)=>{
      const x=a.values[k],y=b.values[k]
      return Number(Number.isFinite(y))-Number(Number.isFinite(x)) || (asc?x-y:y-x) ||
        b.values.games-a.values.games || a.p.name.localeCompare(b.p.name,'ru')
    })
    const ranked=sorted.filter(r=>Number.isFinite(r.values[k]))
    const top=ranked.slice(0,3)
    const name=playerMetrics[k].title
    el('#stat-podium').innerHTML=`<div class="box-title"><h2>${name}</h2>
      <small>${asc?'По возрастанию':'По убыванию'} · ${ranked.length} ${plural(ranked.length,'игрок','игрока','игроков')}</small></div>
      ${top.length?`<div class="player-podium">${top.map(r=>playerAnchor(r.p,`${face(r.p.clubs[0],r.p)}<span>${h(r.p.name)}<small>${h(playerClubs(r.p))}</small></span><b>${playerValue(r,k)}</b>`,'podium-link')).join('')}</div>`:'Нет данных для выбранных условий.'}
      ${goalie&&Number.isFinite(data.average)?`<p class="analysis-note">ВХЛ · отражено ${decimal(data.average*100,2)}% бросков. GSAA показывает, сколько шайб вратарь предотвратил относительно среднего по лиге при таком же числе бросков.</p>`:''}`
    const keys=[k,...metrics.filter(m=>m!==k)]
    el('.advanced-table thead').innerHTML=`<tr><th>Игрок</th>${keys.map(m=>`<th ${k===m?`aria-sort="${asc?'ascending':'descending'}"`:''}>
      <button data-advanced="${m}" title="${playerMetrics[m].title}">${playerMetrics[m].short}${k===m?icon('arrow'):''}</button></th>`).join('')}</tr>`
    each('[data-advanced]',button=>button.onclick=()=>{
      const next=button.dataset.advanced!
      asc=k===next?!asc:!!playerMetrics[next].low
      key.value=next
      renderRanking()
    })
    el('.advanced .scroll').scrollLeft=0
    function filter(limit=50) {
      const q=playerQuery(search.value)
      const found=sorted.map((r,i)=>({r,i})).filter(({r})=>playerQuery(playerSearch(r.p)).includes(q))
      const shown=found.slice(0,limit)
      el('.advanced-table tbody').innerHTML=shown.map(({r,i})=>`<tr><td>${playerAnchor(r.p,`<b>${Number.isFinite(r.values[k])?i+1:'—'}</b> ${h(r.p.name)}
        <small>${h(playerClubs(r.p))} · ${roleLabel[r.p.role]}</small>`)}
        </td>${keys.map(m=>`<td class="${m===k?'sorted':''}" title="${playerMetrics[m].title}">${playerValue(r,m)}</td>`).join('')}</tr>`).join('')
      el('.advanced .player-count small').textContent=found.length?`Показано ${shown.length} из ${found.length}`:'Игроки не найдены'
      const more=el('.advanced .player-count button')
      more.hidden=shown.length>=found.length
      more.onclick=()=>filter(limit+50)
    }
    search.oninput=()=>filter()
    filter()
  }
  el<HTMLSelectElement>('#advanced-team').onchange=e=>{
    location.hash=advancedHref(goalie,season.teams.find(t=>t.code===(e.target as HTMLSelectElement).value))
  }
  key.onchange=()=>{asc=!!playerMetrics[key.value].low;renderRanking()}
  threshold.onchange=renderRanking
  if(role) role.onchange=renderRanking
  renderRanking()
}
