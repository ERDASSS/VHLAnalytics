interface Window {leagueMark:string}
const cardChannels={yugra:'Хоккейная Югра',league:'Лучшая лига мира'}
type CardChannel=keyof typeof cardChannels
const leagueThemes:typeof cardThemes={ice:'Бумага',aurora:'Графит',pulse:'Энергия'}
const leagueYellow='#ffdf25'
const leagueBlack='#101114'
function forChannel(design:CardDesign,channel:CardChannel){
  design.channel=channel
  design.words.brand=cardChannels[channel]
  return design
}
function channelPalette(design:CardDesign,crest?:HTMLImageElement):CardPalette{
  if(design.channel!=='league')return clubColors(design.club,crest)
  return {ink:leagueBlack,base:'#26272a',deep:leagueBlack,jersey:'#111214',bright:leagueYellow,
    second:'#ffca17',strong:'#161619',glint:leagueYellow,soft:'#fff3ae',pale:'#e9e9ee',muted:'#52545b',
    line:'#d1d1cb',chip:leagueYellow,ash:'#c2c2bf',contrast:'#393a3d'}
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
function leagueBadge(c:CardSurface,logos:Map<string,HTMLImageElement>,x:number,y:number,size:number){
  c.fillStyle=leagueYellow
  c.fillRect(x,y,size,size)
  const mark=logos.get('@league')
  if(mark)c.drawImage(mark,x,y,size,size)
}
function leagueBackground(c:CardSurface,theme:CardTheme,height:number){
  const light=theme==='ice',bold=theme==='pulse'
  c.fillStyle=light?'#f7f6f0':bold?'#1e1f23':leagueBlack
  c.fillRect(0,0,800,height)
  c.save()
  c.strokeStyle=light?'#1313150b':'#ffffff09'
  c.lineWidth=1
  for(let x=0;x<800+height;x+=38){
    c.beginPath()
    c.moveTo(x,0)
    c.lineTo(x-height*.58,height)
    c.stroke()
  }
  c.restore()
  if(bold){
    c.fillStyle='#111216'
    c.fillRect(0,0,800,320)
    leagueStripes(c,0,103,800,217,'#ffdf2514')
  }
  c.fillStyle=leagueYellow
  c.fillRect(0,height-8,800,8)
}

// The league channel has a print-style masthead and an independent poster grid.
function leaguePoster(c:CardSurface,d:CardDesign,logos:Map<string,HTMLImageElement>,
  type:(key:string,x:number,y:number,h:number,max:number,color:string,weight:number,align?:CanvasTextAlign,upper?:boolean)=>void,
  hit:(key:string,x:number,y:number,width:number,height:number)=>void){
  const light=d.theme==='ice',bold=d.theme==='pulse'
  const ink=light?leagueBlack:iceWhite
  const block=(x:number,y:number,width:number,h:number,color:string)=>{
    c.fillStyle=color
    c.fillRect(x,y,width,h)
  }
  type('title',40,184,75,714,ink,0,'left',true)
  block(40,262,720,3,ink)
  for(const [side,y] of [['home',377],['away',628]] as const){
    const x=side==='home'?154:646
    if(!light)block(x-95,y-95,190,190,'#fafaf5')
    cardCrest(c,logos,d.boxes[0][side],x,y,170,false)
    hit(side,x-95,y-95,190,190)
    type(side,x===154?286:514,y,51,458,ink,0,x===154?'left':'right',true)
  }
  leagueStripes(c,40,492,720,21,light?'#14141444':'#ffffff44')
  block(350,472,100,61,leagueYellow)
  type('versus',400,502,26,86,leagueBlack,0)
  block(0,755,800,151,light?leagueBlack:leagueYellow)
  const footer=light?iceWhite:leagueBlack
  type('date',43,830,39,360,footer,0,'left',true)
  type('time',655,830,58,214,footer,0,'right')
  type('zone',758,840,21,83,footer,790,'right')
  type('place',400,950,19,710,bold?leagueYellow:ink,740,'center',true)
}

function leagueSeries(c:CardSurface,d:CardDesign,logos:Map<string,HTMLImageElement>){
  const {words:w,boxes}=d,height=seriesHeight(boxes.length)
  const targets:CardTarget[]=[]
  const type=(key:string,x:number,y:number,size:number,width:number,color:string,align:CanvasTextAlign='center',index?:number)=>{
    const text=index==null?w[key]:boxes[index][key as keyof CardBox]
    cardText(c,text.toUpperCase(),x,y,size,width,color,size>=24?0:780,0,align)
    targets.push({key,index,x:x-(align==='left'?0:align==='right'?width:width/2),y:y-size,width,height:2*size})
  }
  leagueBackground(c,'aurora',height)
  leagueBadge(c,logos,36,22,92)
  type('brand',151,54,16,344,iceWhite,'left')
  type('competition',760,54,15,222,leagueYellow,'right')
  leagueStripes(c,152,83,608,15,'#505158')
  type('title',38,170,48,442,iceWhite,'left')
  type('accent',757,170,48,255,leagueYellow,'right')
  const step=Math.min(175,(height-291)/boxes.length)
  const top=225+(height-291-step*boxes.length)/2
  boxes.forEach((b,i)=>{
    const y=top+step*(i+.5)
    c.fillStyle='#f8f7ef'
    c.fillRect(37,y-step/2+6,726,step-12)
    c.fillStyle=leagueYellow
    c.fillRect(564,y-step/2+6,199,step-12)
    leagueStripes(c,37,y-step/2+6,15,step-12,leagueBlack)
    type('date',74,y-14,21,183,leagueBlack,'left',i)
    type('weekday',74,y+19,13,183,'#4d4d53','left',i)
    for(const [side,x] of [['home',312],['away',493]] as const){
      cardCrest(c,logos,b[side],x,y,Math.min(116,step-26),false)
      targets.push({key:side,index:i,x:x-60,y:y-58,width:120,height:116})
    }
    type('versus',402,y,15,48,leagueBlack)
    type('time',663,y,37,165,leagueBlack,'center',i)
  })
  type('zone',400,height-32,14,500,iceWhite)
  return targets
}
