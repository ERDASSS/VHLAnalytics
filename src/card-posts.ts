type PostMode='standings'|'attendance'|'results'|'fixtures'
type PostRow={id:string,home:string,away?:string,sort?:number[]}
type LeaguePost={mode:PostMode,rows:PostRow[],columns:string[],venue?:Venue}
const isLeaguePost=(mode:CardMode):mode is PostMode=>
  mode==='standings'||mode==='attendance'||mode==='results'||mode==='fixtures'
const isCardTable=(mode:CardMode)=>mode==='standings'||mode==='attendance'
const postDate=(s:Season,g:Meeting)=>new Date(fixtureDay(s,g)*dayMs).toISOString().slice(0,10)
const postDay=(s:Season,g:Meeting)=>g.day+' '+postDate(s,g).slice(0,4)
function postGroups(s:Season,mode:PostMode):CardGroup[]{
  const option=(id:string,label:string,games:Meeting[]=[],past=false)=>({id,label,games,past})
  if(mode==='standings')return [option('all','Общая таблица'),option('home','Дома'),option('away','В гостях')]
  if(mode==='attendance'){
    const games=s.matches.filter(g=>!g.technical)
    const months=[...new Set(games.map(g=>postDate(s,g).slice(0,7)))].sort().reverse()
    const groups=[option('season','Регулярный чемпионат',games)]
    if(s.playoffs?.matches.length)groups.push(option('playoffs','Плей-офф',s.playoffs.matches.filter(g=>!g.technical)))
    return groups.concat(months.map(month=>option(month,monthName(month)+' '+month.slice(0,4),
      games.filter(g=>postDate(s,g).startsWith(month)))))
  }
  const done=mode==='results'
  const byDay=new Map<string,CardGroup>()
  const collect=(games:Meeting[],suffix='',stage='')=>{
    for(const g of games){
      const id=postDate(s,g)+suffix
      if(!byDay.has(id))byDay.set(id,option(id,postDay(s,g)+stage,[],done))
      byDay.get(id)!.games.push(g)
    }
  }
  collect(done?s.matches:s.upcoming)
  if(s.playoffs)collect(done?s.playoffs.matches:s.playoffs.upcoming??[],'-po',' · Плей-офф')
  collect(outsideGames(s).filter(g=>('a' in g)===done),'-ext',' · Вне ВХЛ')
  const groups=[...byDay.values()].sort((a,b)=>a.id.localeCompare(b.id))
  for(const g of groups){
    g.games.sort((a,b)=>(a.time||'99').localeCompare(b.time||'99'))
    g.label+=' · '+gameCount(g.games.length)
  }
  return done?groups.reverse():groups
}

function postDefaults(s:Season,t:Team,mode:PostMode,group:CardGroup,offset:number):CardDesign{
  const w:Record<string,string>={title:cardModes[mode],brand:'Хоккейная Югра',competition:cardSeasonLabel(s.label,'ВХЛ'),
    subtitle:group.label,date:s.matches.length?postDay(s,s.matches[0]):s.label,note:'По данным ВХЛ',range:'full',sort:'0'}
  const post:LeaguePost={mode,rows:[],columns:[]}
  const design:CardDesign={club:t.name,theme:'ice',words:w,boxes:[],chance:null,image:'',showForm:false,post}
  function add(row:PostRow,values:string[]){
    post.rows.push(row)
    values.forEach((value,i)=>w[row.id+'c'+i]=value)
  }
  if(mode==='standings'){
    const venue=group.id as Venue
    post.venue=venue
    w.title='Турнирная таблица'
    w.subtitle='Регулярный чемпионат'+(venue==='all'?'':' · '+group.label.toLowerCase())
    w.note='И — игры   В — победы   П — поражения   О — очки'
    w.playoff=venue==='all'?'Зона плей-офф':'Места 1–16'
    w.outside=venue==='all'?'Вне зоны плей-офф':'С 17-го места'
    w.shortNote='И — игры     О — очки'
    post.columns=['Клуб','И','В','П','Шайбы','О']
    for(const team of [...s.teams].sort((a,b)=>a[venue].rank-b[venue].rank)){
      const stats=metrics(team,venue)
      const {rank,games,wins,gf,ga,points}=stats
      const id='r'+team.code
      w[id+'rank']=rank?String(rank):'—'
      add({id,home:team.name},[team.name,String(games),String(wins),String(games-wins),gf+' : '+ga,String(points)])
    }
  }else if(mode==='attendance'){
    w.title='Посещаемость'
    w.subtitle=group.label+' · домашние матчи'
    w.note='И — игры с данными о зрителях'
    w.playoff='Зона плей-офф'
    w.outside='Вне зоны плей-офф'
    const games=group.games as Game[]
    w.date=games.length?postDay(s,games.reduce((a,b)=>fixtureDay(s,a)>fixtureDay(s,b)?a:b)):s.label
    post.columns=['Клуб','И','Всего','Заполн.','В среднем']
    for(const team of s.teams){
      const stats=crowdStats(games.filter(g=>g.home===team.name))
      if(!stats.count)continue
      const fill=arenaStats(arenaGames(stats.known)).fill
      add({id:'r'+team.code,home:team.name,sort:[stats.avg,stats.total,Number.isFinite(fill)?fill:-1]},
        [team.name,String(stats.count),crowdNumber(stats.total),arenaPercent(fill),crowdNumber(stats.avg)])
    }
  }else{
    const done=mode==='results'
    const first=group.games[0]
    w.date=postDay(s,first)
    w.subtitle=first.tournament?'Вне ВХЛ':group.id.endsWith('-po')?'Плей-офф':'Регулярный чемпионат'
    if(first.tournament){
      w.competition=cardSeasonLabel(s.label)
      if(group.games.every(g=>g.tournament===first.tournament))w.subtitle=first.tournament
    }
    w.note=done?'ОТ — овертайм    Б — буллиты':offset?'Время Екатеринбурга':'Время московское'
    if(!done){
      w.zonePlacement='footer'
      w.zone=offset?'ЕКБ':'МСК'
    }
    post.columns=['Хозяева','Гости',done?'Счёт':'Начало',done?'ОТ / Б':'Пометка']
    group.games.forEach((m,i)=>{
      const box=cardBox(s,t,m,offset)
      const nextDay=box.date.replace(/^0/,'')!==m.day.replace(/^0/,'')
      const id='g'+(m.game||i)
      w[id+'logo0']=m.home
      w[id+'logo1']=m.away
      add({id,home:m.home,away:m.away},
        [m.home,m.away,'a' in m?finalScore(m):box.time,'a' in m?m.extra:nextDay?'+1 день':''])
    })
  }
  post.columns.forEach((label,i)=>w['col'+i]=label)
  return design
}

const crowdOrders=['Средняя посещаемость','Всего зрителей','Заполняемость']
const crowdColumn=(w:CardDesign['words'])=>[4,2,3][Number(w.sort)]
const playoffPlaces=16
function hasCrowdZones(design:CardDesign){
  return design.post?.mode==='attendance'&&design.post.rows.length>playoffPlaces
}
function isVenueTable(post:LeaguePost){
  return post.mode==='standings'&&post.venue!=='all'
}
function hasZoneBands(design:CardDesign){
  return hasCrowdZones(design)||design.channel==='yugra'&&design.post?.mode==='standings'&&design.post.rows.length>playoffPlaces
}
function canSplitTable(design:CardDesign){
  const post=design.post
  return !!post&&isCardTable(post.mode)&&post.rows.length>playoffPlaces
}
function splitTable(design:CardDesign){
  return canSplitTable(design)&&design.words.range==='full'
}
function postRanges(design:CardDesign){
  const count=design.post!.rows.length
  const options=canSplitTable(design)
    ?[['full','Все клубы · две колонки'],['detail','Все клубы · подробно']]
    :[['full','Все клубы ('+count+')']]
  if(count>10)options.push(['top','Топ-10'])
  if(hasZoneBands(design)){
    const venue=isVenueTable(design.post!)
    options.push(['zone',venue?'Места 1–16':'Зона плей-офф · 1–16'],['outside',(venue?'Места ':'Вне плей-офф · ')+'17–'+count])
    return options
  }
  if(design.post!.mode==='attendance')return options
  if(count>15){
    // Two equal exports for 30 or 32 teams. Preserve a previously saved 15-team slice.
    const half=Math.ceil(count/2)
    options.push(['0','Места 1–'+half],[String(half),'Места '+(half+1)+'–'+count])
    const old=Number(design.words.range)
    if((old===15||old===30)&&old<count&&old!==half)options.push([String(old),'Места '+(old+1)+'–'+Math.min(count,old+15)])
  }
  return options
}
function attendanceValue(row:PostRow,w:CardDesign['words']){
  const metric=Number(w.sort),raw=row.sort![metric]
  const label=w[row.id+'c'+crowdColumn(w)]
  // Use the unrounded numbers from the protocols unless this field was edited.
  if(label===(metric===2?arenaPercent(raw):crowdNumber(raw)))return raw
  const value=label.replace(/\s/g,'').replace(',','.').replace(/%$/,'')
  return value&&Number.isFinite(+value)?+value:-1
}
function postRows(design:CardDesign){
  const {mode,rows}=design.post!,w=design.words
  if(!isCardTable(mode))return rows.map((r,i)=>({...r,rank:String(i+1),home:w[r.id+'logo0']||r.home,away:w[r.id+'logo1']||r.away}))
  const sorted=[...rows]
  if(mode==='attendance'){
    const values=new Map(rows.map(row=>[row,attendanceValue(row,w)]))
    sorted.sort((a,b)=>values.get(b)!-values.get(a)!||a.home.localeCompare(b.home,'ru'))
  }
  const start=Number(w.range)||0
  const ranked=sorted.map((row,i)=>({...row,rank:mode==='standings'?w[row.id+'rank']:String(i+1)}))
  if(w.range==='zone')return ranked.slice(0,playoffPlaces)
  if(w.range==='outside')return ranked.slice(playoffPlaces)
  if(w.range==='top')return ranked.slice(0,10)
  if(w.range==='full'||w.range==='detail'||start>=rows.length)return ranked
  const half=Math.ceil(rows.length/2)
  return ranked.slice(start,start+(start===0||start===half?half:15))
}
function postHeight(design:CardDesign,rows=postRows(design)){
  if(splitTable(design))return 800
  const bands=hasZoneBands(design)?(rows.length>playoffPlaces?2:1):0
  return Math.max(1000,268+bands*38+rows.length*(isCardTable(design.post!.mode)?46:88))
}

function drawLeaguePost(c:CardSurface,d:CardDesign,logos:Map<string,HTMLImageElement>){
  const {words:w,theme}=d,post=d.post!,mode=post.mode
  const rows=postRows(d),height=postHeight(d,rows)
  const league=d.channel==='league',table=isCardTable(mode),crowd=mode==='attendance'
  const fixtures=mode==='fixtures',inlineZone=fixtures&&w.zonePlacement==='inline'
  const timeCenter=400
  const light=theme==='ice',bold=theme==='pulse'
  const colors=channelPalette(d,logos.get('Югра'))
  const ink=light?colors.ink:iceWhite,muted=light?colors.muted:colors.pale
  const reverse=light?leagueWhite:leagueBlack
  const accent=light?colors.strong:colors.glint,line=light?'#08162628':'#ffffff32'
  const targets:CardTarget[]=[]
  function rect(x:number,y:number,width:number,h:number,color:string|CanvasGradient,radius=0){
    c.fillStyle=color
    c.beginPath()
    c.roundRect(x,y,width,h,radius)
    c.fill()
  }
  function text(key:string,x:number,y:number,size:number,width:number,color=ink,weight=670,align:CanvasTextAlign='center',upper=false){
    const value=w[key]||''
    // Fit by font size, keeping the typeface's original proportions in every cell.
    cardText(c,upper?value.toUpperCase():value,x,y,size,width,color,weight,0,align,'fit')
    targets.push({key,x:x-(align==='left'?0:align==='right'?width:width/2),y:y-size,width,height:size*2})
  }
  function yugraHeader(h:number){
    const g=c.createLinearGradient(0,0,800,h-3)
    g.addColorStop(0,bold?'#00324e':'#006341')
    g.addColorStop(1,bold?'#008760':'#002441')
    rect(0,0,800,h,g)
    c.save()
    c.scale(1,h/159)
    c.fillStyle='#ffffff0f'
    c.fill(new Path2D('M483 0H636L526 159H373Z M653 0H677L567 159H543Z'))
    c.restore()
  }
  if(splitTable(d)){
    // Both halves use the same baseline grid, even when the last rows on the right are empty.
    const paper=light||bold
    const rowInk=paper?colors.ink:league?leagueWhite:iceWhite
    const rowFill=paper?leagueWhite:league?'#343434':'#103d4a'
    const qualified=league?(paper?'#242424':leagueWhite):(paper?'#005d49':'#6ce9bc')
    const outside=league?(paper?'#d1d1d1':'#545454'):(paper?'#bed5df':'#365868')
    const caption=league?(light?'#505050':'#d7d7d7'):muted
    const radius=bold?0:7
    if(league){
      if(paper)rect(0,0,800,800,light?'#ebebeb':'#232323')
      else graphiteBackground(c,800)
    }else{
      rect(0,0,800,800,light?'#e6f0f3':bold?'#01283c':'#002733')
      yugraHeader(113)
    }
    const header=league?leagueHeader(c,logos,theme,19,8,97,113):{title:iceWhite,sub:'#b6f5e1'}
    const titleX=league?(light?147:128):24
    text('title',titleX,42,league?28:32,548-titleX,header.title,820,'left',bold)
    text('date',776,42,16,210,header.title,670,'right')
    text('subtitle',titleX+1,83,13,547-titleX,header.sub,560,'left')
    text('competition',776,83,12,210,header.sub,570,'right')
    const top=151,bottom=738
    const step=(bottom-top)/Math.max(playoffPlaces,rows.length-playoffPlaces)
    const main=crowd?crowdColumn(w):5
    const gamesX=crowd?255:287,metricX=crowd?321:338,metricWidth=crowd?81:48
    const divider=crowd?235:264
    const nameX=73,nameWidth=divider-nameX-8
    for(const [col,x] of [24,410].entries()){
      const left=col===0
      const group=left?rows.slice(0,playoffPlaces):rows.slice(playoffPlaces)
      const fill=left?qualified:outside
      const statInk=left?(paper?leagueWhite:league?'#343434':'#002d36'):rowInk
      cardText(c,'№',x+19,133,11,30,caption,680)
      text('col0',x+nameX,133,11,nameWidth,caption,700,'left',true)
      text('col1',x+gamesX,133,12,38,caption,750)
      text('col'+main,x+metricX,133,crowd?11:12,metricWidth,caption,750)
      group.forEach((r,j)=>{
        const y=top+step*(j+.5)
        const size=Math.min(step*.42,16)
        const active=!league&&r.home==='Югра'
        rect(x,y-step/2+2,366,step-4,active?'#00805c':rowFill,radius)
        if(active)rect(x+3,y-step/2+6,3,step-12,'#72ffce',1.5)
        rect(x+divider,y-step/2+2,366-divider,step-4,fill,radius)
        const rankInk=active?iceWhite:league?(paper?'#555555':'#c8c8c8'):paper?colors.muted:colors.pale
        if(crowd)cardText(c,r.rank,x+19,y,size*.86,31,rankInk,660)
        else text(r.id+'rank',x+19,y,size*.86,31,rankInk,660)
        cardCrest(c,logos,r.home,x+52,y,Math.min(28,step-7),active||!paper)
        targets.push({key:r.id+'c0',x:x+35,y:y-step/2,width:nameX-35,height:step})
        text(r.id+'c0',x+nameX,y-1,size*.94,nameWidth,active?iceWhite:rowInk,active?830:bold?775:700,'left')
        rect(x+(crowd?275:310),y-9,1,18,statInk+'35')
        text(r.id+'c1',x+gamesX,y,size*.87,38,statInk,560)
        text(r.id+'c'+main,x+metricX,y,crowd?size*.93:size,metricWidth,statInk,820)
      })
    }
    // With 30 teams the key fits under the right column. With 32 it moves into the footer.
    const keyInColumn=rows.length<=2*playoffPlaces-2
    const y=keyInColumn?bottom-step:768
    const x=keyInColumn?410:24
    if(bold)rect(x-1,y-10,20,20,leagueWhite,5)
    rect(x,y-9,18,18,qualified,4)
    text('playoff',x+26,y,12,130,ink,650,'left')
    rect(x+165,y-9,18,18,outside,4)
    text('outside',x+191,y,12,175,ink,650,'left')
    rect(24,746,752,1,league?(light?'#bebebe':'#555555'):line)
    if(keyInColumn){
      text('brand',24,772,14,320,ink,820,'left',true)
      text(crowd?'note':'shortNote',776,772,12,365,caption,620,'right')
    }else{
      text('brand',776,763,12,320,ink,820,'right',true)
      text(crowd?'note':'shortNote',776,784,10,345,caption,620,'right')
    }
    return targets
  }
  if(league){
    leagueBackground(c,theme,height)
    const header=leagueHeader(c,logos,theme,22,12,135,159)
    text('title',190,63,table?36:41,571,header.title,mode==='results'?0:820,'left',bold||mode==='results')
    text('subtitle',192,117,15,346,header.sub,620,'left')
    text('date',762,117,15,206,header.title,660,'right')
    if(bold)leagueStripes(c,0,152,800,8,'#aaaaaa')
  }else{
    rect(0,0,800,height,light?'#f8fcfb':bold?'#01283c':'#002b36')
    yugraHeader(159)
    text('brand',39,35,14,380,iceWhite,790,'left',true)
    text('date',761,35,15,292,'#9bffdc',730,'right')
    text('title',38,89,37,721,iceWhite,bold?0:840,'left',bold)
    text('subtitle',40,133,14,711,'#d7f0eb',580,'left')
  }
  if(table){
    const columns=crowd?[121,373,462,589,716]:[121,380,441,500,606,726]
    const widths=crowd?[221,43,112,112,118]:[224,48,48,48,136,68]
    const main=crowd?crowdColumn(w):5
    const top=211
    const band=hasZoneBands(d)?38:0
    const space=height-top-64-band*(rows.length>playoffPlaces?2:1)
    const step=Math.min(71,space/Math.max(1,rows.length))
    let y0=top+Math.max(0,(space-step*rows.length)/2)
    if(!rows.length)cardText(c,'Нет данных о посещаемости',400,503,24,687,muted)
    rect(26,top-1,748,1,line)
    cardText(c,'№',53,186,13,39,muted,690)
    columns.forEach((x,i)=>text('col'+i,x,186,13,widths[i],i===main?accent:muted,720,i?'center':'left',league&&!crowd))
    rows.forEach((r,j)=>{
      if(band&&(j===0||j===playoffPlaces)){
        const key=j===playoffPlaces||w.range==='outside'?'outside':'playoff'
        const qualified=key==='playoff'&&!league
        rect(22,y0+2,756,band-4,qualified?(light?'#def5eb':'#0b5149'):light?'#11111112':'#ffffff21',5)
        const labelColor=qualified?light?'#005e41':'#95ffcd':ink
        text(key,38,y0+band/2,13,league?710:560,labelColor,770,'left',true)
        if(!league&&!isVenueTable(post))cardText(c,key==='playoff'?'1–'+Math.min(16,rows.length):'17–'+post.rows.length,761,y0+band/2,12,120,labelColor,750,0,'right','fit')
        y0+=band
      }
      const y=y0+step/2,active=!league&&r.home==='Югра'
      y0+=step
      const bright=active?'#ffffff':ink,small=active?'#d4ffeb':muted
      const mark=league?reverse:active?'#92ffd2':accent
      const size=Math.min(step*.34,18)
      if(active){
        rect(22,y-step/2+1,756,step-2,'#006745',7)
        rect(22,y-step/2+6,5,step-12,'#50edaf',2)
      }else if(j%2===0)rect(22,y-step/2+1,756,step-2,light?'#09252909':'#ffffff0a',league?0:7)
      if(league)rect(columns[main]-widths[main]/2-3,y-step/2+2,widths[main]+6,step-4,ink,4)
      if(!crowd)text(r.id+'rank',53,y,size*.9,38,small,730)
      else cardText(c,r.rank,53,y,size*.9,38,small,730)
      cardCrest(c,logos,r.home,92,y,Math.min(38,step-9),active||!light)
      targets.push({key:r.id+'c0',x:72,y:y-step/2,width:49,height:step})
      columns.forEach((x,i)=>text(r.id+'c'+i,x,y,i===main?size+1:size,widths[i],
        i===main?mark:bright,i===main?820:i?570:700,i?'center':'left'))
      if(!band&&!crowd&&r.rank===String(playoffPlaces)&&j<rows.length-1)rect(24,y+step/2-1,752,2,league?ink:'#12b97a')
    })
  }else{
    const top=187,space=height-top-85,step=Math.min(fixtures?370:315,space/rows.length)
    const done=mode==='results',large=rows.length<=3
    rows.forEach((r,i)=>{
      const y=top+space/2+step*(i+.5-rows.length/2)
      const active=!league&&(r.home==='Югра'||r.away==='Югра')
      const a=active?'#ffffff':ink,bonus=active?'#94ffcf':accent
      const key=r.id+'c',value=w[key+'2'].split(':').map(Number)
      const win=done&&value.length===2&&value.every(Number.isFinite)&&value[0]!==value[1]?(value[0]>value[1]?0:1):-1
      if(active)rect(24,y-step/2+4,752,step-8,'#006745',12)
      else if(league||bold)rect(24,y-step/2+4,752,step-8,light?'#10111409':'#ffffff0d',fixtures?13:league?0:10)
      else if(i)rect(35,y-step/2,730,1,line)
      const startY=large?y-step*.1:y
      for(const [side,x] of [['home',91],['away',709]] as const){
        const left=side==='home',idx=left?0:1
        const largeX=left?172:628
        const size=large?Math.min(fixtures?178:151,step*.49):Math.min(step*.63,85)
        const logoX=large?largeX:x,logoY=startY
        cardCrest(c,logos,r[side]!,logoX,logoY,size,active||!light)
        targets.push({key:key+idx,x:logoX-size/2,y:logoY-size/2,width:size,height:size})
        text(key+idx,large?largeX:left?146:654,large?y+step*.29:y,large?23:18,large?258:inlineZone?158:166,
          !league&&r[side]==='Югра'?bonus:a,win===idx?860:fixtures?730:640,large?'center':left?'left':'right',league&&!fixtures)
      }
      if(fixtures){
        const beside=inlineZone&&w.zone.trim()&&/^\d{1,2}:\d{2}$/.test(w[key+'2'].trim())
        const width=large?(beside?226:190):(beside?168:134)
        const h=large?76:46
        const timeY=startY-(!large&&w[key+'3']?10:0)
        const color=league?reverse:bonus
        if(league)rect(timeCenter-width/2,timeY-h/2,width,h,ink,large?13:9)
        if(beside){
          const gap=large?12:8,zoneWidth=large?50:38
          const timeWidth=width-zoneWidth-gap-(large?30:20)
          text(key+'2',timeCenter-(zoneWidth+gap)/2,timeY,large?31:21,timeWidth,color,820)
          text('zone',timeCenter+(timeWidth+gap)/2,timeY,large?14:11,zoneWidth,color,720)
        }else text(key+'2',timeCenter,timeY,large?36:23,width-20,color,820)
        text(key+'3',timeCenter,timeY+h/2+14,11,146,bonus,680)
        return
      }
      const tag=w[key+'3'],scoreY=y-(tag?12:0)
      if(league)rect(large?305:333,scoreY-(large?40:23),large?190:134,large?80:46,ink)
      text(key+'2',400,scoreY,large?41:24,large?174:119,league?reverse:bonus,league||bold?0:840)
      text(key+'3',400,scoreY+(large?61:38),12,143,bonus,750)
    })
  }
  rect(38,height-63,724,1,line)
  if(fixtures){
    text(league?'brand':'competition',38,height-34,13,228,accent,770,'left',league)
    if(league)text('competition',762,height-34,13,228,muted,620,'right')
    if(!inlineZone)text('note',timeCenter,height-34,13,244,muted,620)
  }else if(league&&table){
    text('brand',38,height-45,12,242,accent,770,'left',true)
    text('competition',38,height-22,11,242,muted,570,'left')
    text('note',762,height-34,12,465,muted,570,'right')
  }else{
    text(league?'brand':'competition',38,height-34,13,245,accent,770,'left',league)
    if(league)text('competition',761,height-34,13,189,muted,690,'right')
    text('note',league?422:762,height-34,12,league?299:455,muted,570,league?'center':'right')
  }
  return targets
}

function postCaption(design:CardDesign){
  const w=design.words,{mode,columns}=design.post!
  const lines=postRows(design).map((row,i)=>{
    const values=columns.map((_,i)=>w[row.id+'c'+i])
    const [home,away,score,tag]=values
    if(isCardTable(mode)){
      const zone=hasZoneBands(design)&&(i===0||i===playoffPlaces)
        ?w[i===playoffPlaces||w.range==='outside'?'outside':'playoff']:''
      const stats=mode==='attendance'?values[crowdColumn(w)]:values[5]+' '+plural(+values[5],'очко','очка','очков')+
        ' · '+values[1]+' '+plural(+values[1],'игра','игры','игр')
      return (zone?(i?'\n':'')+zone+'\n':'')+row.rank+'. '+home+' · '+stats
    }
    const match=home+' — '+away
    return (mode==='results'?match+'   '+score:score+'   '+match)+(tag?' '+tag:'')
  })
  const title=w.title+' · '+w.date
  const subtitle=mode==='attendance'?w.subtitle+' · '+crowdOrders[Number(w.sort)].toLowerCase():w.subtitle
  return [title,subtitle,'',...lines,'',mode==='fixtures'?w.note:'',w.brand].join('\n').replace(/\n{3,}/g,'\n\n').trim()
}
