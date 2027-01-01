// Refresh from the same origin as the rest of the site. No external API or
// credentials in the client. Never reload an editor during an edit.
async function checkCardCalendar(){
  const stage=document.querySelector<HTMLElement>('.studio')
  if(!stage||document.hidden||location.protocol==='file:'||season!==data.seasons[0])return
  try{
    const response=await fetch('./league.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)})
    if(!response.ok)return
    const next=checkedLeague(await response.json())
    if(!stage.isConnected||Date.parse(next.updated)<=Date.parse(data.updated))return
    const reset=stage.querySelector<HTMLButtonElement>('[data-action="reset"]')
    if(stage.contains(document.activeElement)||reset&&!reset.disabled){
      const notice=el<HTMLButtonElement>('#card-fresh')
      notice.hidden=false
      notice.onclick=()=>location.reload()
      return
    }
    if(next.seasons[0].id!==season.id)return location.reload()
    const y=window.scrollY
    data=next
    seasons[0]=next.seasons[0]
    updateLeagueTimestamp()
    el('#load-status').hidden=true
    openRoute()
    window.scrollTo(0,y)
  }catch{ /* Keep the last confirmed snapshot on a network failure. */ }
}
setInterval(checkCardCalendar,5*60*1000)
let periodTimer=0
function cardsPage(root:HTMLElement,code='',kind='',id=''){
  window.clearTimeout(periodTimer)
  const s=season
  const team=s.teams.find(t=>t.code===code)??s.teams.find(t=>t.name==='Югра')??s.teams[0]
  const mode:CardMode=Object.hasOwn(cardModes,kind)?kind as CardMode:'home'
  if(kind&&kind!==mode){
    id=''
    history.replaceState(null,'',cardsHref(team,mode,'',s))
  }
  const series=cardIsSeries(mode)
  const periods=mode==='periods'
  const post=isLeaguePost(mode)?mode:undefined
  const channelParam=location.hash.split('/').slice(5).at(-1)
  const channel:CardChannel=channelParam==='league'||channelParam==='yugra'?channelParam:
    read('card-channel')==='league'?'league':'yugra'
  const league=channel==='league'
  const themeNames=league?leagueThemes:cardThemes
  const channelPath=league?'/league':channelParam==='yugra'?'/yugra':''
  const zoneKey=league?'league-card-zone':'card-zone'
  const info=mode==='info'?infoKind(id):undefined
  const groups:CardGroup[]=post?postGroups(s,post):info?infoGroups(s,team,info):cardGroups(s,team,mode)
  const requested=id===info?groups[0]:groups.find(g=>g.id===id||(!post&&!info&&calendarKey(team,g.games[0])===id))
  const started=periods&&groups.find(g=>!g.past&&periodStart(s,g.games[0])<=Date.now())
  const group=requested||(periods&&(started||groups.find(g=>g.past)))||groups[0]
  const sorted=[...s.teams].sort((a,b)=>a.name.localeCompare(b.name,'ru'))
  const option=(value:string,text:string,chosen:boolean)=>`<option value="${escapeHtml(value)}" ${chosen?'selected':''}>${h(text)}</option>`
  const groupList=(past:boolean)=>{
    const rows=groups.filter(g=>g.past===past)
    return rows.length?`<optgroup label="${past?'Завершённые':'Ближайшие'}">${rows.map(g=>option(g.id,g.label,g===group)).join('')}</optgroup>`:''
  }
  let offset=(read(zoneKey)??(league?'0':'2'))==='0'?0:2
  function otherModeId(key:string){
    if(post)return ''
    if(key==='periods'&&!info&&!series&&group?.past&&!group.games[0].tournament)return group.id
    if(key==='info'&&(mode==='stats'||mode==='poster')&&group)return 'reschedule-'+group.id
    if(['stats','poster'].includes(key)){
      if(info==='reschedule')return group?.id.slice('reschedule-'.length)
      if(!info&&!series)return group?.id
    }
    return ''
  }
  el('#club-title').innerHTML='<h1>Карточки</h1><p class="league-caption">Матчи, таблицы и публикации ВХЛ</p>'
  el<HTMLAnchorElement>('#source').href='https://vhlru.ru/calendar/'+s.id+'/'
  if(!requested&&(/^(?:reschedule-)?ext-/.test(id)||id.endsWith('-ext'))){
    root.innerHTML=`<div class="panel box">
      ${showOutside?'<p>Это событие больше недоступно в календаре.</p>':
        '<p>Матчи вне ВХЛ скрыты в настройках. Включите их, чтобы открыть карточку по ссылке.</p><button id="enable-outside">Включить матчи вне ВХЛ</button>'}
      <a class="map-jump" href="${cardsHref(team,mode,'',s)}//${channel}">Выбрать другое событие</a>
    </div>`
    if(!showOutside)el('#enable-outside').onclick=()=>{
      showOutside=true
      remember('outside','on')
      openRoute()
    }
    return
  }
  root.innerHTML=`<div class="studio" data-channel="${channel}">
    <button id="card-fresh" hidden>Есть новые данные ВХЛ · Обновить карточки</button>
    <div class="panel studio-bar">
      <div class="card-channel-switch" role="group" aria-label="Канал">
        <strong>Канал</strong>
        <button data-channel="yugra" aria-pressed="${!league}">Хоккейная Югра</button>
        <button data-channel="league" aria-pressed="${league}"><img src="${window.leagueMark}" alt="">Лучшая лига мира</button>
      </div>
      <div class="studio-modes">${Object.entries(cardModes).map(([key,title],i)=>
        `<a href="${cardsHref(team,key,otherModeId(key))}" ${key===mode?'aria-current="page"':''}>
          ${icon(['shield','external','chart','clock','picture','info','trophy','users','target','calendar'][i])}${title}</a>`).join('')}</div>
      <div class="studio-pickers ${post?'post-pickers':''} ${info?'with-info':''} ${info==='notice'?'notice-only':''}">
        ${!post?`<label>Клуб<select id="card-club">${sorted.map(t=>option(t.code,t.name,t===team)).join('')}</select></label>`:''}
        ${post?`<label>${post==='standings'?'Зачёт':post==='attendance'?'Период':'Игровой день'}<select id="card-event" ${!group?'disabled':''}>
          ${groups.map(g=>option(g.id,g.label,g===group)).join('')}</select></label>
          ${isCardTable(post)?'<label>Места<select id="post-range"></select></label>':''}
          ${post==='attendance'?'<label>Сортировка<select id="post-sort"></select></label>':''}
          ${post==='fixtures'?`<label>Время<select id="card-zone">${option('2','ЕКБ · МСК +2',!!offset)+option('0','Москва',!offset)}</select></label>`:''}`
        :info?`<label>Шаблон<select id="info-template">${Object.entries(infoTemplates).map(([k,v])=>option(k,v,k===info)).join('')}</select></label>
          ${info==='notice'?'':`<label>${info==='reschedule'?'Матч':'Игрок клуба'}<select id="card-event" ${!group?'disabled':''}>
            ${info==='reschedule'?groupList(false)+groupList(true):groups.map(g=>option(g.id,g.label,g===group)).join('')}
          </select></label>`}`:`
        <label>${series?'Серия':'Матч'}<select id="card-event" ${!group?'disabled':''}>${periods?groupList(true)+groupList(false):groupList(false)+groupList(true)}</select></label>
        ${periods?'<label>Период<select id="card-period"></select></label>':
          `<label>Время<select id="card-zone">${option('2','ЕКБ · МСК +2',!!offset)+option('0','Москва',!offset)}</select></label>`}`}
        <button id="card-save" ${group?'':'hidden'} disabled>${icon('download')}Скачать PNG</button>
      </div>
      ${periods&&group?`<div class="period-feed">
        <span id="period-status" role="status"></span>
        ${externalLink(periodLink(group.id),'Трансляция ВХЛ '+icon('external'))}
        <button id="period-refresh" type="button">${icon('reset')}Обновить</button>
      </div>`:''}
    </div>
    ${!group?`<div class="panel box">${post?'В этом сезоне нет подходящих матчей. Выберите другой сезон.':'В календаре клуба нет таких игр. Выберите другой клуб или сезон.'}</div>`:
    `<div class="studio-grid">
      <article class="card-stage">
        <div class="card-sheet"><canvas id="card-canvas" aria-label="Предпросмотр карточки" title="Нажмите на текст или матч, чтобы изменить"></canvas></div>
        <div class="card-caption"><span id="card-size"></span><span>${group.past&&!post?'Архив · ':''}Нажмите на карточку для правки</span></div>
        <div id="card-alert" role="status"></div>
        ${post?`<details class="post-caption panel"><summary>Текст для поста</summary>
          <textarea aria-label="Текст для поста" readonly rows="7"></textarea>
          <button type="button" id="post-copy">${icon('copy')}Скопировать текст</button>
          <small role="status"></small></details>`:''}
      </article>
      <article class="panel editor">
        <div class="editor-heading"><div><h2>Редактор</h2><small id="card-status"></small></div>
          <button data-action="undo" aria-label="Отменить" title="Отменить">${icon('undo')}</button>
          <button data-action="redo" aria-label="Повторить" title="Повторить">${icon('undo')}</button>
          <button data-action="reset" title="Вернуть исходные данные">${icon('reset')}Сбросить</button>
        </div>
        ${!series?`<div class="theme-options" role="group" aria-label="Оформление карточки">
          ${Object.entries(themeNames).map(([key,title])=>
            `<button data-theme="${key}" aria-label="${title}"><img alt="">${title}</button>`).join('')}
        </div>`:''}
        <div id="card-fields"></div>
      </article>
    </div>`}
  </div>`
  const editor=el('.studio')
  if(channelParam==='league'||channelParam==='yugra')remember('card-channel',channel)
  editor.querySelectorAll<HTMLButtonElement>('.card-channel-switch button').forEach(button=>{
    button.onclick=()=>{
      const next=button.dataset.channel!
      if(next===channel)return
      remember('card-channel',next)
      const period=periods&&group?'auto/'+el<HTMLSelectElement>('#card-period').value+'/':''
      location.hash=cardsHref(team,mode,group?.id||'',s)+(group?'':'/')+'/'+period+next
    }
  })
  const clubChoice=el<HTMLSelectElement>('#card-club')
  if(clubChoice)clubChoice.onchange=()=>location.hash=cardsHref(s.teams.find(t=>t.code===clubChoice.value),mode,info||'')
  const template=el<HTMLSelectElement>('#info-template')
  if(template)template.onchange=()=>{
    const keepPlayer=info&&info!=='reschedule'&&template.value!=='reschedule'&&template.value!=='notice'
    const playerId=keepPlayer?group?.id.split('-')[1]:''
    location.hash=cardsHref(team,mode,template.value+(playerId?'-'+playerId:''))
  }
  if(!group)return
  const picker=el<HTMLSelectElement>('#card-event')
  if(picker)picker.onchange=()=>location.hash=cardsHref(team,mode,picker.value)
  const games=cardGames(s,team)
  const storage='card-v1-'+(league?'league-':'')+[s.id,post?'vhl':team.code,mode,group.id].join('-')
  const allBoxes=()=>games.map(m=>cardBox(s,team,m,offset))
  let calendar=allBoxes()
  const defaults=()=>forChannel(post?postDefaults(s,team,post,group,offset):
    info?infoDefaults(s,team,group,offset):cardDefaults(s,team,mode,group,offset),channel)
  let base=defaults()
  let design:CardDesign
  try{design=applyCardChanges(base,JSON.parse(read(storage)||'{}'),calendar)}
  catch{design=structuredClone(base)}
  const directTheme=publicationTheme(location.hash.split('/')[5])
  if(!series&&directTheme)design.theme=directTheme
  const periodPicker=el<HTMLSelectElement>('#card-period')
  const game=group.games[0]
  let report=periods&&'a' in game?game.periods:undefined
  function choosePeriod(value:string){
    const options=[...base.splits!,'all']
    base.period=design.period=options.includes(value)?value:'all'
    periodPicker.innerHTML=options.map(k=>option(k,periodNames[k],k===design.period)).join('')
  }
  if(periods){
    choosePeriod(location.hash.split('/')[6])
    periodPicker.onchange=()=>{
      choosePeriod(periodPicker.value)
      undo.length=redo.length=0
      renderFields()
      update(false)
    }
  }
  const canvas=el<HTMLCanvasElement>('#card-canvas')
  const saveButton=el<HTMLButtonElement>('#card-save')
  const status=el('#card-status'),alert=el('#card-alert')
  const fields=el('#card-fields')
  const caption=editor.querySelector<HTMLTextAreaElement>('.post-caption textarea')
  if(caption)el('#post-copy').onclick=async()=>{
    const feedback=el('.post-caption small')
    try{
      await navigator.clipboard.writeText(caption.value)
      feedback.textContent='Скопировано'
    }catch{
      caption.select()
      feedback.textContent='Текст выделен. Выберите «Копировать».'
    }
  }
  const undo:CardDesign[]=[],redo:CardDesign[]=[]
  let revision=0
  let thumbnailTimer=0
  let targets:CardTarget[]=[]
  let active=0
  let lastField:HTMLElement|undefined
  const current=()=>editor.isConnected
  function displayThemes(snapshot:CardDesign,version:number){
    const buttons=editor.querySelectorAll<HTMLButtonElement>('[data-theme]')
    for(const node of buttons)node.setAttribute('aria-pressed',String(node.dataset.theme===snapshot.theme))
    window.clearTimeout(thumbnailTimer)
    thumbnailTimer=window.setTimeout(()=>{
      if(!current()||version!==revision)return
      for(const node of buttons){
        const theme=node.dataset.theme as CardTheme
        void makeCard(mode,{...snapshot,theme},s,.25).then(({surface})=>{
          if(current()&&version===revision)node.querySelector('img')!.src=surface.toDataURL()
        }).catch(()=>{ /* The full preview reports missing assets. */ })
      }
    },version===1?0:170)
  }
  function historyStep(field?:HTMLElement){
    if(!field||field!==lastField){
      undo.push(structuredClone(design))
      if(undo.length>35)undo.shift()
    }
    lastField=field
    redo.length=0
  }
  function update(save=true){
    if(periods)
      history.replaceState(null,'',cardsHref(team,mode,group.id,s)+'/'+design.theme+'/'+design.period+channelPath)
    else if(post||!series&&directTheme&&save)
      history.replaceState(null,'',cardsHref(team,mode,group.id,s)+'/'+design.theme+channelPath)
    const patch=cardChanges(base,design,calendar)
    const edited=Object.keys(patch).length>0
    status.textContent=edited?'Черновик в этом браузере':info?'Шаблон · '+infoTemplates[info]:'Автозаполнение из ВХЛ'
    if(save)try{
      if(edited)localStorage.setItem('vhl-'+storage,JSON.stringify(patch))
      else localStorage.removeItem('vhl-'+storage)
    }catch{status.textContent='Не удалось сохранить черновик'}
    el<HTMLButtonElement>('[data-action="undo"]').disabled=!undo.length
    el<HTMLButtonElement>('[data-action="redo"]').disabled=!redo.length
    el<HTMLButtonElement>('[data-action="reset"]').disabled=!edited
    const version=++revision
    saveButton.disabled=true
    const snapshot=structuredClone(design)
    if(caption){
      caption.value=displayText(postCaption(snapshot))
      el('.post-caption small').textContent=''
    }
    if(!series)displayThemes(snapshot,version)
    void makeCard(mode,snapshot,s).then(({surface,missing,targets:regions})=>{
      if(!current()||version!==revision)return
      targets=regions
      canvas.width=surface.width
      canvas.height=surface.height
      canvas.getContext('2d')!.drawImage(surface,0,0)
      el('#card-size').textContent='PNG · '+canvas.width+' × '+canvas.height
      const warnings=[]
      if(missing.length)warnings.push('Не удалось загрузить изображения ('+missing.join(', ')+').')
      if(!info&&!periods&&!post&&snapshot.boxes.some(b=>!b.time||b.time==='—'))warnings.push('Время начала не указано. Его можно вписать вручную.')
      if(id&&!requested)warnings.push(info&&info!=='reschedule'?'Игрок не найден. Открыт общий шаблон.':'Событие отсутствует в календаре. Выбрано ближайшее доступное.')
      alert.textContent=warnings.join(' ')
      saveButton.disabled=periods&&!report&&!!el<HTMLButtonElement>('#period-refresh')?.disabled
    }).catch(()=>{
      if(current()&&version===revision)alert.textContent='Не удалось собрать изображение. Проверьте файлы сайта и обновите страницу.'
    })
  }
  const input=(key:string,label:string,index=-1)=>{
    const value=index<0?design.words[key]:design.boxes[index][key as keyof CardBox]
    return `<label>${label}<input type="text" autocomplete="off" data-key="${key}" data-index="${index}" value="${h(value)}"></label>`
  }
  const button=(action:string,title:string,symbol:string,disabled=false)=>
    `<button data-action="${action}" title="${title}" aria-label="${title}" ${disabled?'disabled':''}>${icon(symbol)}</button>`
  const section=(id:string,title:string,html:string,open=false)=>
    `<details id="edit-${id}" ${open?'open':''}><summary>${title}${icon('down')}</summary><div class="edit-group">${html}</div></details>`
  const pair=(a:string,b:string)=>`<div class="edit-pair">${a+b}</div>`
  const boxLabel=(box:CardBox)=>box.date+' · '+(box.home===team.name?box.away:box.home)
  function crestButton(name:string,key:string,label:string){
    return `<button type="button" class="crest-choice" data-emblem="${key}" title="Выбрать эмблему · ${h(name)}">
      ${clubEmblem(s,name)}<span>${label}<b>${h(name)}</b></span>${icon('edit')}</button>`
  }
  function crestPair(row?:PostRow){
    const box=row??design.boxes[series?active:0]
    return pair(crestButton(box.home,row?row.id+'logo0':'home','Эмблема хозяев'),
      crestButton(box.away!,row?row.id+'logo1':'away','Эмблема гостей'))
  }
  function renderSeries(){
    const boxes=design.boxes
    active=Math.min(active,boxes.length-1)
    const box=boxes[active]
    const logoSelect=(key:'home'|'away')=>`<label>${key==='home'?'Хозяева':'Гости'}<select data-key="${key}" data-index="${active}">
      ${sorted.map(t=>option(t.name,t.name,t.name===box[key])).join('')}
      ${Array.from(new Set(window.otherClubs.map(c=>c.league)),l=>`<optgroup label="${l}">${window.otherClubs.filter(c=>c.league===l).map(c=>option(c.name,c.name,c.name===box[key])).join('')}</optgroup>`).join('')}</select></label>`
    return `<div class="edit-group series-copy">
      ${pair(input('title','Заголовок'),input('accent','Цветная часть'))}
      ${pair(input('brand','Подпись'),input('zone','Часовой пояс'))}
      ${pair(input('competition','Турнир'),input('versus','Между эмблемами'))}
    </div>
    <div class="box-editor">
      <div class="box-heading"><h3>Матчи <span>${boxes.length}</span></h3>
        <button data-action="add">${icon('plus')}Добавить матч</button>
      </div>
      <div class="box-list">${boxes.map((b,i)=>`<button data-open="${i}" aria-pressed="${i===active}">
        <span>${i+1}</span>${[b.home,b.away].map(name=>clubEmblem(s,name)).join('')}<b>${h(boxLabel(b))}</b><small>${h(b.time)}</small>${icon('edit')}</button>`).join('')}</div>
      <div class="edit-group box-fields">
        <div class="box-heading"><b>Матч №${active+1}</b>
          ${button('up','Переместить выше','arrow',active===0)}
          ${button('down','Переместить ниже','arrow',active===boxes.length-1)}
          ${button('copy','Дублировать матч','copy')}
          ${button('remove','Удалить матч','close',boxes.length<=1)}
        </div>
        <label>Заполнить из календаря<select id="box-choose">
          <option value="">Выбрать матч…</option>${calendar.map((b,i)=>option(String(i),b.date+' · '+b.home+' — '+b.away,false)).join('')}
        </select></label>
        ${pair(logoSelect('home'),logoSelect('away'))}${crestPair()}
        <div class="edit-when">${input('time','Начало',active)+input('date','Дата',active)+input('weekday','День недели',active)}</div>
      </div>
    </div>`
  }
  function renderMatch(){
    const stats=mode==='stats'
    const p=design.chance
    const labels=pair(input('title','Заголовок'),input('competition',stats?'Турнир':'Сезон'))+
      (stats?input('subtitle','Подзаголовок'):'')+crestPair()+
      pair(input('home','Хозяева'),input('away','Гости'))+
      `<div class="edit-when">${input('time','Начало',0)+input('date','Дата',0)+input('zone','Часовой пояс')}</div>`+
      pair(input('place','Арена или город'),input('brand','Подпись'))+
      (stats?'':input('versus','Между эмблемами'))
    const photo=`<div class="edit-group photo-input">
        <label class="photo-upload">${icon('picture')}Своё фото<input id="card-photo" type="file" accept="image/png,image/jpeg,image/webp"></label>
        <button data-action="arena" aria-pressed="${design.image==='arena.png'}">Фото льда</button>
        <button data-action="clear-photo" aria-pressed="${!design.image}">Без фото</button>
      </div>`
    if(!stats)return section('text','Текст афиши',labels,true)+photo
    const info=group.past||group.games[0].tournament?'До дня матча, без его результата. Места в таблице расчётные.':'По результатам на дату обновления ВХЛ.'
    const help=base.outsideStats?'Учтены только предыдущие игры вне ВХЛ из календаря. Для этих матчей прогноз задаётся вручную.':
      info+' Модель Elo учитывает свой лёд, ОТ и буллиты. Прогноз доступен после 10 игр каждой команды.'
    const prediction=`<div class="odds-input">
        <label>Хозяева, %<input id="card-chance" type="number" min="0" max="100" step="1" value="${p??''}"></label>
        <input id="card-range" type="range" min="0" max="100" value="${p??50}" aria-label="Вероятность победы хозяев">
        <label>Гости, %<input id="card-away" type="number" min="0" max="100" step="1" value="${p===null?'':100-p}"></label></div>
        <small>${help}</small>
        ${input('odds','Заголовок прогноза')+input('note','Пояснение')+input('waiting','Если нет прогноза')}`
    const rows=cardStats.map((_,i)=>`<div class="edit-line">${input('home'+i,'Хозяева')+input('stat'+i,'Показатель')+input('away'+i,'Гости')}</div>`).join('')+
      '<small>Зелёным отмечены лучшие значения. Для места и пропущенных шайб лучше меньшее число. Количество игр и равные значения не выделяются.</small>'
    const form='<label class="form-check"><input type="checkbox" id="card-form" '+(design.showForm?'checked':'')+'>Показать на карточке</label>'+
      (design.showForm?input('form','Подзаголовок')+[0,1,2].map(i=>pair(input('homeForm'+i,'Хозяева · '+(i+1)),input('awayForm'+i,'Гости · '+(i+1)))).join(''):'')
    return section('text','Текст и команды',labels,true)+section('odds','Вероятность победы',prediction,true)+
      section('stats','Сравнение команд',rows)+section('form','Последние матчи',form)+photo
  }
  function renderPeriods(){
    const key=design.period!,suffix=key==='all'?'':key
    const scoreKey=periodScoreKey(key,design.words)
    const header=pair(input('title'+suffix,'Заголовок'),input('subtitle','Подзаголовок'))+crestPair()+
      pair(input('home','Хозяева'),input('away','Гости'))+
      pair(input('home'+scoreKey,'Общий счёт · хозяева'),input('away'+scoreKey,'Гости'))+
      pair(input('date','Дата',0),input('extra'+suffix,'Пометка к счёту'))
    const rows=periodMetrics.map((_,n)=>{
      const i=n+1
      return `<div class="edit-line">${input('home'+key+i,'Хозяева')+
        input('stat'+i,'Показатель')+input('away'+key+i,'Гости')}</div>`
    }).join('')
    return section('text','Текст и команды',header,true)+
      section('period-'+key,periodNames[key],rows,true)+
      section('signatures','Подписи',pair(input('brand','Подпись'),input('competition','Турнир'))+input('note','Пояснение'))
  }
  function renderInfo(){
    const w=design.words
    const move=info==='reschedule'
    const body=`<label>${move?'Комментарий':'Текст'}<textarea rows="4" data-key="message" data-index="-1" maxlength="400" placeholder="Напишите текст карточки">${h(w.message)}</textarea></label>`
    const schedule=move?crestPair()+pair(input('home','Хозяева'),input('away','Гости'))+
      pair(input('beforeDate','Прежняя дата'),input('beforeTime','Прежнее время'))+
      pair(input('afterDate','Новая дата'),input('afterTime','Новое время'))+
      '<small>Прежние дата и время взяты из календаря. Если изменилось только время, укажите его. Если новой даты пока нет, оставьте оба поля пустыми.</small>'+
      pair(input('pending','Если даты пока нет'),input('zone','Часовой пояс')):''
    const content=input('title','Заголовок')+(move?schedule:input('subject',info==='notice'?'Подзаголовок':'Кому'))+
      body+input('detail',move?'Дополнительная строка':'Дата или подпись внизу')
    const header=pair(input('brand','Подпись слева'),input('competition','Подпись справа'))+
      (move?pair(input('before','Подпись прежней даты'),input('after','Подпись новой даты'))+input('versus','Между эмблемами'):'')
    const portrait=w.portrait&&portraitCode(w.portrait)
    const photo=`<div class="photo-input">
      <label class="photo-upload">${icon('picture')}${move?'Свой фон':'Загрузить фото'}<input id="card-photo" type="file" accept="image/png,image/jpeg,image/webp"></label>
      ${move?'<button data-action="arena">Фото льда</button>':''}
      <button data-action="clear-photo" aria-pressed="${!design.image}">${move?'Без фото':portrait?'Фото из базы':'Эмблема клуба'}</button>
      ${move?'':'<button data-action="no-portrait" aria-pressed="'+(design.image==='none')+'">Только текст</button>'}
    </div>`
    const crop=!move&&design.image!=='none'&&(design.image||portrait)?portraitCrop(w):''
    return section('text',move?'Изменение расписания':'Текст карточки',content,true)+
      section('illustration',move?'Фон':'Изображение',w.portrait?portraitOptions(design):photo+crop+(!move?crestButton(w.emblem,'emblem','Эмблема клуба'):''),true)+section('signatures','Подписи',header)
  }
  function postRowLabel(row:PostRow&{rank:string}){
    const w=design.words
    const home=w[row.id+'c0']
    return row.away?home+' — '+w[row.id+'c1']:row.rank+'. '+home
  }
  function renderPost(){
    const {mode,columns}=design.post!
    const w=design.words,table=isCardTable(mode)
    const split=splitTable(design)
    const visible=split?[0,1,mode==='attendance'?crowdColumn(w):5]:columns.map((_,i)=>i)
    const cells=mode==='attendance'?columns.map((_,i)=>i):visible
    if(table){
      const ranges=postRanges(design)
      const range=el<HTMLSelectElement>('#post-range')
      range.innerHTML=ranges.map(([k,label])=>option(k,label,w.range===k)).join('')
      range.onchange=()=>{historyStep();design.words.range=range.value;redraw()}
      if(mode==='attendance'){
        const order=el<HTMLSelectElement>('#post-sort')
        order.innerHTML=crowdOrders.map((label,i)=>option(String(i),label,w.sort===String(i))).join('')
        order.onchange=()=>{historyStep();design.words.sort=order.value;redraw()}
      }
    }
    const inline=mode==='fixtures'&&w.zonePlacement==='inline'
    const zoneControl=mode==='fixtures'?'<label>Часовой пояс на карточке<select id="post-zone-placement" data-key="zonePlacement" data-index="-1">'+
      option('footer','Под колонкой времени',!inline)+option('inline','Рядом с каждым временем',inline)+'</select></label>':''
    const header=pair(input('title','Заголовок'),input('date','Дата'))+input('subtitle','Подзаголовок')+
      pair(input('brand','Канал'),input('competition','Турнир'))+
      (split||hasZoneBands(design)?pair(input('playoff','Места 1–16'),input('outside','С 17-го места')):'')+
      zoneControl+(inline?input('zone','Сокращение у времени'):'')+
      input(split&&mode==='standings'?'shortNote':'note',inline?'Пояснение к тексту поста':'Пояснение')
    const headings=table?section('columns','Названия столбцов',
      '<div class="edit-pair">'+visible.map(i=>input('col'+i,columns[i])).join('')+'</div>'):''
    const lines=postRows(design).map(r=>{
      return section('row-'+r.id,'<span>'+h(postRowLabel(r))+'</span>',(table?'':crestPair(r))+'<div class="edit-pair">'+
        (mode==='standings'?input(r.id+'rank','Место'):'')+
        cells.map(i=>input(r.id+'c'+i,columns[i])).join('')+'</div>')
    }).join('')
    const hint=hasCrowdZones(design)?'<small>Первые 16 мест определяются по выбранному показателю посещаемости.</small>':''
    return section('text','Текст карточки',hint+header,true)+headings+lines
  }
  function renderFields(){
    const opened=[...fields.querySelectorAll('details[open]')].map(d=>d.id)
    const initial=!fields.childElementCount
    const changedPeriod=periods&&fields.dataset.period!==design.period
    fields.innerHTML=post?renderPost():info?renderInfo():series?renderSeries():periods?renderPeriods():renderMatch()
    loadEmblems(fields)
    if(periods)fields.dataset.period=design.period
    if(!initial&&!changedPeriod)fields.querySelectorAll('details').forEach(d=>d.open=opened.includes(d.id))
    lastField=undefined
  }
  function redraw(){renderFields();update()}
  function focusKey(key:string){
    const target=fields.querySelector<HTMLInputElement>('[data-key="'+key+'"]')??editor.querySelector<HTMLInputElement>('#'+key)
    if(!target)return
    if(target.type==='file'){target.click();return}
    const part=target.closest('details')
    if(part)part.open=true
    target.focus({preventScroll:true})
    if(target.type==='text'||target.type==='textarea')target.select()
    target.scrollIntoView({block:'nearest'})
  }
  function choose(index:number){
    active=index
    renderFields()
    focusKey('time')
  }
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect()
    const x=(e.clientX-rect.left)*800/rect.width,y=(e.clientY-rect.top)*800/rect.width
    const region=targets.find(t=>x>=t.x&&x<t.x+t.width&&y>=t.y&&y<t.y+t.height)
    if(!region)return
    if(region.index!==undefined){
      active=region.index
      renderFields()
    }
    focusKey(region.key)
  }
  const zone=el<HTMLSelectElement>('#card-zone')
  if(zone)zone.onchange=()=>{
    const patch=cardChanges(base,design,calendar)
    offset=Number(zone.value)
    remember(zoneKey,zone.value)
    calendar=allBoxes()
    base=defaults()
    design=applyCardChanges(base,patch,calendar)
    undo.length=redo.length=0
    redraw()
  }
  fields.addEventListener('focusout',()=>{lastField=undefined})
  if(post==='attendance')fields.addEventListener('change',e=>{
    const key=(e.target as HTMLInputElement).dataset.key
    if(!key?.startsWith('r')||!key.endsWith('c'+crowdColumn(design.words)))return
    // Keep the text field stable while typing, then reconcile the editor with the new ranks.
    const shown=fields.querySelectorAll('details[id^="edit-row-"]')
    if(postRows(design).some((r,i)=>shown[i]?.id!=='edit-row-'+r.id))renderFields()
  })
  fields.oninput=e=>{
    const node=e.target as HTMLInputElement
    const {key,index}=node.dataset
    if(key&&index!==undefined){
      historyStep(node)
      if(+index<0)design.words[key]=node.value
      else{
        const box=design.boxes[+index]
        box[key as keyof CardBox]=node.value
        if(series){
          const line=el('[data-open="'+index+'"]')
          line.querySelector('b')!.textContent=displayText(boxLabel(box))
          line.querySelector('small')!.textContent=box.time
        }
      }
      if(post&&(key.endsWith('c0')||key.endsWith('c1')||key.endsWith('rank'))){
        const section=node.closest('details')
        const title=section?.querySelector('summary span')
        const row=postRows(design).find(r=>section?.id==='edit-row-'+r.id)
        if(row&&title)title.textContent=displayText(postRowLabel(row))
      }
      if(node instanceof HTMLSelectElement)renderFields()
      update()
    }else if(['card-chance','card-away','card-range'].includes(node.id)){
      historyStep(node)
      const value=Math.min(100,Math.max(0,Math.round(Number(node.value))))
      const p=design.chance=node.value===''?null:node.id==='card-away'?100-value:value
      const manualNote='Оценка автора · с учётом ОТ и буллитов'
      if(design.words.note===base.words.note||design.words.note===manualNote){
        design.words.note=p===base.chance?base.words.note:manualNote
        el<HTMLInputElement>('[data-key="note"]').value=design.words.note
      }
      el<HTMLInputElement>('#card-away').value=p===null?'':String(100-p)
      el<HTMLInputElement>('#card-chance').value=p===null?'':String(p)
      el<HTMLInputElement>('#card-range').value=String(p??50)
      update()
    }
  }
  editor.onchange=async e=>{
    const target=e.target as HTMLInputElement
    if(target.id==='photo-soften'){
      historyStep()
      design.words.soften=target.checked?'on':'off'
      update()
    }
    if(target.id==='card-form'){
      historyStep()
      design.showForm=target.checked
      redraw()
    }
    if(target.id==='box-choose'&&target.value!==''){
      historyStep()
      const box={...calendar[+target.value]}
      if(design.boxes.some((b,i)=>i!==active&&b.id===box.id))box.id='copy-'+Date.now()
      design.boxes[active]=box
      redraw()
    }
    if(target.id==='card-photo'&&target.files?.[0]){
      const file=target.files[0]
      target.value=''
      try{
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error()
        const bitmap=await createImageBitmap(file)
        if(!current()){bitmap.close();return}
        const buffer=document.createElement('canvas')
        const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height))
        buffer.width=Math.max(1,Math.round(bitmap.width*scale))
        buffer.height=Math.max(1,Math.round(bitmap.height*scale))
        const ctx=buffer.getContext('2d')!
        ctx.drawImage(bitmap,0,0,buffer.width,buffer.height)
        bitmap.close()
        historyStep()
        design.image=buffer.toDataURL('image/webp',.9)
        if(info)Object.assign(design.words,{soften:'off',zoom:'100',panX:'50',panY:'50'})
        redraw()
      }catch{alert.textContent='Выберите фото JPG, PNG или WebP до 20 МБ.'}
    }
  }
  editor.onclick=e=>{
    const node=(e.target as Element).closest('button')
    if(!node||node.disabled)return
    const {open,action,theme,emblem}=node.dataset
    if(emblem){
      const inBox=emblem==='home'||emblem==='away'
      const box=design.boxes[series?active:0]
      const current=inBox?box[emblem]:design.words[emblem]
      chooseCrest(s,current,!series&&!periods&&mode!=='stats'&&emblem!=='emblem',(name,rename)=>{
        historyStep()
        if(inBox)box[emblem]=name
        else design.words[emblem]=name
        if(emblem==='emblem')design.image=''
        if(rename)design.words[emblem.replace('logo','c')]=name
        redraw()
      })
      return
    }
    if(theme&&Object.hasOwn(cardThemes,theme)){
      if(theme===design.theme)return
      historyStep()
      design.theme=theme as CardTheme
      redraw()
      return
    }
    if(open!==undefined)return choose(+open)
    if(!action)return
    if(action==='undo'||action==='redo'){
      const prev=(action==='undo'?undo:redo).pop()
      if(!prev)return
      const opposite=action==='undo'?redo:undo
      opposite.push(design)
      design=prev
    }else{
      historyStep()
      const boxes=design.boxes
      if(action==='reset'){design=structuredClone(base);active=0}
      if(action==='clear-photo'){
        design.image=''
        if(info)Object.assign(design.words,{soften:'on',zoom:'100',panX:'50',panY:'50'})
      }
      if(action==='no-portrait')design.image='none'
      if(action==='arena')design.image='arena.png'
      if(action==='remove'&&boxes.length>1)boxes.splice(active,1)
      if(action==='up'||action==='down'){
        const to=active+(action==='up'?-1:1)
        if(boxes[to]){
          const moved=boxes.splice(active,1)[0]
          boxes.splice(to,0,moved)
          active=to
        }
      }
      if(action==='copy'||action==='add'){
        const next=calendar.slice(calendar.findIndex(b=>b.id===boxes.at(-1)!.id)+1)
          .find(b=>(b.home===team.name)===(mode==='home')&&!boxes.some(a=>a.id===b.id))
        const duplicate={...boxes[active],id:'copy-'+Date.now()}
        active=action==='add'?boxes.length:active+1
        boxes.splice(active,0,action==='add'&&next?{...next}:duplicate)
      }
    }
    redraw()
    if(action==='add'||action==='copy')focusKey('time')
  }
  saveButton.onclick=()=>{
    const range=design.post&&design.words.range!=='full'?postRanges(design).find(([id])=>id===design.words.range)?.[1]:''
    const parts=post?[cardChannels[channel],cardModes[mode],group.label,post==='attendance'?crowdOrders[+design.words.sort]:'',range,themeNames[design.theme]]:
      info?[team.name,infoTemplates[info],design.words.subject||design.words.beforeDate,themeNames[design.theme]]:
      [team.name,periods?periodNames[design.period!]:cardModes[mode],design.boxes[0].date,series?'':themeNames[design.theme],
       series?'':design.boxes[0].away===team.name?design.boxes[0].home:design.boxes[0].away]
    if(!post&&league)parts.unshift(cardChannels[channel])
    const name=parts
      .filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]/g,'-').slice(0,115)
    canvas.toBlob(blob=>{
      if(!blob){alert.textContent='Не удалось сохранить изображение.';return}
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob)
      link.download=displayText(name)+'.png'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    },'image/png')
  }
  renderFields()
  update(false)
  if(periods){
    const refresh=el<HTMLButtonElement>('#period-refresh'),message=el('#period-status')
    const beforeStart=()=>!group.past&&periodStart(s,game)>Date.now()
    const feedState=()=>{
      if(!report)return beforeStart()?'Статистика появится после первого периода.':
        'ВХЛ ещё не опубликовала сводку. Недостающие значения можно вписать.'
      const count=Object.keys(report.rows).filter(k=>k!=='all').length
      return report.final?'Данные из трансляции ВХЛ · матч завершён':
        'ВХЛ · завершено периодов: '+count+' · проверяем каждую минуту'
    }
    function schedule(){
      if(group.past||report?.final||!current())return
      window.clearTimeout(periodTimer)
      periodTimer=window.setTimeout(()=>{
        if(!current())return
        if(document.hidden||beforeStart())schedule()
        else void loadReport()
      },60000)
    }
    async function loadReport(){
      if(refresh.disabled||!current())return
      refresh.disabled=true
      message.textContent='Загружаем статистику ВХЛ…'
      try{
        const next=await requestPeriods(game)
        if(!current())return
        if(next&&JSON.stringify(next)!==JSON.stringify(report)){
          const previous=cardChanges(base,design,calendar)
          const view=design.period!,theme=design.theme
          const active=fields.contains(document.activeElement)?(document.activeElement as HTMLInputElement):undefined
          report=next
          if('a' in game&&next.final)game.periods=next
          base=periodDefaults({...base,words:{brand:base.words.brand}},s,game,next)
          design=applyCardChanges(base,previous,calendar)
          design.theme=theme
          choosePeriod(view)
          undo.length=redo.length=0
          renderFields()
          update(false)
          if(active?.dataset.key)focusKey(active.dataset.key)
        }
        message.textContent=feedState()
      }catch{
        if(current())message.textContent=report?'Нет связи с ВХЛ. Показаны сохранённые данные.':
          'Не удалось получить сводку ВХЛ. Повторите запрос или заполните поля вручную.'
      }finally{
        refresh.disabled=false
        if(current()&&!report&&canvas.width===1600)saveButton.disabled=false
        schedule()
      }
    }
    message.textContent=feedState()
    refresh.onclick=()=>void loadReport()
    if(!report&&!beforeStart())void loadReport()
    else schedule()
  }
}
