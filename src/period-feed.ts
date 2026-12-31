// The build and the live editor parse the same event summaries. VHL posts
// newest first, including a separate cumulative report after two periods.
type FeedGoal={time:string,score:string,kind:string,players:string[]}
type ScoringPlay={goal:Goal,players:string[]}
type PeriodPair=[number,number]
type PeriodRow=(PeriodPair|null)[]
type PeriodReport={
  final:boolean, extra:string, score?:PeriodPair, scoring?:ScoringPlay[], shootout?:string, rows:Record<string,PeriodRow>
}
type PeriodFeed={scoring?:FeedGoal[],teams:string[],status:string,score:string,events:string[],tables:{tab:string,cells:string[][]}[]}

function parsePeriodFeed(m:Meeting,feed:PeriodFeed):PeriodReport|undefined{
  const names:Record<string,string>={'Металлург Нк':'Металлург','ХК Кристалл С':'Кристалл','Сокол Кр':'Сокол',
    'Кристалл С':'Кристалл','Буран Вр':'Буран','Химик Вс':'Химик','Нефтяник Ал':'Нефтяник','Динамо-Алтай Б':'Динамо-Алтай'}
  const clean=(text:string)=>(names[text.trim()]||text).toLowerCase().replaceAll('ё','е').replace(/[\s«»"\-–—]/g,'')
  if(!feed.teams.length)return
  if(clean(feed.teams[0])!==clean(m.home)||clean(feed.teams[1]||'')!==clean(m.away))
    throw Error('В трансляции другие команды')
  const board=feed.score.replace(/\s/g,'').match(/^(\d+):(\d+)(ОТ|Б)?$/i)
  const final=/матч заверш[её]н/i.test(feed.status)
  if(final&&'a' in m&&board&&(+board[1]!==m.a||+board[2]!==m.b))
    throw Error('Счёт ВХЛ расходится с календарём')
  const extra=('a' in m?m.extra:board?.[3]?.toUpperCase())||''
  const rows:PeriodReport['rows']={}
  const labels=['голы','броски','броски в створ','вбрасывания','блокированные броски','силовые приемы','штраф']
  for(const raw of feed.events){
    const text=raw.toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ').trim()
    const header=text.match(/^статистика (?:([123])(?:-го)? периода|(овертайма)|(матча))\s*:\s*/)
    if(!header)continue
    const key=header[1]||(header[2]?'ot':'all')
    if(rows[key]||key==='all'&&!final)continue
    const values:PeriodRow=labels.map(()=>null)
    for(const entry of text.slice(header[0].length).split(';')){
      const pair=entry.trim().match(/^([^:]+):\s*(\d+)\s*[-–—:]\s*(\d+)\s*\.?$/)
      if(!pair)continue
      const i=labels.indexOf(pair[1].trim())
      if(i>=0)values[i]=[+pair[2],+pair[3]]
    }
    if(values.some(Boolean))rows[key]=values
  }
  // Officials may correct a block or penalty after a period summary is posted.
  // The final team tables include these changes. Attempts (Броски) are only
  // in the commentary. Before the final horn a table can still be in progress.
  if(final)for(const {tab,cells} of feed.tables){
    const part=tab.match(/^stats-teams-(?:match|period-([1-4]))$/)
    if(!part||cells.length!==3)continue
    const key=part[1]==='4'?'ot':part[1]||'all'
    const [header,home,away]=cells
    const team=header.indexOf('Команда')
    if(team<0||clean(home[team]||'')!==clean(m.home)||clean(away[team]||'')!==clean(m.away))continue
    const columns=['Ш','','БВ','ВВбр','БлБ','СПр','Штр']
    for(const [i,label] of columns.entries()){
      if(!label)continue
      const col=header.indexOf(label)
      if(col<0||!/^\d*$/.test(home[col])||!/^\d*$/.test(away[col]))continue
      // VHL renders zeroes as empty cells. A missing column is not a zero.
      if(!home[col]&&!away[col]&&!rows[key]?.[i])continue
      const row=rows[key]??=labels.map(()=>null)
      row[i]=[+home[col],+away[col]]
    }
  }
  // The shootout decider changes the score, not the number of goals in play.
  const score:PeriodPair|undefined=final&&board?[+board[1],+board[2]]:undefined
  const plays=score&&feed.scoring?parseScoring(feed.scoring,score,extra):undefined
  if(!Object.keys(rows).length&&!plays)return
  return {final,extra,score,rows,...plays}
}

// Read only a complete sequence of single-goal changes ending at the verified final score.
function parseScoring(events:FeedGoal[],score:PeriodPair,extra:string){
  const kinds:Record<string,Goal[2]>={РАВ:'eq',БОЛ:'pp',МЕН:'sh',БУЛ:'ps'}
  let a=0,b=0,last=0,shootout:string|undefined
  const scoring:ScoringPlay[]=[]
  for(const item of [...events].reverse()){
    const pair=item.score.replace(/\s/g,'').match(/^(\d+)[-:–](\d+)$/)
    const clock=item.time.match(/^(\d{1,3}):([0-5]\d)$/)
    if(!pair||!clock)return
    const home=+pair[1]===a+1&&+pair[2]===b
    if(!home&&!(+pair[1]===a&&+pair[2]===b+1))return
    const time=60*Number(clock[1])+Number(clock[2])
    if(time<last)return
    last=time
    const players=item.players.map(name=>name.replace(/^\d+\.\s*/,'').trim()).filter(Boolean).slice(0,3)
    const kind=kinds[item.kind]??'other'
    if(extra==='Б'&&time>=3900&&kind==='ps'&&a===b){
      if(+pair[1]!==score[0]||+pair[2]!==score[1])return
      shootout=players[0]
      break
    }
    const period=Math.min(4,Math.floor(time/1200)+1)
    if(period===4&&(extra!=='ОТ'||a!==b))return
    scoring.push({goal:[home?period:-period,time,kind],players})
    if(home)a++
    else b++
  }
  if(extra==='Б'){
    if(a!==b)return
    if(score[0]>score[1])a++
    else b++
  }
  if(a!==score[0]||b!==score[1]||(extra==='ОТ')!==scoring.some(s=>Math.abs(s.goal[0])===4))return
  return {scoring,shootout}
}

const periodNames:Record<string,string>={all:'Весь матч','1':'1-й период','2':'2-й период','3':'3-й период',ot:'Овертайм'}
// Column zero of each VHL row is goals. The other six columns are the
// comparison rows shared by the period and full-match cards.
const periodMetrics=['Броски','Броски в створ','Вбрасывания','Блокированные броски','Силовые приёмы','Штраф, мин']
const periodLink=(game:string)=>'https://online.vhlru.ru/online/'+game+'.html'
async function requestPeriods(m:Meeting){
  if(!m.game||!/^\d+$/.test(m.game))throw Error('Нет номера матча')
  const response=await fetch(periodLink(m.game),{cache:'no-store',credentials:'omit',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)})
  if(!response.ok)throw Error('HTTP '+response.status)
  // The fragment stays inert. No markup or resources from it are inserted into the page.
  const template=document.createElement('template')
  template.innerHTML=await response.text()
  const texts=(selector:string)=>Array.from(template.content.querySelectorAll(selector),n=>n.textContent||'')
  const tables=Array.from(template.content.querySelectorAll('.game-stats-teams__table'),table=>({
    tab:table.closest('[data-tab]')?.getAttribute('data-tab')||'',
    cells:Array.from(table.querySelectorAll('tr'),row=>Array.from(row.children,c=>c.textContent?.trim()||''))
  }))
  const scoring=Array.from(template.content.querySelectorAll('.game-event-item--go'),item=>{
    const text=(css:string)=>item.querySelector(css)?.textContent?.trim()||''
    return {time:text('time'),score:text('.game-event-item__score-re__num'),kind:text('.game-event-item__score-status'),
      players:Array.from(item.querySelectorAll('.game-event-item__right a'),a=>a.textContent?.trim()||'')}
  })
  return parsePeriodFeed(m,{scoring,teams:texts('.game__team-name'),score:texts('.game__score')[0]||'',
    status:texts('.game__status')[0]||'',events:texts('.game-event-item__right p'),tables})
}
