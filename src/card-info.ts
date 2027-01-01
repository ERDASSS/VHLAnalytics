const infoTemplates={
  reschedule:'Перенос матча',greeting:'Поздравление',birthday:'День рождения',
  thanks:'Благодарность',notice:'Объявление'
}
type InfoTemplate=keyof typeof infoTemplates

function infoKind(id:string):InfoTemplate{
  const key=id.split('-')[0]
  return Object.hasOwn(infoTemplates,key)?key as InfoTemplate:'reschedule'
}
function infoGroups(s:Season,t:Team,kind:InfoTemplate):CardGroup[]{
  if(kind==='reschedule'){
    return cardGroups(s,t,'poster').map(g=>({...g,id:kind+'-'+g.id}))
  }
  const options=[{id:kind as string,label:kind==='notice'?'Свой текст':'Без выбора игрока',past:false,games:[]}]
  if(kind!=='notice'){
    const roster=[...t.players].sort((a,b)=>a.name.localeCompare(b.name,'ru'))
    for(const p of roster)options.push({id:kind+'-'+p.id,label:p.name,past:false,games:[]})
  }
  return options
}

function infoDefaults(s:Season,t:Team,group:CardGroup,offset:number):CardDesign{
  const info=infoKind(group.id)
  const words:CardDesign['words']={
    emblem:t.name,brand:'Хоккейная Югра',competition:cardSeasonLabel(s.label),
    title:'',subject:'',message:'',detail:'',zoom:'100',panX:'50',panY:'50',soften:'on'
  }
  const design:CardDesign={info,club:t.name,theme:'ice',words,boxes:[],chance:null,image:'',showForm:false}
  if(info==='reschedule'){
    const box=cardBox(s,t,group.games[0],offset)
    design.boxes.push(box)
    Object.assign(words,{
      title:'Перенос матча',home:box.home,away:box.away,versus:'VS',zone:offset?'Время ЕКБ':'Время МСК',
      before:'Было',after:'Новая дата',beforeDate:box.date,beforeTime:box.time,
      afterDate:'',afterTime:'',pending:'Дата уточняется',message:'',detail:''
    })
    return design
  }
  const p=t.players.find(player=>group.id===info+'-'+player.id)
  const [last,...first]=p?.name.split(' ')??[]
  const subject=p?[...first,last].join(' '):''
  if(p)words.portrait=p.id
  if(info==='birthday'){
    const [day,month]=(p?.birth||'').split('.').map(Number)
    const detail=day&&calendarMonths[month-1]?day+' '+calendarMonths[month-1]:''
    Object.assign(words,{title:'С днём рождения!',subject,detail,
      message:'Желаем крепкого здоровья, ярких побед и радости от каждой игры!'})
  }else if(info==='greeting'){
    Object.assign(words,{title:'Поздравляем!',subject:subject||'ХК «'+t.name+'»',
      message:'Пусть впереди будет ещё больше красивых голов, громких побед и полных трибун!'})
  }else if(info==='thanks'){
    Object.assign(words,{title:'Спасибо!',subject:subject||'Дорогие болельщики!',
      message:p?'Спасибо за игру, за характер и за каждый матч в цветах нашего клуба.':
        'Мы слышим вас и дома, и на выезде. Спасибо, что всегда рядом с командой!'})
  }else{
    Object.assign(words,{title:'Объявление',subject:'Болельщикам клуба «'+t.name+'»',
      message:'Следите за изменениями в расписании матчей. Время начала игр указано по Екатеринбургу.'})
    if(!offset)words.message=words.message.replace('Екатеринбургу','Москве')
  }
  return design
}

// Wrap against the actual typeface at print size. Preserve intentional line breaks.
function infoLines(c:CardSurface,text:string,width:number,height:number,cap:number){
  c.save()
  c.font='550 100px Inter, Arial, sans-serif'
  const em=c.measureText('Н').actualBoundingBoxAscent||72
  const lines:string[]=[]
  let size=cap
  for(;size>9;size--){
    lines.length=0
    const limit=width*em/size
    for(const paragraph of text.trim().split(/\n/)){
      let row=''
      for(const token of paragraph.trim().split(/\s+/)){
        const line=row?row+' '+token:token
        if(row&&c.measureText(line).width>limit){lines.push(row);row=token}
        else row=line
      }
      lines.push(row)
    }
    if(lines.length*size*1.95<=height)break
  }
  c.restore()
  size=Math.min(size,height/(lines.length*1.95))
  return {lines,size}
}

function drawInfo(c:CardSurface,design:CardDesign,logos:Map<string,HTMLImageElement>,photo?:HTMLImageElement){
  const {words:w,info,theme,club}=design
  const {targets,hit,rect,type,ring}=publication(c,design,logos,photo)
  const ice=theme==='ice',night=theme==='aurora',pulse=theme==='pulse'
  const colors=channelPalette(design,logos.get(club))
  const ink=ice?colors.ink:iceWhite,accent=ice?colors.strong:colors.glint,sub=ice?colors.muted:colors.pale
  const line=ice?colors.line:colors.ash+'4a'
  function paragraph(x:number,y:number,width:number,height:number,left=false,cap=23){
    const {size,lines}=infoLines(c,w.message,width,height,cap)
    lines.forEach((value,i)=>cardText(c,value,x,y+(i-(lines.length-1)/2)*size*1.95,
      size,width,ink,550,0,left?'left':'center'))
    hit('message',left?x:x-width/2,y-height/2,width,height)
  }
  if(info==='reschedule'){
    const [box]=design.boxes
    const compact=!!w.message.trim()
    const oldY=compact?579:w.detail.trim()?630:646
    type('title',night?49:400,153,54,704,night?accent:ink,0,night?'left':'center',true)
    const logoY=pulse?311:324
    for(const side of ['home','away'] as const){
      const x=side==='home'?194:606
      if(night)ring(x,logoY,103,line,2)
      cardCrest(c,logos,box[side],x,logoY,night?168:185,!ice)
      hit(side,x-116,logoY-100,232,200)
      type(side,x,logoY+134,26,307,ink,810,'center',true)
    }
    type('versus',400,logoY,23,113,pulse?ink:accent,850)
    const pending=!w.afterDate.trim()&&!w.afterTime.trim()
    const newDate=pending?'pending':w.afterDate.trim()?'afterDate':'beforeDate'
    const newTime=!!w.afterTime.trim()
    if(ice){
      rect(49,512,702,2,line)
      for(const [x,old] of [[204,true],[596,false]] as const){
        const color=old?sub:accent
        type(old?'before':'after',x,oldY,16,287,color,720,'center',true,1.5)
        type(old?'beforeDate':newDate,x,oldY+(old||newTime?64:100),pending&&!old?28:34,297,old?ink:accent,800)
        if(old||newTime)type(old?'beforeTime':'afterTime',x,oldY+142,46,284,old?ink:accent,850)
      }
      c.strokeStyle=accent
      c.lineCap=c.lineJoin='round'
      c.lineWidth=5
      c.stroke(new Path2D('M370 '+(oldY+94)+'h60m-19 -19 19 19 -19 19'))
    }else{
      const y=oldY-20
      for(const [row,old] of [[y,true],[y+114,false]] as const){
        const color=old?sub:accent
        rect(49,row-51,702,1,line)
        type(old?'before':'after',49,row,16,164,color,730,'left',true,1.2)
        type(old?'beforeDate':newDate,246,row,old?27:33,old||newTime?305:498,old?ink:accent,810,'left')
        if(old||newTime)type(old?'beforeTime':'afterTime',751,row,old?32:38,180,old?ink:accent,840,'right')
      }
      rect(49,y+173,702,1,line)
    }
    type('zone',400,oldY+(compact?199:237),15,629,sub,620,'center',true,1.1)
    if(compact)paragraph(400,w.detail.trim()?855:876,696,w.detail.trim()?119:162,false,19)
    type('detail',400,948,15,692,accent,680)
    return targets
  }

  // Fit a portrait, a team photograph or the original crest in the same position.
  function visual(x:number,y:number,r:number){
    if(photo){
      const size=info==='notice'?220:theme==='ice'?412:426
      drawPortrait(c,w,photo,x,y,size*1.1,size)
    }else if(design.image!=='none'){
      cardCrest(c,logos,w.emblem||club,x,y,2*r,!ice)
    }
    hit('card-photo',x-r,y-r,2*r,2*r)
  }
  const festive=info==='birthday'||info==='greeting'
  function sparkles(cx:number,cy:number){
    if(!festive)return
    c.save()
    c.translate(cx,cy)
    for(const [x,y,r] of [[-248,-76,18],[241,38,25],[212,-99,11],[-190,100,10],[-279,27,6],[284,-37,6]]){
      c.save()
      c.translate(x,y)
      c.scale(r,r)
      c.fillStyle=r>12?accent:ice?colors.second:colors.ash
      c.fill(new Path2D('M0 -1.32Q.09 -.08 1 0Q.09 .08 0 1.32Q-.09 .08 -1 0Q-.09 -.08 0 -1.32Z'))
      c.restore()
    }
    c.restore()
  }
  const hasVisual=design.image!=='none'
  const detail=!!w.detail.trim()
  const subject=!!w.subject.trim()
  if(info==='notice'){
    const centered=pulse
    const align=centered?'center':'left'
    const x=centered?400:49
    if(hasVisual)visual(centered?400:night?645:133,207,90)
    const y=hasVisual?391:225
    type('title',x,y,58,702,night?accent:ink,0,align,true)
    rect(centered?340:49,y+74,120,5,accent)
    const subtitle=y+142
    if(subject)type('subject',x,subtitle,28,697,ink,770,align)
    const top=subject?subtitle+62:y+115
    const bottom=detail?871:930
    paragraph(x,(top+bottom)/2,702,bottom-top,!centered,26)
    if(detail)rect(49,902,702,1,line)
    type('detail',x,949,19,697,accent,680,align)
  }else if(ice){
    const y=hasVisual?548:241
    if(hasVisual){
      if(!photo){
        ring(400,294,173,line,2)
        ring(400,294,182,colors.pale,1.5)
      }
      sparkles(400,294)
      visual(400,294,141)
    }
    type('title',400,y,53,702,ink,0,'center',true)
    if(subject)type('subject',400,y+89,31,694,accent,790)
    const top=y+(subject?137:66),bottom=detail?871:942
    paragraph(400,(top+bottom)/2,654,bottom-top,false,23)
    if(detail)rect(322,899,156,3,accent)
    type('detail',400,943,19,689,sub,660)
  }else if(night){
    if(hasVisual){
      sparkles(400,301)
      visual(400,301,160)
    }
    const y=hasVisual?578:228
    type('title',49,y,58,702,accent,0,'left',true)
    if(subject)type('subject',49,y+89,29,701,ink,780,'left')
    const top=y+(subject?126:62),bottom=detail?874:951
    paragraph(49,(top+bottom)/2,694,bottom-top,true,22)
    if(detail)rect(49,900,700,1,line)
    type('detail',49,945,18,697,accent,680,'left',true,1.2)
  }else{
    if(hasVisual){
      if(festive)sparkles(400,289)
      visual(400,289,155)
    }
    type('title',400,hasVisual?591:288,56,700,ink,0,'center',true)
    if(subject)type('subject',400,hasVisual?679:385,29,695,accent,790)
    const top=hasVisual?(subject?718:671):535,bottom=detail?873:956
    paragraph(400,(top+bottom)/2,668,bottom-top,false,22)
    if(detail)rect(336,899,128,4,accent)
    type('detail',400,946,19,687,accent,650)
  }
  return targets
}
