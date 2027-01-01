// The canvas and all its edit targets share the same 800-unit coordinate system.
function publication(c:CardSurface,design:CardDesign,logos:Map<string,HTMLImageElement>,photo?:HTMLImageElement,stats=false){
  const {words:w,boxes,theme,club}=design
  const crest=logos.get(club)
  const colors=channelPalette(design,crest)
  const league=design.channel==='league'
  const {base,deep,bright,second,glint:iceMint,ink:navy,muted:gray,strong:green}=colors
  const ice=theme==='ice',night=theme==='aurora',pulse=theme==='pulse'
  const white='#fbfeff'
  const ink=ice?navy:white,accent=ice?green:iceMint,muted=ice?gray:colors.pale
  const height=stats&&!design.showForm&&!design.period?800:1000
  const targets:CardTarget[]=[]
  const hit=(key:string,x:number,y:number,width:number,h:number)=>targets.push({key,x,y,width,height:h})
  function rect(x:number,y:number,width:number,h:number,color:string|CanvasGradient,radius=0){
    c.fillStyle=color
    c.beginPath()
    c.roundRect(x,y,width,h,radius)
    c.fill()
  }
  function path(shape:string,color:string|CanvasGradient){
    c.fillStyle=color
    c.fill(new Path2D(shape))
  }
  function ring(x:number,y:number,r:number,color:string,width=2){
    c.lineWidth=width
    c.strokeStyle=color
    c.beginPath()
    c.arc(x,y,r,0,Math.PI*2)
    c.stroke()
  }
  function type(key:string,x:number,y:number,h:number,max:number,color=ink,weight=750,align:CanvasTextAlign='center',upper=false,spacing=0){
    const value=(key==='time'||key==='date'?boxes[0]?.[key]:w[key])||''
    if(league&&stats&&(key.startsWith('title')||key==='subtitle')){
      max=Math.min(max,ice?504:553)
      color=key==='subtitle'?muted:ink
    }
    if(!league&&value==='Югра'&&(key==='home'||key==='away'))color=accent
    cardText(c,upper?value.toUpperCase():value,x,y,h,max,color,weight,spacing,align,key==='competition'||key==='place'||key==='home'||key==='away'?'fit':false)
    hit(key,x-(align==='left'?0:align==='right'?max:max/2),y-h*.75-8,max,h*1.5+16)
  }
  function glow(x:number,y:number,r:number,color:string,opacity:number){
    const light=c.createRadialGradient(x,y,0,x,y,r)
    light.addColorStop(0,color)
    c.fillStyle=color
    // Keep the hue as the alpha fades. Transparent black produces grey edges.
    light.addColorStop(1,/^#[a-f0-9]{6}$/i.test(c.fillStyle)?c.fillStyle+'00':'transparent')
    c.save()
    c.globalAlpha=opacity
    rect(0,0,800,height,light)
    c.restore()
  }

  if(league)leagueBackground(c,theme,height)
  else if(ice){
    rect(0,0,800,height,'#fcfdfd')
    glow(45,0,490,colors.soft,.48)
    glow(790,156,430,colors.ash,.4)
    if(!stats)glow(755,height,390,colors.ash,.48)
  }else if(night){
    rect(0,0,800,height,deep)
    glow(721,102,576,second,.55)
    glow(28,stats?66:428,640,bright,.39)
    glow(548,583,532,base,.62)
    // Translucent ribbons of light behind the title.
    c.save()
    c.globalCompositeOperation='screen'
    for(let i=0;i<3;i++){
      const y=stats?133:380
      const light=c.createLinearGradient(0,y-248,0,y+72)
      light.addColorStop(0,'transparent')
      light.addColorStop(1,i===1?second:iceMint)
      c.globalAlpha=.12
      c.translate(i*22,i*39)
      path('M-80 '+(y+78)+' C260 '+(y-320)+' 381 '+(y+143)+' 863 '+(y-258)+' V-100 H-80Z',light)
    }
    c.restore()
  }else{
    rect(0,0,800,height,deep)
    const grad=c.createLinearGradient(80,0,750,476)
    grad.addColorStop(0,base)
    grad.addColorStop(1,colors.contrast)
    const edge=stats?319:design.info?498:774
    rect(0,0,800,edge,grad)
    path('M-110 '+edge+' L780 0 H1060 L176 '+edge+' Z',bright)
    path('M-210 '+edge+' L680 0 H738 L-152 '+edge+' Z',second)
    if(crest&&(!design.info||design.image!=='none')){
      c.save()
      c.globalAlpha=.11
      c.drawImage(crest,325,-188,701,741)
      c.restore()
    }
    if(stats)rect(0,0,800,edge,deep+'a1')
    else rect(0,0,800,edge,deep+'53')
  }
  if(photo&&(!design.info||design.info==='reschedule')){
    c.save()
    c.globalAlpha=ice?.21:.44
    fillCardPhoto(c,photo,height)
    c.restore()
    rect(0,0,800,height,ice?'#ffffff66':deep+'a6')
  }
  if(league){
    const header=leagueHeader(c,logos,theme,28,12,86,110)
    if(stats){
      if(night){
        for(let i=0;i<3;i++){
          const x=697+19*i
          path('M'+x+' 73 l19 -37 h12 l-19 37 Z',['#696969','#aaaaaa',leagueWhite][i])
        }
      }else leagueStripes(c,685,24,80,62,ice?'#cecece':'#bebebe')
      return {targets,hit,rect,type,ring}
    }
    type('brand',night?134:152,night?55:49,15,319,header.title,800,'left',true)
    type('competition',759,night?55:49,14,276,header.sub,630,'right',true)
    if(!night)leagueStripes(c,152,79,607,12,ice?'#cccccc':'#999999')
    if(!design.info)leaguePoster(c,design,logos,type,hit)
    return {targets,hit,rect,type,ring}
  }
  if(stats)return {targets,hit,rect,type,ring}
  type('brand',49,49,14,395,ink,800,'left',true,1.3)
  type('competition',751,49,15,294,ink,720,'right',true,1)
  if(design.info)return {targets,hit,rect,type,ring}
  const logo=(side:'home'|'away',x:number,y:number,size:number)=>{
    cardCrest(c,logos,boxes[0][side],x,y,size,!ice)
    hit(side,x-size/2,y-size/2,size,size)
  }
  if(ice){
    type('title',400,165,73,708,navy,0,'center',true)
    // Thin face-off circle, with crests on either side of centre ice.
    ring(400,464,184,colors.line,3)
    ring(400,464,195,colors.pale,1.5)
    rect(398,247,4,430,colors.line)
    rect(348,412,104,104,base,52)
    type('versus',400,464,25,85,white,870)
    for(const [side,x] of [['home',184],['away',616]] as const){
      rect(x-153,311,306,306,'#fcfdfd',153)
      logo(side,x,464,268)
      type(side,x,661,31,316,navy,840,'center',true)
    }
    rect(51,732,698,2,colors.line)
    type('date',49,824,43,338,navy,820,'left')
    type('time',655,824,55,245,green,870,'right')
    type('zone',750,833,19,77,green,710,'right',true)
    type('place',400,929,21,702,gray,630,'center',true,2)
  }else if(night){
    type('title',400,154,50,690,white,0,'center',true,2.4)
    type('date',400,241,25,665,iceMint,700,'center',true,3.8)
    for(const [side,x] of [['home',191],['away',609]] as const){
      logo(side,x,461,308)
      type(side,x,665,32,331,white,820,'center',true)
    }
    type('versus',400,460,25,91,iceMint,0)
    type('time',400,805,88,465,white,830)
    type('zone',665,834,18,85,iceMint,680,'left',true)
    type('place',400,935,21,678,muted,610,'center',true,1.8)
  }else{
    type('title',49,163,76,697,white,0,'left',true)
    logo('home',181,355,222)
    type('home',331,357,49,414,white,0,'left',true)
    type('versus',400,496,28,125,iceMint,0)
    logo('away',619,632,219)
    type('away',469,629,49,414,white,0,'right',true)
    type('date',49,844,37,335,white,810,'left',true)
    type('time',656,844,48,234,iceMint,850,'right')
    type('zone',749,853,18,75,iceMint,670,'right',true)
    type('place',49,936,23,700,muted,590,'left')
  }
  return {targets,hit,rect,type,ring}
}
