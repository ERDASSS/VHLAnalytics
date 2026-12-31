// The build and the live editor parse the same event summaries. VHL posts
// newest first, including a separate cumulative report after two periods.
type PeriodPair=[number,number]
type PeriodRow=(PeriodPair|null)[]
type PeriodReport={
  final:boolean, extra:string, score?:PeriodPair, rows:Record<string,PeriodRow>
}
type PeriodFeed={teams:string[],status:string,score:string,events:string[]}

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
  if(!Object.keys(rows).length)return
  // The shootout decider changes the score, not the number of goals in play.
  const score:PeriodPair|undefined=final&&board?[+board[1],+board[2]]:undefined
  return {final,extra,score,rows}
}
