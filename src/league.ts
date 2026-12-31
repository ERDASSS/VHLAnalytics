type MapAxis = {label:string, value:(t:Team)=>number, percent?:boolean, lower?:boolean}
type MapMode = {name:string, x:MapAxis, y:MapAxis, note:string}

function powerMapModes(s:Season):MapMode[] {
  const shotSum=(team:Team,index:number)=>team.players.reduce((sum,p)=>
    sum+(p.role?Number(p.stats?.[index]??0):0),0)
  const post=!!s.playoffs?.matches.length
  return [
    {name:'Атака и оборона',
      x:{label:'Заброшено за матч',value:t=>t.all.gf/t.all.games},
      y:{label:'Пропущено за матч',value:t=>t.all.ga/t.all.games,lower:true},
      note:'Правее — больше заброшенных шайб. Выше — меньше пропущенных.'},
    {name:'Спецбригады',
      x:{label:'Реализация большинства',value:t=>t.power.pp?t.power.ppRate:NaN,percent:true},
      y:{label:'Игра в меньшинстве',value:t=>t.power.pk?t.power.pkRate:NaN,percent:true},
      note:'Сравниваем реализацию большинства и долю успешно нейтрализованных попыток соперника.'},
    {name:'Дом и выезд',
      x:{label:'Очки дома',value:t=>metrics(t,'home').efficiency,percent:true},
      y:{label:'Очки на выезде',value:t=>metrics(t,'away').efficiency,percent:true},
      note:'Доля набранных очков от максимума на своей и чужой площадках.'},
    {name:'Броски',
      x:{label:'Броски в створ за матч',value:t=>shotSum(t,14)/t.all.games},
      y:{label:'Реализация бросков',value:t=>100*shotSum(t,1)/shotSum(t,14),percent:true},
      note:'По статистике полевых игроков за клуб. Реализация — голы с игры в процентах от бросков в створ.'},
    {name:'Дисциплина',
      x:{label:'Штраф соперников',value:t=>t.all.drawn/t.all.games},
      y:{label:'Свой штраф',value:t=>t.all.penalty/t.all.games,lower:true},
      note:'Штрафные минуты в среднем за матч. Выше — меньше своего штрафа, правее — больше штрафа у соперников.'},
    {name:'Текущая форма',
      x:post?{label:'Победы в регулярке',value:t=>metrics(t,'all').winRate,percent:true}:
        {label:'Очки за сезон',value:t=>metrics(t,'all').efficiency,percent:true},
      y:{label:'За 10 последних игр',value:t=>{
        if(post){
          const last=allGames(s).filter(g=>g.home===t.name||g.away===t.name).slice(0,10)
          return last.length===10?10*last.filter(g=>won(t,g)).length:NaN
        }
        const log=clubProgress(s,t.name)
        return log.length<10?NaN:10/maximum(t)*(log.at(-1)!.points-(log.at(-11)?.points??0))
      },percent:true},
      note:post?'Доля побед в регулярном чемпионате и за 10 последних игр, включая плей-офф.':
        'Процент набранных очков за сезон и за 10 последних матчей. На карте только клубы с 10 играми и более.'}
  ]
}

function mapScale(values:number[],axis:MapAxis) {
  const mean=values.reduce((a,b)=>a+b,0)/values.length
  const min=Math.min(...values),max=Math.max(...values)
  const pad=(max-min || (axis.percent?50:2))*.105
  const low=Math.max(0,min-pad), high=axis.percent?Math.min(100,max+pad):max+pad
  const position=(v:number)=>axis.lower?(high-v)/(high-low):(v-low)/(high-low)
  const format=(v:number)=>decimal(v,axis.percent?1:2)+(axis.percent?'%':'')
  return {mean,position,format,start:axis.lower?high:low,end:axis.lower?low:high}
}

let leagueObserver:ResizeObserver|undefined
function disconnectLeagueObserver(){
  leagueObserver?.disconnect()
  leagueObserver=undefined
}

const mapHref=(t?:Team,s=season)=>`#analytics/${s.id}${t?'/'+t.code:''}`
function leagueSwitch(active:'map'|'schedule'|'forecast',team:Team) {
  const map=mapHref(team),schedule=scheduleHref(team),forecast=forecastHref(team)
  const upcoming=season.upcoming.length>0
  return sectionSwitch('Аналитика лиги',{map,schedule,forecast}[active],[
    {label:'Карта силы клубов',short:'Карта силы',icon:'chart',href:map,id:'map-power'},
    {label:'Сложность календаря',short:'Календарь',icon:'calendar',href:schedule,id:'map-schedule'},
    {label:upcoming?'Прогноз таблицы':'Итоги сезона',short:upcoming?'Прогноз':'Итоги',icon:'trend',href:forecast,id:'map-forecast'}
  ])
}
function updateLeagueLinks(team:Team) {
  el<HTMLAnchorElement>('#map-power').href=mapHref(team)
  el<HTMLAnchorElement>('#map-schedule').href=scheduleHref(team)
  el<HTMLAnchorElement>('#map-forecast').href=forecastHref(team)
}

function leagueAnalytics(root:HTMLElement,code?:string) {
  const teams=season.teams
  const modes=powerMapModes(season)
  let selected=teams.indexOf(teams.find(t=>t.code===code)??teams.find(t=>t.name==='Югра')??teams[0])
  const clubs=teams.map((t,i)=>`<option value="${i}" ${i===selected?'selected':''}>${h(t.name)}</option>`).join('')
  root.innerHTML=`<article class="panel box strength">
    ${leagueSwitch('map',teams[selected])}
    <div class="map-tools club-controls">
      <div class="map-tabs trend-options" role="group" aria-label="Сравнить показатели">
        ${modes.map((mode,i)=>`<button data-mode="${i}">${mode.name}</button>`).join('')}
      </div>
      <select aria-label="Показатели на карте" id="map-mode">${modes.map(mode=>`<option>${mode.name}</option>`).join('')}</select>
      <button class="map-jump">Личные встречи ${icon('arrow')}</button>
    </div>
    <div class="map-layout">
      <div id="power-map"></div>
      <aside class="club-detail">
        <div class="club-controls"><select aria-label="Клуб на карте" id="map-club">${clubs}</select></div>
        <div id="map-details"></div>
        <div class="map-club-links">
          <a id="map-dynamics">Динамика</a>
          <a id="map-opponents">Сила соперников</a>
        </div>
      </aside>
    </div>
    <div class="map-help"><small id="map-note"></small><small>Пунктир — среднее по клубам. В зелёном секторе оба показателя лучше среднего. Нажмите на эмблему, чтобы выбрать клуб.</small></div>
  </article>
  <article class="panel box meetings">
    <div class="box-title"><h2>Личные встречи</h2>
      <div class="club-controls"><select id="matrix-club" aria-label="Найти клуб в матрице">${clubs}</select>
      <button class="map-jump" id="to-club">К клубу ↓</button></div>
    </div>
    <div id="matrix"></div>
  </article>`
  const pick=el<HTMLSelectElement>('#map-club')
  const map=el('#power-map')
  const detail=el('#map-details')
  const modePicker=el<HTMLSelectElement>('#map-mode')
  modePicker.onchange=()=>showMode(modePicker.selectedIndex)
  function clubLinks(team:Team) {
    el<HTMLAnchorElement>('#map-dynamics').href=clubHref(team,'analytics')
    el<HTMLAnchorElement>('#map-opponents').href=clubHref(team,'opponents')
  }
  function selectClub(i:number) {
    if(selected!==i) history.replaceState(null,'',mapHref(teams[i]))
    selected=i
    pick.value=String(i)
    updateLeagueLinks(teams[i])
    clubLinks(teams[i])
  }
  function showMode(index:number) {
    disconnectLeagueObserver()
    modePicker.selectedIndex=index
    const mode=modes[index]
    each('[data-mode]',b=>b.setAttribute('aria-pressed',String(Number(b.dataset.mode)===index)))
    const rows=teams.map((team,i)=>({team,i,x:mode.x.value(team),y:mode.y.value(team)}))
    const valid=rows.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))
    el('#map-note').textContent=mode.note
    if(!valid.length) {
      selectClub(selected)
      pick.onchange=()=>selectClub(+pick.value)
      map.innerHTML='<p>Пока недостаточно матчей для сравнения.</p>'
      detail.replaceChildren()
      return
    }
    const x=mapScale(valid.map(p=>p.x),mode.x),y=mapScale(valid.map(p=>p.y),mode.y)
    const mx=x.position(x.mean)*100,my=(1-y.position(y.mean))*100
    map.innerHTML=`<div class="map-y-title">↑ ${mode.y.label}${mode.y.lower?' · чем меньше, тем лучше':''}</div>
      <div class="map-field" style="--mx:${mx}%;--my:${my}%">
        <span class="map-good"></span><span class="map-weak"></span>
        <span class="map-horizontal"></span><span class="map-vertical"></span>
        <span class="map-ytop">${y.format(y.end)}</span><span class="map-yavg">${y.format(y.mean)}</span><span class="map-ybottom">${y.format(y.start)}</span>
        <span class="map-xstart">${x.format(x.start)}</span><span class="map-xavg">${x.format(x.mean)}</span><span class="map-xend">${x.format(x.end)}</span>
        ${valid.map(p=>{
          const title=`${p.team.name} · ${mode.x.label} ${x.format(p.x)} · ${mode.y.label} ${y.format(p.y)}`
          return `<i class="map-link"></i><button type="button" class="map-point${p.team.name==='Югра'?' focus-yugra':''}" aria-label="${h(title)}" data-map-id="${p.i}">${logo(p.team)}</button>`
        }).join('')}
      </div>
      <div class="map-x-title">${mode.x.label} →</div>`
    const field=el('.map-field')
    const buttons=field.querySelectorAll<HTMLButtonElement>('.map-point')
    let displayed:number|undefined
    const show=(i:number)=>{
      if(displayed===i)return
      displayed=i
      const p=rows[i],team=p.team
      buttons.forEach(b=>b.classList.toggle('inspected',Number(b.dataset.mapId)===i))
      const stat=(axis:MapAxis,scale:ReturnType<typeof mapScale>,v:number)=>{
        const delta=Number((v-scale.mean).toFixed(axis.percent?1:2))
        const quality=axis.lower?-delta:delta
        const deltaText=(delta>0?'+':'')+decimal(delta,axis.percent?1:2)+(axis.percent?' п. п.':'')
        return `<div class="map-stat"><small>${axis.label}</small>
          <div><b>${scale.format(v)}</b><strong class="${quality>0?'positive':quality<0?'negative':''}">${deltaText}</strong></div>
          <small>Среднее по лиге · <em>${scale.format(scale.mean)}</em></small>
          ${comparisonBar(v,scale.mean)}</div>`
      }
      detail.innerHTML=`<div class="map-id">${logo(team)}<div><b>${h(team.name)}</b><small>${team.all.rank}-е место · ${team.all.points} ${plural(team.all.points,'очко','очка','очков')}</small></div></div>
        ${valid.includes(p)?stat(mode.x,x,p.x)+stat(mode.y,y,p.y):'<p>У клуба пока недостаточно данных по этим показателям.</p>'}`
      clubLinks(team)
    }
    function choose(i:number) {
      selectClub(i)
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.mapId)===i)))
      show(i)
    }
    pick.onchange=()=>choose(+pick.value)
    buttons.forEach((b,j)=>{
      b.onpointerenter=e=>{if(e.pointerType==='mouse')show(valid[j].i)}
      b.onfocus=()=>show(valid[j].i)
      b.onclick=()=>choose(valid[j].i)
    })
    field.onpointerleave=()=>show(selected)
    field.addEventListener('focusout',e=>{if(!field.contains(e.relatedTarget as Node|null))show(selected)})
    choose(selected)

    // Space out neighbouring logos without losing their exact coordinates.
    function positionLogos() {
      const w=field.clientWidth,height=field.clientHeight
      const size=w<400?27:w<590?32:38
      field.style.setProperty('--diameter',size+'px')
      const occupied:{x:number,y:number}[]=[]
      const order=valid.map((p,j)=>({p,j})).sort((a,b)=>Number(b.p.team.name==='Югра')-Number(a.p.team.name==='Югра'))
      for (const {p,j} of order) {
        const ax=x.position(p.x)*w,ay=(1-y.position(p.y))*height
        let cx=ax,cy=ay
        for(let trial=0;trial<800;trial++){
          const r=5*Math.sqrt(trial),angle=trial*2.4
          cx=Math.max(size/2,Math.min(w-size/2,ax+r*Math.cos(angle)))
          cy=Math.max(size/2,Math.min(height-size/2,ay+r*Math.sin(angle)))
          if(occupied.every(pt=>Math.hypot(pt.x-cx,pt.y-cy)>=size+2))break
        }
        occupied.push({x:cx,y:cy})
        const b=buttons[j],link=b.previousElementSibling as HTMLElement
        b.style.left=cx+'px'
        b.style.top=cy+'px'
        const dist=Math.hypot(cx-ax,cy-ay)
        link.hidden=dist<size/2
        link.style.cssText=`left:${ax}px;top:${ay}px;width:${dist}px;transform:rotate(${Math.atan2(cy-ay,cx-ax)}rad)`
      }
    }
    positionLogos()
    leagueObserver=new ResizeObserver(positionLogos)
    leagueObserver.observe(field)
  }
  each('[data-mode]',b=>b.onclick=()=>showMode(Number(b.dataset.mode)))
  showMode(0)
  meetingMatrix(teams,selected)
  el('.strength .map-jump').onclick=()=>{
    el<HTMLSelectElement>('#matrix-club').value=String(selected)
    el('#to-club').click()
  }
}

type Meeting=Game|Fixture
function meetingResult(m:Meeting) {
  if(!('a' in m)) return 'future'
  if(winner(m)===m.home) return m.extra?'extra-win':'regular-win'
  return m.extra?'extra-loss':'regular-loss'
}

function meetingMatrix(teams:Team[],initial:number) {
  const fixtures=new Map<string,Meeting[]>()
  for(const game of [...allGames(season),...season.upcoming,...(season.playoffs?.upcoming??[])]){
    const key=game.home+'|'+game.away
    if(!fixtures.has(key))fixtures.set(key,[])
    fixtures.get(key)!.push(game)
  }
  const get=(i:number,j:number)=>fixtures.get(teams[i].name+'|'+teams[j].name)??[]
  const categories={
    'regular-win':'Победа','extra-win':'Победа в ОТ или по буллитам',
    'extra-loss':'Поражение в ОТ или по буллитам','regular-loss':'Поражение',future:'Предстоит'
  }
  const score=(m:Meeting)=>'a' in m?finalScore(m):'·'
  const label=(m:Meeting)=>'a' in m?result(m).trim():`${m.day} · ${m.home} — ${m.away} · Предстоит`
  const grid=el('#matrix')
  grid.classList.toggle('has-playoffs',!!season.playoffs?.matches.length)
  grid.style.setProperty('--clubs',String(teams.length))
  const pick=el<HTMLSelectElement>('#matrix-club')
  grid.innerHTML=`<div class="matrix-help"><small>Регулярный чемпионат и плей-офф. Строка — хозяева, столбец — гости. Цвет показывает результат хозяев. Выберите счёт, чтобы закрепить пару.${[...fixtures.values()].some(list=>list.length>1)?' Звёздочкой отмечены пары с несколькими играми на одной площадке. Показан последний счёт.':''}</small>
    <div class="matrix-legend">${Object.entries(categories).map(([cls,text])=>`<span><i class="${cls}"></i>${text}</span>`).join('')}</div></div>
    <div id="meetings-detail" aria-live="polite"></div>
    <div class="matrix-scroll"><table aria-label="Матрица личных встреч"><thead><tr>
      <th scope="col">Хозяева ↓ <span>Гости →</span></th>
      ${teams.map(t=>`<th scope="col" class="${t.name==='Югра'?'ugra-axis':''}" title="${h(t.name)}" aria-label="${h(t.name)}">${logo(t)}</th>`).join('')}
      </tr></thead><tbody>
      ${teams.map((home,i)=>`<tr><th scope="row" class="${home.name==='Югра'?'ugra-axis':''}"><a href="${clubHref(home)}">${logo(home)}${h(home.name)}</a></th>
        ${teams.map((away,j)=>{
          if(i===j)return '<td class="same-club">—</td>'
          const [m,...more]=get(i,j)
          if(!m)return '<td aria-label="Нет в календаре"></td>'
          return `<td><button class="${meetingResult(m)}" data-home="${i}" data-away="${j}" aria-label="${h(label(m))}" tabindex="-1">${score(m)}${more.length?'*':''}</button></td>`
        }).join('')}</tr>`).join('')}
      </tbody></table></div>`
  const scroll=el('.matrix-scroll')
  const detail=el('#meetings-detail')
  const table=el<HTMLTableElement>('.matrix-scroll table')
  const headers=table.rows[0].cells
  const button=(i:number,j:number)=>table.rows[i+1]?.cells[j+1]?.querySelector('button')
  let active:HTMLButtonElement|undefined
  let pinned=false
  function show(i:number,j:number) {
    const target=button(i,j)
    if(!target) return
    if(active) {
      active.tabIndex=-1
      active.classList.remove('matrix-selected')
      table.rows[Number(active.dataset.home)+1].classList.remove('matrix-row')
      headers[Number(active.dataset.away)+1].classList.remove('matrix-col')
    }
    active=target
    target.tabIndex=0
    target.classList.add('matrix-selected')
    headers[j+1].classList.add('matrix-col')
    table.rows[i+1].classList.add('matrix-row')
    const match=(m:Meeting)=>{
      const played='a' in m
      const url=played?reportHref(season,m):`https://online.vhlru.ru/online/${m.game}.html`
      const value=played?score(m)+' '+h(m.extra):h(m.time||(m.game?'Онлайн':'Предстоит'))
      const line=`<small>${h(m.day)}${m.round?` · ${stageLabel(m)}`:''}</small><span>${h(m.home)} <b>${value}</b> ${h(m.away)}</span>${m.game?icon('external'):''}`
      const info=m.game?externalLink(url,line,'matrix-game'):`<div class="matrix-game">${line}</div>`
      return played||m.round?info:`<div>${info}<a class="preview-link" href="${clubHref(teams[i],'games')}/${fixtureKey(teams[i],m)}">Превью →</a></div>`
    }
    const series=seriesHref({s:season,t:teams[i]},{s:season,t:teams[j]})
    const meetings=[...get(i,j),...get(j,i)].sort((a,b)=>fixtureDay(season,b)-fixtureDay(season,a))
    detail.innerHTML=`<div>${meetings.map(match).join('')}
      <a class="series-link" href="${series}">Вся история встреч</a></div>
      <button class="map-jump" ${pinned?'':'hidden'}>Открепить</button>`
    detail.querySelector('button')!.onclick=()=>{pinned=false;show(i,j)}
  }
  function findClub(jump:boolean) {
    const i=+pick.value
    const recent=allGames(season).find(m=>m.home===teams[i].name)??season.upcoming.find(m=>m.home===teams[i].name)
    if(!recent) return
    const j=teams.findIndex(t=>t.name===recent.away)
    pinned=false
    show(i,j)
    if(jump)el('.meetings').scrollIntoView({block:'start'})
    if(active) {
      scroll.scrollTop=active.offsetTop-scroll.clientHeight/2
      scroll.scrollLeft=active.offsetLeft-scroll.clientWidth/2-headers[0].offsetWidth/2
    }
  }
  pick.onchange=()=>findClub(false)
  el('#to-club').onclick=()=>findClub(true)
  function cell(event:Event) {
    const b=(event.target as Element).closest<HTMLButtonElement>('[data-home]')
    if(!b) return
    const i=Number(b.dataset.home),j=Number(b.dataset.away)
    if(event.type==='click') pinned=!pinned||b!==active
    else if(pinned||b===active) return
    show(i,j)
  }
  table.onpointerover=e=>{if(e.pointerType==='mouse')cell(e)}
  table.onclick=cell
  table.onkeydown=e=>{
    const b=e.target as HTMLButtonElement
    if(!b.hasAttribute('data-home'))return
    let i=Number(b.dataset.home),j=Number(b.dataset.away)
    if(e.key==='Escape'){pinned=false;show(i,j);return}
    const di=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')
    const dj=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')
    if(!di&&!dj)return
    e.preventDefault()
    do {i+=di;j+=dj} while(i>=0&&j>=0&&i<teams.length&&j<teams.length&&!button(i,j))
    if(!button(i,j))return
    pinned=true
    show(i,j)
    active?.focus({preventScroll:true})
    active?.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  findClub(false)
}
