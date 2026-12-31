type RecordRow={value:number,name:string,detail:string,href:string}
type RecordStage='regular'|'playoffs'|'total'
type RecordBook=Map<string,RecordRow[]>
const recordGroups=['Серии клубов','Карьера в ВХЛ','Игроки за сезон','Команды за сезон','Матчи']
function recordCandidate(book:RecordBook,title:string,row:RecordRow){
  if(!(row.value>0))return
  const rows=book.get(title)??[]
  if(rows.length>=5&&row.value<rows[4].value)return
  rows.push(row)
  rows.sort((a,b)=>b.value-a.value)
  while(rows.length>5&&rows.at(-1)!.value<rows[4].value)rows.pop()
  book.set(title,rows)
}
const dryTitle='Без пропущенных · мин:сек'
function teamStreaks(book:RecordBook,s:Season,t:Team,games:Game[],regularOnly:boolean){
  const runs=new Map<string,{value:number,start:Game,end:Game}>()
  function finish(key:string){
    const run=runs.get(key)
    if(!run)return
    runs.delete(key)
    if(run.value<(book.get(key)?.[4]?.value??0))return
    const dates=run.start===run.end?run.end.day:run.start.day+' — '+run.end.day
    recordCandidate(book,key,{value:run.value,name:t.name,detail:s.label+' · '+dates,href:gameHref(t,run.start,s)})
  }
  function extend(key:string,g:Game,amount:number){
    if(!amount)return finish(key)
    const run=runs.get(key)??{value:0,start:g,end:g}
    run.value+=amount
    run.end=g
    runs.set(key,run)
  }
  const stop=()=>runs.forEach((_,key)=>finish(key))
  for(const g of games){
    if(g.technical){stop();continue}
    const home=g.home===t.name,win=winner(g)===t.name
    const against=(home?g.b:g.a)-Number(!win&&g.extra==='Б')
    const goals=(home?g.a:g.b)-Number(win&&g.extra==='Б')
    if(regularOnly){
      if(!g.goals)finish(dryTitle)
      else{
        let start=0
        for(const [side,time] of g.goals){
          if((side>0)===home)continue
          extend(dryTitle,g,time-start)
          finish(dryTitle)
          start=time
        }
        const duration=g.extra==='Б'?3900:g.extra==='ОТ'?g.goals.at(-1)![1]:3600
        extend(dryTitle,g,duration-start)
      }
    }
    extend('Сухие матчи подряд',g,Number(!against))
    extend('Победы подряд',g,Number(win))
    extend('Матчи подряд с голами',g,Number(goals>0))
    if(regularOnly)extend('Матчи подряд с очками',g,Number(earned(s,t.name,g)>0))
    extend('Победы в основное время подряд',g,Number(win&&!g.extra))
  }
  stop()
}

function collectRecords(stage:RecordStage){
  const post=stage==='playoffs',combined=stage==='total'
  const split=(value:number,playoffs:number)=>combined?` · ${crowdNumber(value-playoffs)} + ${crowdNumber(playoffs)}`:''
  const books:RecordBook[]=recordGroups.map(()=>new Map())
  const [runs,career,individual,teams,matches]=books
  const players=new Map<string,{name:string,first:string,last:string,href:string,values:Map<string,{value:number,playoffs:number}>}>()
  for(const s of seasons){
    const games=(combined?allGames(s):post?s.playoffs?.matches:s.matches)?.slice().reverse()
    if(!games?.length)continue
    for(const t of s.teams){
      const list=games.filter(g=>g.home===t.name||g.away===t.name)
      if(!list.length)continue
      teamStreaks(runs,s,t,list,stage==='regular')
      const add=(title:string,value:number)=>recordCandidate(teams,title,{value,name:t.name,detail:s.label,
        href:post?playoffHref(s,t):clubHref(t,'overview',s)})
      if(stage==='regular')add('Очки клуба',t.all.points)
      if(combined)add('Сыгранные матчи',list.length)
      add('Победы',list.filter(g=>winner(g)===t.name).length)
      add('Заброшенные шайбы',list.reduce((v,g)=>v+(g.home===t.name?g.a:g.b),0))
      add('Сухие матчи',list.filter(g=>!g.technical&&((g.home===t.name?g.b:g.a)===0||g.extra==='Б'&&g.a+g.b===1)).length)
      const crowds=crowdStats(list.filter(g=>g.home===t.name&&!g.technical))
      if(crowds.count>=(post?2:10))add('Средняя посещаемость',Math.round(crowds.avg))
    }
    for(const g of games){
      if(g.technical)continue
      const add=(title:string,value:number)=>{
        if(value<(matches.get(title)?.[4]?.value??0))return
        const t=s.teams.find(t=>t.name===g.home)!
        recordCandidate(matches,title,{value,name:g.home+' — '+g.away,detail:finalScore(g)+' '+g.extra+' · '+g.day+' · '+s.label+(combined?' · '+stageLabel(g):''),href:gameHref(t,g,s)})
      }
      add('Зрители на матче',g.attendance??0)
      add('Шайбы за матч',g.a+g.b)
      add('Разница в счёте',Math.abs(g.a-g.b))
    }
    const rosters=playerTeams(s,post)
    const extra=combined?playerTeams(s,true):[]
    const playoffPlayers=new Map(leaguePlayers(extra).map(p=>[p.id,p]))
    for(const p of leaguePlayers([...rosters,...extra])){
      const playoffPlayer=playoffPlayers.get(p.id)
      const href=profileHref(p.id,undefined,s,post||!!playoffPlayer&&statNumber(p,0)===statNumber(playoffPlayer,0))
      const totals=players.get(p.id)??{name:p.name,first:s.label,last:s.label,href,values:new Map<string,{value:number,playoffs:number}>()}
      totals.first=s.label
      players.set(p.id,totals)
      function stat(title:string,i:number){
        if(p.stats?.[i]==null)return
        const value=statNumber(p,i)
        const playoffs=playoffPlayer?statNumber(playoffPlayer,i):0
        const sum=totals.values.get(title)??{value:0,playoffs:0}
        sum.value+=value
        sum.playoffs+=playoffs
        totals.values.set(title,sum)
        if(value>0&&value>=(individual.get(title)?.[4]?.value??0)){
          const clubs=[...new Set(p.clubs.map(c=>c.name))].join(', ')
          recordCandidate(individual,title,{value,name:p.name,detail:s.label+' · '+clubs+split(value,playoffs),href})
        }
      }
      stat('Сыгранные матчи',0)
      if(p.role){
        stat('Очки полевых игроков',3)
        stat('Голы',1)
        stat('Голевые передачи',2)
      }else{
        stat('Сухие матчи вратаря',11)
        stat('Победы вратаря',1)
        stat('Отражённые броски',6)
      }
    }
  }
  for(const {values,name,first,last,href} of players.values())for(const [title,{value,playoffs}] of values)
    recordCandidate(career,title,{value,name,href,detail:(first===last?first:first+' — '+last)+split(value,playoffs)})
  return books
}
function leagueRecords(nav:string,stage:RecordStage){
  const books=collectRecords(stage)
  const modes=[['regular','Регулярный чемпионат'],['playoffs','Плей-офф'],['total','Суммарно']] as const
  const priority=[dryTitle,'Сухие матчи подряд','Победы подряд','Очки полевых игроков','Сыгранные матчи','Голы','Голевые передачи','Сухие матчи вратаря','Победы вратаря','Отражённые броски']
  const order=(title:string)=>priority.includes(title)?priority.indexOf(title):priority.length
  function card([title,rows]:[string,RecordRow[]]){
    const format=(row:RecordRow)=>title===dryTitle?goalClock(row.value):crowdNumber(row.value)
    const first=rows[0]
    const tied=rows.filter(r=>r.value===first.value).length
    let place=1
    return `<article class="record-card"><h3>${title}</h3>
      <a class="record-holder" href="${first.href}"><strong>${format(first)}</strong>
        <b>${h(first.name)}</b><small>${h(first.detail)}</small></a>
      <details><summary>${tied>1?'Делят рекорд · '+tied:'Лучшие результаты'}</summary>
        ${rows.map((r,i)=>{
          if(i&&rows[i-1].value!==r.value)place=i+1
          return `<a href="${r.href}"><span>${place}</span><span>${h(r.name)}<small>${h(r.detail)}</small></span><b>${format(r)}</b></a>`
        }).join('')}</details></article>`
  }
  clubPage.innerHTML=`<article class="panel box archive record-page">${nav}
    <div class="club-controls"><div class="stage-switch" role="navigation" aria-label="Этап сезона">
      ${modes.map(([key,label])=>`<a href="#history/records${key==='regular'?'':'/'+key}" ${stage===key?'aria-current="page"':''} aria-label="${label}">${key==='regular'?'<span>Регулярный чемпионат</span><span class="short-stage">Регулярка</span>':label}</a>`).join('')}
    </div>
    <select aria-label="Группа рекордов" id="record-group"><option value="">Все рекорды</option>
      ${recordGroups.map((label,i)=>`<option value="${i}">${label}</option>`).join('')}</select></div>
    <p class="analysis-note">${stage==='total'?'Регулярка + плей-офф. Под итогом игрока указаны результаты по этапам в этом порядке. Серии продолжаются в плей-офф в пределах сезона.':'Серии считаются внутри сезона.'} Нажмите на результат, чтобы открыть профиль, сезон или первый матч серии.</p>
    <details class="record-method"><summary>Как считаем рекорды</summary>
      <p>Сухие серии относятся ко всей команде. Послематчевые буллиты не прерывают их. Технический результат прерывает серию и не участвует в рекордах отдельных матчей.</p>
      <p>${stage!=='regular'?'Сухие серии считаем по полным матчам. В архиве нет полной хронологии голов для подсчёта минут.':'Сухое время считаем между голами соперника с учётом овертайма, от начала и до конца доступного отрезка. Игра без хронологии прерывает отсчёт. До 2018/19 за победу в основное время давали три очка, затем два.'}</p>
      ${stage==='total'?'<p>Турнирные очки клубов и серии с набранными очками доступны только в регулярном чемпионате. Среднюю посещаемость считаем по всем домашним играм обоих этапов.</p>':''}
      <p>В рекордах счёта используем итоговый результат. Для средней посещаемости нужно минимум ${stage==='playoffs'?'2 домашних матча':'10 домашних матчей'} с данными. Учитываем и текущий сезон.</p>
      <p>Выступления за разные клубы суммируем по ID игрока ВХЛ. Показываем пять лучших результатов и все равные пятому.</p></details>
    ${books.map((book,i)=>`<section data-book="${i}"><h2>${recordGroups[i]}</h2><div class="record-grid">${[...book].sort(([a],[b])=>order(a)-order(b)).map(card).join('')}</div></section>`).join('')}
  </article>`
  const filter=el<HTMLSelectElement>('#record-group')
  filter.onchange=()=>each('[data-book]',node=>node.hidden=!!filter.value&&node.dataset.book!==filter.value)
}
