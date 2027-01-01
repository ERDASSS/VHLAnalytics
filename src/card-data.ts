const cardModes={home:'Домашняя серия',away:'Выездная серия',stats:'Статистика',periods:'По периодам',poster:'Афиша',info:'Информация',
  standings:'Таблица',attendance:'Посещаемость',results:'Итоги дня',fixtures:'Игры дня'}
type CardMode=keyof typeof cardModes
const cardThemes={ice:'Лёд',aurora:'Сияние',pulse:'Импульс'}
type CardTheme=keyof typeof cardThemes
function publicationTheme(value?:string):CardTheme|undefined{
  if(value&&Object.hasOwn(cardThemes,value))return value as CardTheme
  if(value==='ticket')return 'ice'
  if(value==='night')return 'aurora'
  if(value==='pass')return 'pulse'
}
type CardGroup={games:Meeting[],past:boolean,id:string,label:string}
type CardBox={id:string,home:string,away:string,time:string,date:string,weekday:string}
type CardDesign={
  club:string
  channel?:CardChannel
  post?:LeaguePost
  theme:CardTheme
  info?:InfoTemplate
  period?:string
  splits?:string[]
  words:Record<string,string>
  boxes:CardBox[]
  chance:number|null
  image:string
  outsideStats?:boolean
  showForm:boolean
}
const cardIsSeries=(mode:CardMode)=>mode==='home'||mode==='away'
function cardSeasonLabel(label:string,prefix:'Сезон'|'ВХЛ'='Сезон'){
  const years=label.replace(/^(\d{4})\/(\d{2})$/,(value,start,end)=>
    String(+start+1).endsWith(end)?start+'/'+(+start+1):value)
  return prefix+' '+(prefix==='ВХЛ'?years.replace('/','-'):years)
}
const cardsHref=(t?:Team,mode='home',id='',s=season)=>
  `#cards/${s.id}/${t?.code||''}/${mode}${id?'/'+id:''}`
const cardGames=(s:Season,t:Team)=>[...s.matches,...s.upcoming,...outsideGames(s)]
  .filter(m=>m.home===t.name||m.away===t.name)
  .sort((a,b)=>fixtureDay(s,a)-fixtureDay(s,b))

function cardGroups(s:Season,t:Team,mode:CardMode):CardGroup[] {
  const groups:Meeting[][]=[]
  const series=cardIsSeries(mode)
  for(const m of cardGames(s,t)){
    if(mode==='periods'&&(m.tournament||!m.game||'technical' in m&&m.technical))continue
    const last=groups.at(-1)?.at(-1)
    // Keep already played games in a running series. Split long breaks even
    // when the next fixture is at the same rink (e.g. over New Year).
    if(!series||!last||last.tournament!==m.tournament||(last.home===t.name)!==(m.home===t.name)||fixtureDay(s,m)-fixtureDay(s,last)>=8)
      groups.push([m])
    else groups.at(-1)!.push(m)
  }
  return groups.filter(([m])=>!series||(m.home===t.name)===(mode==='home')).map(games=>{
    const first=games[0],last=games.at(-1)!
    const label=(first.tournament?'Вне ВХЛ · ':'')+(series
      ?first.day+(games.length>1?' – '+last.day:'')+' · '+gameCount(games.length)
      :first.day+' · '+first.home+' — '+first.away)
    return {games,id:fixtureKey(t,first),past:games.every(m=>'a' in m),label}
  }).sort((a,b)=>Number(a.past)-Number(b.past)||
    (a.past?-1:1)*(fixtureDay(s,a.games[0])-fixtureDay(s,b.games[0])))
}
function cardBox(s:Season,t:Team,m:Meeting,offset:number):CardBox {
  const start=m.time?.match(/^([01]?\d|2[0-3]):([0-5]\d)$/)
  const hour=start?Number(start[1])+offset:0
  const d=new Date((fixtureDay(s,m)+Math.floor(hour/24))*dayMs)
  const date=d.getUTCDate()+' '+calendarMonths[d.getUTCMonth()]
  const weekday=['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'][d.getUTCDay()]
  const time=start?String(hour%24).padStart(2,'0')+':'+start[2]:'—'
  return {id:fixtureKey(t,m),home:m.home,away:m.away,time,date,weekday}
}
const cardStats=['Место в таблице','Игр','Очков','Побед','Заброшено шайб','Пропущено шайб']
function betterStat(words:CardDesign['words'],i:number){
  // Games played show the sample size, not an advantage.
  if(i===1)return null
  const [a,b]=['home','away'].map(side=>words[side+i].trim().replace(',','.'))
  if(!a||!b||!Number.isFinite(+a)||!Number.isFinite(+b)||+a===+b)return null
  if(i===0&&Math.min(+a,+b)<1)return null
  return ((i===0||i===5)?+a<+b:+a>+b)?'home':'away'
}
function cardDefaults(s:Season,t:Team,mode:CardMode,group:CardGroup,offset:number):CardDesign {
  const boxes=group.games.map(m=>cardBox(s,t,m,offset))
  const brand='Хоккейная Югра'
  const words:Record<string,string>={brand}
  const design:CardDesign={boxes,words,chance:null,image:'',showForm:false,club:t.name,theme:'ice'}
  if(cardIsSeries(mode)){
    words.title=mode==='home'?'Домашняя':'Выездная'
    words.accent='серия'
    words.zone=offset?'Время ЕКБ':'Время МСК'
    words.competition=group.games[0].tournament||cardSeasonLabel(s.label,'ВХЛ')
    words.versus='VS'
    return design
  }
  const m=group.games[0]
  if(mode==='periods')return periodDefaults(design,s,m,'a' in m?m.periods:undefined)
  const [home,away]=[m.home,m.away].map(name=>s.teams.find(a=>a.name===name))
  const city=m.tournament||(m.home==='Югра'?'Арена Югра':home?.city||m.home)
  Object.assign(words,{
    title:mode==='stats'?'Предматчевая статистика':'День матча',
    competition:cardSeasonLabel(s.label,mode==='poster'||m.tournament?'Сезон':'ВХЛ'), home:m.home, away:m.away,
    place:city, zone:offset?'ЕКБ':'МСК', versus:'VS'
  })
  if(mode==='poster')return design
  const previous=m.tournament||'a' in m?s.matches.filter(g=>fixtureDay(s,g)<fixtureDay(s,m)):s.matches
  if(!home||!away||m.tournament&&!previous.length){
    design.outsideStats=true
    Object.assign(words,{subtitle:'Матчи вне ВХЛ',odds:'Вероятность победы',note:'По играм вне ВХЛ',
      waiting:'Нет прогноза ВХЛ',form:'Последние матчи вне ВХЛ'})
    cardStats.forEach((label,i)=>words['stat'+i]=label)
    for(const side of ['home','away'] as const){
      const team=m[side]
      const recent=outsideGames(s).filter((g):g is Game=>'a' in g&&(g.home===team||g.away===team)&&fixtureDay(s,g)<fixtureDay(s,m))
        .sort((a,b)=>fixtureDay(s,b)-fixtureDay(s,a))
      const goals=(forTeam:boolean)=>recent.reduce((n,g)=>n+((g.home===team)===forTeam?g.a:g.b),0)
      const values=['—',recent.length,'—',recent.filter(g=>g.a!==g.b&&winner(g)===team).length,goals(true),goals(false)]
      values.forEach((v,i)=>words[side+i]=recent.length?String(v):'—')
      for(let i=0;i<3;i++){
        const g=recent[i],home=g?.home===team
        words[side+'Form'+i]=g?(home?g.away:g.home)+'  '+finalScore(g,home)+g.extra:'—'
      }
    }
    return design
  }
  // Use only league games before the selected date, even for an outside fixture.
  const played='a' in m||!!m.tournament
  const elo=seasonElo({...s,matches:previous})
  if(elo.ready(m)) design.chance=Math.round(elo.probability(m)*100)
  Object.assign(words,{subtitle:m.tournament?'По матчам регулярного чемпионата ВХЛ':'Регулярный чемпионат',odds:'Вероятность победы',note:'Elo · с учётом ОТ и буллитов',
    waiting:'После 10 игр каждой команды',form:'Последние 3 матча'})
  cardStats.forEach((label,i)=>words['stat'+i]=label)
  for(const [side,team] of [['home',home],['away',away]] as const) {
    const recent=previous.filter(g=>g.home===team.name||g.away===team.name)
    const stats=metrics(team,'all')
    const values=played?[
      team.ranks[s.days.indexOf(previous[0]?.day)]??'—', recent.length,
      recent.reduce((n,g)=>n+earned(s,team.name,g),0),recent.filter(g=>won(team,g)).length,
      recent.reduce((n,g)=>n+(g.home===team.name?g.a:g.b),0),
      recent.reduce((n,g)=>n+(g.home===team.name?g.b:g.a),0)
    ]:[stats.rank||'—',stats.games,stats.points,stats.wins,stats.gf,stats.ga]
    values.forEach((v,i)=>words[side+i]=String(v))
    const form=played?recent:allGames(s).filter(g=>g.home===team.name||g.away===team.name)
    for(let i=0;i<3;i++){
      const g=form[i], atHome=g?.home===team.name
      words[side+'Form'+i]=g?(atHome?g.away:g.home)+'  '+finalScore(g,atHome)+g.extra:'—'
    }
  }
  return design
}

// Save only differences from the live data. A custom headline must not
// freeze a match time, the table or the probabilities on the next refresh.
type CardPatch={
  theme?:CardTheme
  words?:Record<string,string>
  chance?:number|null
  image?:string
  showForm?:boolean
  order?:string[]
  boxes?:Record<string,Partial<CardBox>>
}
function cardChanges(base:CardDesign,design:CardDesign,calendar:CardBox[]):CardPatch {
  const patch:CardPatch={}
  if(design.theme!==base.theme)patch.theme=design.theme
  const changed=Object.entries(design.words).filter(([k,v])=>v!==base.words[k])
  if(changed.length)patch.words=Object.fromEntries(changed)
  if(design.chance!==base.chance)patch.chance=design.chance
  if(design.image!==base.image)patch.image=design.image
  if(design.showForm)patch.showForm=true
  // Keep the original schedule on an edited notice even when the calendar updates.
  if(design.info==='reschedule'&&patch.words){
    for(const key of ['beforeDate','beforeTime','zone'])patch.words[key]=design.words[key]
  }
  const ids=design.boxes.map(b=>b.id)
  if(ids.join('|')!==base.boxes.map(b=>b.id).join('|'))patch.order=ids
  for(const b of design.boxes){
    const original=calendar.find(v=>v.id===b.id)
    const fields=Object.entries(b).filter(([k,v])=>v!==original?.[k as keyof CardBox])
    if(fields.length)(patch.boxes??={})[b.id]=Object.fromEntries(fields)
  }
  return patch
}
function applyCardChanges(base:CardDesign,patch:CardPatch,calendar:CardBox[]):CardDesign {
  const copy=structuredClone(base)
  const theme=publicationTheme(patch.theme)
  if(theme)copy.theme=theme
  for(const key of Object.keys(copy.words)){
    const value=patch.words?.[key]
    if(key==='title'&&value==='Перед матчем'&&copy.words.subtitle)continue
    if(key==='competition'&&copy.words.competition.startsWith('ВХЛ ')){
      const old=value?.trim().match(/^ВХЛ\s*\/?\s*(\d{2}|\d{4})\/(\d{2})$/i)
      const [start,end]=copy.words.competition.slice(4).split('-')
      if(old&&start.endsWith(old[1])&&end?.endsWith(old[2]))continue
    }
    if(typeof value==='string')copy.words[key]=value
  }
  if(copy.post&&isCardTable(copy.post.mode)&&!postRanges(copy).some(([key])=>key===copy.words.range)){
    // Older drafts used numeric offsets instead of the two qualification groups.
    const old=copy.words.range
    copy.words.range=hasZoneBands(copy)&&/^\d+$/.test(old)?old==='0'?'zone':'outside':'full'
  }
  if(patch.chance===null||typeof patch.chance==='number'&&patch.chance>=0&&patch.chance<=100)
    copy.chance=patch.chance
  if(patch.image===''||patch.image==='arena.png'||patch.image==='none'||/^data:image\/(jpeg|webp);base64,/.test(patch.image||''))copy.image=patch.image!
  copy.showForm=patch.showForm===true
  const ids=patch.order??base.boxes.map(b=>b.id)
  const result=ids.flatMap(id=>{
    const original=calendar.find(b=>b.id===id)
    const fields=patch.boxes?.[id]
    if(!original&&!fields?.id)return []
    return [{...original,...fields,id} as CardBox]
  })
  if(result.length)copy.boxes=result
  return copy
}
