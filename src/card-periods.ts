const periodNames:Record<string,string>={all:'Весь матч','1':'1-й период','2':'2-й период','3':'3-й период',ot:'Овертайм'}
// Column zero of each VHL row is goals. The other six columns are the
// comparison rows shared by the period and full-match cards.
const periodMetrics=['Броски','Броски в створ','Вбрасывания','Блокированные броски','Силовые приёмы','Штраф, мин']
const periodScoreKey=(key:string,w:CardDesign['words'])=>key==='all'&&w.homeShootout!==undefined?'Shootout':key+'0'
const periodLink=(game:string)=>'https://online.vhlru.ru/online/'+game+'.html'
function periodStart(s:Season,m:Meeting){
  const [hours,minutes]=(m.time?.match(/^\d{1,2}:\d{2}$/)?.[0]||'00:00').split(':').map(Number)
  return fixtureDay(s,m)*dayMs+((hours-3)*60+minutes)*60000
}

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
  return parsePeriodFeed(m,{teams:texts('.game__team-name'),score:texts('.game__score')[0]||'',
    status:texts('.game__status')[0]||'',events:texts('.game-event-item__right p'),tables})
}

function periodDefaults(design:CardDesign,s:Season,m:Meeting,report?:PeriodReport){
  const w=design.words
  const rows=report?.rows??{}
  const played='a' in m
  const extra=played?m.extra:report?.extra||''
  const splits=design.splits=['1','2','3']
  if(extra||rows.ot)splits.push('ot')
  design.period='all'
  const score=played?[m.a,m.b]:report?.score
  const complete=played||report?.final
  const closed=splits.filter(key=>rows[key])
  const total=(parts:string[],index:number,side:number)=>{
    if(!parts.length)return
    let sum=0
    for(const key of parts){
      let value=rows[key]?.[index]?.[side]
      if(value===undefined&&index===0&&played&&m.goals){
        const signed=(key==='ot'?4:+key)*(side?-1:1)
        value=m.goals.filter(g=>g[0]===signed).length
      }
      if(value===undefined)return
      sum+=value
    }
    return sum
  }
  const matchParts=complete?splits:closed
  Object.assign(w,{home:m.home,away:m.away,title:'Статистика матча',competition:'ВХЛ  /  '+s.label,
    subtitle:'Регулярный чемпионат',extra:extra==='Б'?'По буллитам':extra==='ОТ'?'В овертайме':
      complete?'Итоговый счёт':closed.includes('ot')?'После овертайма':
      closed.length?'После '+closed.length+' '+(closed.length===1?'периода':'периодов'):'',
    note:'По данным ВХЛ'})
  for(const key of [...splits,'all']){
    const all=key==='all'
    if(!all){
      w['title'+key]=periodNames[key]
      w['extra'+key]='Общий счёт'
    }
    const through=all?matchParts:splits.slice(0,splits.indexOf(key)+1)
    for(const [side,index] of [['home',0],['away',1]] as const){
      // Only the scoreboard is cumulative. A shootout changes the final
      // result but never the score at the end of regulation or overtime.
      let goals=total(through,0,index)
      if(all)goals=score?.[index]??rows.all?.[0]?.[index]??goals
      else if(score&&(key==='3'||key==='ot')){
        const tied=extra==='Б'||(key==='3'&&extra==='ОТ')
        goals=tied?Math.min(...score):score[index]
      }
      w[side+(all&&extra==='Б'?'Shootout':key+'0')]=String(goals??'—')
      periodMetrics.forEach((name,n)=>{
        const i=n+1
        w['stat'+i]=name
        const value=rows[key]?.[i]?.[index]??(all?total(matchParts,i,index):undefined)
        w[side+key+i]=String(value??'—')
      })
    }
  }
  return design
}

function drawPeriods(c:CardSurface,design:CardDesign,logos:Map<string,HTMLImageElement>){
  const {words:w,boxes:[box],theme,club}=design
  const {targets,type,rect,hit,ring}=publication(c,design,logos,undefined,true)
  const colors=clubColors(club,logos.get(club))
  const ice=theme==='ice',pulse=theme==='pulse',night=theme==='aurora'
  const ink=ice?colors.ink:iceWhite,accent=ice?colors.strong:colors.glint,sub=ice?colors.muted:colors.pale
  const line=ice?colors.line:colors.ash+'40'
  const key=design.period!,suffix=key==='all'?'':key
  const scoreKey=periodScoreKey(key,w)
  type('title'+suffix,400,54,pulse?33:30,705,ink,pulse?0:820,'center',pulse)
  type('subtitle',400,93,13,580,sub,540)
  for(const [side,x] of [['home',155],['away',645]] as const){
    if(night)ring(x,202,81,line,2)
    cardCrest(c,logos,box[side],x,202,night?127:145,!ice)
    hit(side,x-81,122,162,158)
    type(side,x,301,21,278,ink,800,'center',pulse)
  }
  type('date',400,152,16,198,sub,640)
  type('home'+scoreKey,374,221,68,93,ink,0,'right')
  type('away'+scoreKey,426,221,68,93,ink,0,'left')
  for(const y of [204,237])rect(393,y-7,14,14,accent,7)
  type('extra'+suffix,400,291,14,194,accent,680)
  periodMetrics.forEach((_,n)=>{
    const i=n+1,y=390+n*93
    const a=w['home'+key+i],b=w['away'+key+i]
    const numeric=!!a.trim()&&!!b.trim()&&Number.isFinite(+a + +b)&&Math.min(+a,+b)>=0
    const winner=numeric&&+a!==+b?((i===6?+a<+b:+a>+b)?'home':'away'):''
    if(pulse&&i%2)rect(0,y-43,800,93,colors.ash+'13')
    type('stat'+i,400,y,19,432,sub,600)
    for(const [side,x] of [['home',92],['away',708]] as const){
      const better=winner===side
      if(better)rect(x-43,y-25,86,50,ice?colors.chip:colors.glint+'24',pulse?2:11)
      type(side+key+i,x,y,27,73,better?accent:ink,better?840:660)
    }
    if(numeric&&+a + +b>0){
      const split=422*+a/(+a + +b)
      rect(189,y+27,422,5,line,2)
      if(winner==='home')rect(189,y+27,split,5,accent,2)
      if(winner==='away')rect(189+split,y+27,422-split,5,accent,2)
    }
  })
  rect(48,932,704,1,line)
  type('brand',48,965,14,230,accent,740,'left')
  type('competition',385,965,12,175,sub,550)
  type('note',752,965,13,274,sub,540,'right')
  return targets
}
