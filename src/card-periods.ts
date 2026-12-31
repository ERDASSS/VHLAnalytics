const periodNames:Record<string,string>={all:'Весь матч','1':'1-й период','2':'2-й период','3':'3-й период',ot:'Овертайм'}
const periodMetrics=['Голы','Броски','Броски в створ','Вбрасывания','Блокированные броски','Силовые приёмы','Штраф, мин']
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
  const total=(index:number,side:number)=>{
    const parts=complete?splits:closed
    if(!parts.length||parts.some(key=>rows[key]?.[index]==null))return
    return parts.reduce((sum,key)=>sum+rows[key][index]![side],0)
  }
  Object.assign(w,{home:m.home,away:m.away,title:'Статистика по периодам',competition:'ВХЛ  /  '+s.label,
    subtitle:'Регулярный чемпионат',extra:extra==='Б'?'По буллитам':extra==='ОТ'?'В овертайме':
      !complete&&closed.length?'После '+closed.length+' '+(closed.length===1?'периода':'периодов'):'',
    note:extra==='Б'?'Голы без учёта буллитов':'По данным ВХЛ'})
  for(const key of [...splits,'all']){
    w['label'+key]=key==='all'?'Итого':key==='ot'?'ОТ':key+' пер.'
    if(key!=='all')w['title'+key]=periodNames[key]
    periodMetrics.forEach((name,i)=>{
      w['stat'+i]=name
      for(const [side,index] of [['home',0],['away',1]] as const){
        let value:number|undefined=rows[key]?.[i]?.[index]
        if(i===0&&played&&m.goals&&key!=='all'){
          const signed=(key==='ot'?4:+key)*(index?-1:1)
          value??=m.goals.filter(g=>g[0]===signed).length
        }
        if(key==='all'){
          value??=total(i,index)
          if(i===0&&score)value=score[index]-(extra==='Б'&&score[index]>score[1-index]?1:0)
        }
        w[side+key+i]=String(value??'—')
      }
    })
  }
  if(extra==='Б'&&score){
    w.homeShootout=String(score[0])
    w.awayShootout=String(score[1])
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
  const key=design.period!,all=key==='all'
  const scoreKey=all&&w.homeShootout?'Shootout':key+'0'
  const title=all?'title':'title'+key
  type(title,400,54,pulse?33:30,705,ink,pulse?0:820,'center',pulse)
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
  if(all)type('extra',400,291,14,194,accent,680)
  if(all){
    const keys=[...design.splits!,'all']
    const width=484/keys.length
    const centre=(n:number)=>268+width*(n+.5)
    rect(268+(keys.length-1)*width,350,width,557,ice?colors.chip:colors.glint+'18',pulse?0:15)
    keys.forEach((part,i)=>type('label'+part,centre(i),382,14,width-14,part==='all'?accent:sub,720,'center',pulse))
    const rowHeight=70
    periodMetrics.forEach((_,i)=>{
      const y=451+i*rowHeight
      if(pulse&&i%2===0)rect(0,y-rowHeight/2,800,rowHeight,colors.ash+'11')
      if(!pulse)rect(48,y-rowHeight/2,704,1,line)
      type('stat'+i,48,y,16,208,ink,640,'left')
      keys.forEach((part,j)=>{
        const x=centre(j)
        const a=w['home'+part+i],b=w['away'+part+i]
        const equal=!a.trim()||!b.trim()||!Number.isFinite(+a)||!Number.isFinite(+b)||+a===+b
        const winner=equal?'':((i===6?+a<+b:+a>+b)?'home':'away')
        for(const side of ['home','away'] as const){
          const home=side==='home',better=winner===side
          type(side+part+i,x+(home?-8:8),y,part==='all'?20:18,width/2-13,
            better?accent:ink,better?850:560,home?'right':'left')
        }
        cardText(c,':',x,y,11,7,sub,600)
      })
    })
  }else{
    periodMetrics.slice(1).forEach((_,n)=>{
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
  }
  rect(48,932,704,1,line)
  type('brand',48,965,14,230,accent,740,'left')
  type('competition',385,965,12,175,sub,550)
  type('note',752,965,13,274,sub,540,'right')
  return targets
}
