type GoalMarker=[home:number,away:number,team:number,clock:number,position:number]
type GoalVideo={id:string,markers?:GoalMarker[],url?:string}

function videoMarkers(cues:unknown,match:Game){
  const markers:GoalMarker[]=[]
  if(!Array.isArray(cues))return markers
  for(const cue of cues){
    if(!cue)continue
    const {EventCode,Position,ScoreHome:a,ScoreAway:b,TeamNumber:team,Playtime,GamePeriod}=cue
    if(EventCode!=='GOAL'||![Position,a,b,Playtime,team,GamePeriod].every(Number.isInteger))continue
    if(Position<=0||Playtime<0||GamePeriod<1||a<0||b<0||a>match.a||b>match.b)continue
    // Shootout goals all have the same play clock and scoreboard. They cannot identify the decider.
    if(match.extra==='Б'&&GamePeriod>4)continue
    if(team!==1&&team!==2)continue
    markers.push([a,b,team,Playtime/1000,Position])
  }
  return markers
}

async function loadGoalMarkers(m:Game){
  const video=m.goalVideo
  if(!video||video.markers||!video.url||!/^https:\/\/s\d+\.cdn\.ngenix\.net\/translations\/\d+\/\d+\/cuepoints$/.test(video.url))return false
  try{
    const response=await fetch(video.url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(8000)})
    if(!response.ok)return false
    video.markers=videoMarkers(await response.json(),m)
    return video.markers.length>0
  }catch{return false}
}

const playerOrigin='https://embedded.slevel.ru'
function goalReplay(m:Game,a:number,b:number,side:number,seconds:number){
  const video=m.goalVideo
  if(!video?.markers||m.technical||!/^[A-Za-z0-9_=-]+$/.test(video.id))return ''
  // The recorder and official protocol can differ by a few seconds. Disallow ambiguous or disallowed goals.
  const markers=video.markers.filter(([home,away,team,clock,position])=>
    home===a&&away===b&&team===(side>0?1:2)&&Math.abs(clock-seconds)<=5&&Number.isSafeInteger(position)&&position>0)
  return markers.length===1?playerOrigin+'/translations/'+video.id+'/embed7?t='+markers[0][4]:''
}

function openGoalPlayer(timeline:HTMLElement,selected:HTMLAnchorElement){
  const links=Array.from(timeline.querySelectorAll<HTMLAnchorElement>('.goal-replay'))
  const buttons=links.map((link,i)=>`<button data-replay="${i}" aria-label="${h(link.title)}">${h(link.dataset.score!)}</button>`).join('')
  show(`<section class="replay-panel">
    <h2 id="modal-title"></h2><p class="replay-info"></p>
    <div class="replay-screen"></div>
    <div class="replay-controls">
      <div role="group" aria-label="Голы матча" ${links.length===1?'hidden':''}>${buttons}</div>
      <a target="_blank" rel="noopener noreferrer">Открыть отдельно ${icon('external')}</a>
    </div>
    <small>ВХЛ · SportLevel · <time></time> в записи. <span aria-live="polite"></span></small>
  </section>`)
  const panel=el('.replay-panel')
  const screen=el('.replay-screen')
  const choices=panel.querySelectorAll<HTMLButtonElement>('[data-replay]')
  const hint=panel.querySelector('small span')!
  const originalHint='Если видео не началось, нажмите ▶ в плеере.'
  let player:HTMLIFrameElement,ready=false,position=0,timer=0,checking=false
  function selectReplay(link:HTMLAnchorElement){
    panel.querySelector('h2')!.textContent='Гол · '+link.dataset.score
    panel.querySelector('p')!.textContent=link.dataset.info!
    panel.querySelector('a')!.href=link.href
    choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(links[i]===link)))
    hint.textContent=originalHint
    ready=false
    checking=false
    clearTimeout(timer)
    timer=window.setTimeout(()=>{
      hint.textContent='Видео долго загружается. Попробуйте открыть запись отдельно.'
    },10000)
    position=Number(new URL(link.href).searchParams.get('t'))
    panel.querySelector('time')!.textContent=Math.floor(position/3600)+':'+goalClock(position%3600)
    player=document.createElement('iframe')
    player.title=link.title
    player.allow='autoplay; fullscreen; picture-in-picture'
    player.allowFullscreen=true
    player.src=link.href
    screen.replaceChildren(player)
  }
  function onPlayerMessage(e:MessageEvent){
    if(e.origin!==playerOrigin||e.source!==player.contentWindow||!modal.open)return
    if(e.data?.eventId==='canplay'&&!ready){
      ready=true
      hint.textContent=originalHint
      // Some mobile players emit canplay before applying the initial ?t= position.
      player.contentWindow?.postMessage({action:'SET_TIMER',seconds:position},playerOrigin)
      player.contentWindow?.postMessage({action:'PLAY_VIDEO'},playerOrigin)
      clearTimeout(timer)
      timer=window.setTimeout(()=>{
        checking=true
        player.contentWindow?.postMessage({action:'SEND_CURRENT_TIME'},playerOrigin)
      },650)
    }else if(checking&&e.data?.type==='CURRENT_PLAYER_TIME'){
      checking=false
      if(Number.isFinite(e.data.seconds)&&e.data.seconds<position-2){
        player.contentWindow?.postMessage({action:'SET_TIMER',seconds:position},playerOrigin)
      }
    }else if(e.data?.eventId==='error'){
      clearTimeout(timer)
      hint.textContent='Не удалось загрузить видео. Попробуйте открыть запись отдельно.'
    }
  }
  const close=()=>modal.close()
  window.addEventListener('hashchange',close)
  window.addEventListener('message',onPlayerMessage)
  modal.addEventListener('close',()=>{
    window.removeEventListener('hashchange',close)
    window.removeEventListener('message',onPlayerMessage)
    clearTimeout(timer)
    panel.remove()
  },{once:true})
  choices.forEach((button,i)=>button.onclick=()=>selectReplay(links[i]))
  selectReplay(selected)
}
