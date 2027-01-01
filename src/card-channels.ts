interface Window {leagueMark:string}
const cardChannels={yugra:'Хоккейная Югра',league:'Лучшая лига мира'}
type CardChannel=keyof typeof cardChannels
const leagueThemes:typeof cardThemes={ice:'Бумага',aurora:'Графит',pulse:'Энергия'}
const leagueBlack='#101010'
const leagueWhite='#ffffff'
function forChannel(design:CardDesign,channel:CardChannel){
  design.channel=channel
  design.words.brand=cardChannels[channel]
  return design
}
function channelPalette(design:CardDesign,crest?:HTMLImageElement):CardPalette{
  if(design.channel!=='league')return clubColors(design.club,crest)
  return {ink:leagueBlack,base:'#262626',deep:leagueBlack,jersey:'#111111',bright:'#cccccc',
    second:'#777777',strong:'#080808',glint:leagueWhite,soft:'#eeeeee',pale:'#dddddd',muted:'#515151',
    line:'#cccccc',chip:'#d5d5d5',ash:'#999999',contrast:'#454545'}
}
let channelMark:Promise<HTMLImageElement>|undefined
function loadChannelMark(){
  return channelMark??=decodeCardPicture(window.leagueMark)
}
function leagueStripes(c:CardSurface,x:number,y:number,width:number,h:number,color:string){
  c.save()
  c.beginPath()
  c.rect(x,y,width,h)
  c.clip()
  c.fillStyle=color
  for(let i=0;i<width+h;i+=15){
    c.beginPath()
    c.moveTo(x+i,y)
    c.lineTo(x+i+7,y)
    c.lineTo(x+i+7-h*.6,y+h)
    c.lineTo(x+i-h*.6,y+h)
    c.fill()
  }
  c.restore()
}
function graphiteBackground(c:CardSurface,height:number){
  const field=c.createLinearGradient(0,0,800,height)
  field.addColorStop(0,'#383838')
  field.addColorStop(.42,'#202020')
  field.addColorStop(1,'#141414')
  c.fillStyle=field
  c.fillRect(0,0,800,height)
  c.save()
  c.fillStyle='#ffffff05'
  c.fill(new Path2D('M460 0 H810 L110 740 H-240 Z M855 0 H890 L190 740 H155 Z'))
  c.restore()
}
function leagueHeader(c:CardSurface,logos:Map<string,HTMLImageElement>,theme:CardTheme,
  x:number,y:number,size:number,height:number){
  const light=theme==='ice'
  if(light){
    c.fillStyle=leagueWhite
    c.fillRect(0,0,800,height)
    c.fillStyle='#dedede'
    c.fillRect(0,height-1,800,1)
    // Let the white mark sit directly on the angled edge of the masthead.
    const edge=x+size+14
    for(const [offset,fill] of [[13,'#c9c9c9'],[5,leagueWhite],[0,leagueBlack]] as const){
      c.fillStyle=fill
      c.beginPath()
      c.moveTo(0,0)
      c.lineTo(edge+offset,0)
      c.lineTo(edge+offset-height*.28,height)
      c.lineTo(0,height)
      c.closePath()
      c.fill()
    }
  }else if(theme==='pulse'){
    leagueStripes(c,0,0,800,height,'#ffffff0d')
  }else{
    const sheen=c.createLinearGradient(0,0,800,0)
    sheen.addColorStop(0,'#ffffff10')
    sheen.addColorStop(.5,'#ffffff44')
    sheen.addColorStop(1,'#ffffff10')
    c.fillStyle=sheen
    c.fillRect(24,height-1,752,1)
  }
  const mark=logos.get('@league')
  if(mark)c.drawImage(mark,x,y,size,size)
  return {title:light?leagueBlack:leagueWhite,sub:light?'#555555':'#d7d7d7'}
}
function leagueBackground(c:CardSurface,theme:CardTheme,height:number){
  if(theme==='aurora')return graphiteBackground(c,height)
  const light=theme==='ice',bold=theme==='pulse'
  c.fillStyle=light?'#fafafa':'#303030'
  c.fillRect(0,0,800,height)
  c.save()
  c.strokeStyle=light?'#1313130b':'#ffffff09'
  c.lineWidth=1
  for(let x=0;x<800+height;x+=38){
    c.beginPath()
    c.moveTo(x,0)
    c.lineTo(x-height*.58,height)
    c.stroke()
  }
  c.restore()
  if(bold){
    c.fillStyle='#161616'
    c.fill(new Path2D('M0 0 H800 V250 L0 390 Z'))
    leagueStripes(c,0,110,800,209,'#ffffff0e')
  }
  c.fillStyle=light?leagueBlack:leagueWhite
  c.fillRect(0,height-8,800,8)
}

// The league channel has a print-style masthead and an independent poster grid.
function leaguePoster(c:CardSurface,d:CardDesign,logos:Map<string,HTMLImageElement>,
  type:(key:string,x:number,y:number,h:number,max:number,color:string,weight:number,align?:CanvasTextAlign,upper?:boolean)=>void,
  hit:(key:string,x:number,y:number,width:number,height:number)=>void){
  const light=d.theme==='ice'
  const ink=light?leagueBlack:leagueWhite
  const reverse=light?leagueWhite:leagueBlack
  const block=(x:number,y:number,width:number,h:number,color:string)=>{
    c.fillStyle=color
    c.fillRect(x,y,width,h)
  }
  type('title',40,184,75,714,ink,0,'left',true)
  block(40,262,720,3,ink)
  for(const [side,y] of [['home',377],['away',628]] as const){
    const x=side==='home'?154:646
    cardCrest(c,logos,d.boxes[0][side],x,y,170,!light)
    hit(side,x-95,y-95,190,190)
    type(side,x===154?286:514,y,51,458,ink,0,x===154?'left':'right',true)
  }
  leagueStripes(c,40,492,720,21,light?'#14141444':'#ffffff44')
  block(350,472,100,61,ink)
  type('versus',400,502,26,86,reverse,0)
  block(0,755,800,151,ink)
  type('date',43,830,39,360,reverse,0,'left',true)
  type('time',655,830,58,214,reverse,0,'right')
  type('zone',758,840,21,83,reverse,790,'right')
  type('place',400,950,19,710,ink,740,'center',true)
}

function leagueSeries(c:CardSurface,d:CardDesign,logos:Map<string,HTMLImageElement>){
  const {words:w,boxes}=d,height=seriesHeight(boxes.length)
  const targets:CardTarget[]=[]
  const type=(key:string,x:number,y:number,size:number,width:number,color:string,align:CanvasTextAlign='center',index?:number)=>{
    const text=index==null?w[key]:boxes[index][key as keyof CardBox]
    const season=key==='competition'
    cardText(c,text.toUpperCase(),x,y,size,width,color,season?640:size>=24?0:780,0,align,season?'fit':false)
    targets.push({key,index,x:x-(align==='left'?0:align==='right'?width:width/2),y:y-size,width,height:2*size})
  }
  leagueBackground(c,'ice',height)
  const header=leagueHeader(c,logos,'ice',24,10,92,112)
  type('brand',152,50,16,344,header.title,'left')
  type('competition',760,50,15,222,header.sub,'right')
  leagueStripes(c,152,78,608,12,'#cccccc')
  type('title',38,170,48,442,leagueBlack,'left')
  type('accent',757,170,48,255,'#626262','right')
  const step=Math.min(175,(height-291)/boxes.length)
  const top=225+(height-291-step*boxes.length)/2
  boxes.forEach((b,i)=>{
    const y=top+step*(i+.5)
    c.fillStyle='#eaeaea'
    c.fillRect(37,y-step/2+6,726,step-12)
    c.fillStyle=leagueBlack
    c.fillRect(564,y-step/2+6,199,step-12)
    leagueStripes(c,37,y-step/2+6,15,step-12,leagueBlack)
    type('date',74,y-14,21,183,leagueBlack,'left',i)
    type('weekday',74,y+19,13,183,'#4d4d4d','left',i)
    for(const [side,x] of [['home',312],['away',493]] as const){
      cardCrest(c,logos,b[side],x,y,Math.min(116,step-26),false)
      targets.push({key:side,index:i,x:x-60,y:y-58,width:120,height:116})
    }
    type('versus',402,y,15,48,leagueBlack)
    type('time',663,y,37,165,leagueWhite,'center',i)
  })
  type('zone',400,height-32,14,500,leagueBlack)
  return targets
}
