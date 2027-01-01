type Venue = 'all' | 'home' | 'away'
type Stats = Record<'rank'|'games'|'w'|'otw'|'sw'|'sl'|'otl'|'l'|'points'|'blank'|'clean'|'gf'|'ga'|'penalty'|'drawn', number>
type Team = Record<Venue, Stats> & {
  name: string, city?: string, logo?: string, coach?: string, code:string, winPoints?:number,
  ranks:(number|null)[], players:Player[], photoSource?:string,
  power: Record<'pp'|'ppGoals'|'ppRate'|'ppLost'|'pk'|'pkLost'|'pkRate'|'pkGoals', number>
}
type Goal = [signedPeriod:number,seconds:number,kind:'eq'|'pp'|'sh'|'ps'|'other']
type Game = {tournament?:string,source?:string,day: string, home: string, away: string, a: number, b: number, extra: string, game?: string, time?:string, goals?:Goal[], technical?:string, periods?:PeriodReport, attendance?:number, goalVideo?:GoalVideo, arena?:{name:string,seats:number,population:number}, round?:number}
type Fixture = Pick<Game,'day'|'home'|'away'|'game'|'round'|'tournament'|'source'> & {time:string}
type Season = {outside?:{url:string,games:Meeting[]},id: string, label: string, teams: Team[], matches: Game[], upcoming:Fixture[], days:string[], forecast?:ForecastSnapshot,winPoints?:number,playoffs?:Playoffs}
const maximum=(item:Season|Team)=>item.winPoints??2
const winner=(g:Game)=>g.technical??(g.a>g.b?g.home:g.away)
const earned=(item:Season|Team,name:string,g:Game)=>winner(g)===name?(g.extra?2:maximum(item)):g.extra?1:0
const finalScore=(m:Game,home=true)=>m.technical?((m.technical===m.home)===home?'+:−':'−:+'):home?m.a+':'+m.b:m.b+':'+m.a
const el = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!
const each = (q: string, fn: (item: HTMLElement) => void) => document.querySelectorAll<HTMLElement>(q).forEach(fn)
const escapeHtml = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const paths: Record<string,string> = {
  list:'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',
  play:'M7 4v16l13-8z',
  picture:'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1Zm-1 14 5-5 4 4 4-5 5 5M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
  undo:'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12',
  reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  plus:'M12 5v14M5 12h14',
  copy:'M9 8h11v13H9zM5 16H3V3h11v2',
  edit:'m4 15 11-11 5 5-11 11-6 1zM13 6l5 5',
  chart:'M3 3v18h18M7 16v-4m5 4V5m5 11V9',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  history:'M3 4v5h5M3.5 9a9 9 0 1 1 .7 7.5M12 7v5l3.5 2',
  trend:'m3 17 6-6 4 4 8-9m-6 0h6v6',
  star:'m12 2 3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1Z',
  compare:'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
  athlete:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2Z',
  shield:'M12 2c3 2 6 3 9 3v6q0 7-9 11-9-4-9-11V5c3 0 6-1 9-3Z',
  external:'M6 18 18 6M6 6h12v12',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18',
  moon:'M21 14A9 9 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z',
  settings:'M10 2h4l.6 2.4 2 .9 2.2-1.2 2.8 3-1.4 2.2.5 2.1 2.1 1.2-1 3.9-2.5.1-1.4 1.7.4 2.4-3.6 1.7-1.7-1.9h-2l-1.7 1.9-3.6-1.7.4-2.4-1.4-1.7-2.5-.1-1-3.9 2.1-1.2.5-2.1-1.4-2.2 2.8-3 2.2 1.2 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  users:'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM16 3.5a4 4 0 0 1 0 7.5M18 15a4 4 0 0 1 4 4v2',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  down:'m6 9 6 6 6-6', arrow:'M12 4v16m-6-6 6 6 6-6',
  search:'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9v.4',
  trophy:'M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 6 5 6m11-6h4q0 6-5 6m-5 4v3l-4 3h8l-4-3',
  target:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 6-6m-2 2V5l4-4v3h3l-4 4Z',
  close:'m6 6 12 12M6 18 18 6',
}
const icon = (key: string) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`
each('[data-icon]', node => node.outerHTML = icon(node.dataset.icon!))
type League = { updated:string, seasons: Season[], articles: Record<string,{title:string,date:string,id:string}[]> }
interface Window { leagueSnapshot?: League, leagueRange?:[number,number] }
let data: League
const select = el<HTMLSelectElement>('#season')
const query = el<HTMLInputElement>('#query')
const modal = el<HTMLDialogElement>('dialog')
let seasons: Season[]
let season: Season
let view = 'clubs'
let venue: Venue = 'all'
let category = 0
let pair = [0, 1]

function read(key: string) {
  try { return localStorage.getItem('vhl-' + key) } catch { return null }
}
function remember(key: string, value: string) {
  try { localStorage.setItem('vhl-' + key, value) } catch { /* Private browsing */ }
}
const favorites = new Set<string>(JSON.parse(read('stars') || '[]'))
// Keep official names as keys for fixtures, statistics, news and favourites.
let showOutside=read('outside')==='on'
let tuHockey = read('tu-hockey') === 'on'
const flowerName = 'ХК Цветочек'
const flowerLogo = 'tu-hockey.png'
const displayText = (text:string) => tuHockey ? text.replace(/(?<![\p{L}\p{N}-])АКМ(?![\p{L}\p{N}-])/gu,flowerName) : text
const h = (text:string) => escapeHtml(displayText(text))
const clubSearch = (name:string) => tuHockey && name==='АКМ' ? name+' '+flowerName : name
function theme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  const button = el('#theme')
  button.title = dark ? 'Светлая тема' : 'Тёмная тема'
  button.setAttribute('aria-label', button.title)
  button.innerHTML = icon(dark ? 'sun' : 'moon')
}
theme(read('theme') === 'dark')
function toggleTheme() {
  const dark = !document.documentElement.classList.contains('dark')
  theme(dark)
  remember('theme', dark ? 'dark' : 'light')
}
el('#theme').onclick = toggleTheme
el('#settings').onclick = () => {
  const original = seasons[0].teams.find(team=>team.name==='АКМ')?.logo
  const dark = document.documentElement.classList.contains('dark')
  show(`<div class="settings">
    <h2 id="modal-title">Настройки</h2>
    <label class="setting">${icon('moon')}Тёмная тема
      <input type="checkbox" role="switch" id="dark-mode" ${dark?'checked':''}></label>
    <label class="setting">${icon('calendar')}Матчи вне ВХЛ
      <input type="checkbox" role="switch" id="outside-games" aria-describedby="outside-help" ${showOutside?'checked':''}></label>
    <p id="outside-help">Товарищеские матчи и турниры клубов ВХЛ в календарях и карточках. На таблицу и статистику ВХЛ они не влияют.</p>
    <label class="setting">${icon('shield')}Режим TU HOCKEY
      <input type="checkbox" role="switch" id="tu-hockey" aria-describedby="tu-preview" ${tuHockey?'checked':''}></label>
    <div id="tu-preview">
      <span>${original?`<img alt="" src="logos/${escapeHtml(original)}">`:''}АКМ</span>
      <span aria-hidden="true">→</span>
      <span><img alt="" src="logos/${flowerLogo}">${flowerName}</span>
    </div>
    <p>Меняются только название и эмблема клуба. Настройки сохраняются в этом браузере.</p>
  </div>`)
  el<HTMLInputElement>('#dark-mode').onchange = toggleTheme
  const mode = el<HTMLInputElement>('#tu-hockey')
  const outside=el<HTMLInputElement>('#outside-games')
  mode.onchange=outside.onchange=()=>{
    tuHockey = mode.checked
    showOutside=outside.checked
    remember('outside',showOutside?'on':'off')
    remember('tu-hockey',tuHockey?'on':'off')
    if (clubPage.hidden) render()
    else {
      const top = window.scrollY
      openRoute()
      window.scrollTo(0,top)
    }
  }
}

function metrics(team: Team, venue: Venue) {
  const s = team[venue]
  const wins = s.w + s.otw + s.sw
  return { ...s, ...team.power, wins, lostPoints: maximum(team)*s.games - s.points,
    diff: s.gf - s.ga, gfAvg: s.gf/s.games, gaAvg: s.ga/s.games,
    winRate: 100*wins/s.games, efficiency: 100*s.points/(maximum(team)*s.games), minAvg: s.penalty/s.games,
    net: s.drawn - s.penalty }
}
type Key = keyof ReturnType<typeof metrics>
const columns: Record<Key, [string,string]> = {
  rank:['№','Место по данным ВХЛ'], games:['И','Сыграно матчей'], w:['В','Победы в основное время'],
  otw:['ВО','Победы в овертайме'], sw:['ВБ','Победы по буллитам'], sl:['ПБ','Поражения по буллитам'],
  otl:['ПО','Поражения в овертайме'], l:['П','Поражения в основное время'], points:['О','Очки'],
  lostPoints:['Потеряно','Потерянные очки'],
  gf:['ЗШ','Заброшено шайб'], ga:['ПШ','Пропущено шайб'], diff:['+/-','Разница шайб'],
  gfAvg:['ЗШ/И','Заброшено за матч'], gaAvg:['ПШ/И','Пропущено за матч'],
  blank:['Ибз','Матчи без заброшенных шайб'], clean:['СМ','Сухие матчи'],
  wins:['Всего В','Все победы'], winRate:['% В','Доля побед'], efficiency:['% О','Доля возможных очков'],
  pp:['Бол','Попытки в большинстве'], ppGoals:['ЗШБ','Заброшено в большинстве'],
  ppRate:['% Б','Реализация большинства'], ppLost:['ПШБ','Пропущено в большинстве'],
  pk:['Мен','Попытки соперника в большинстве'], pkLost:['ПШМ','Пропущено в меньшинстве'],
  pkRate:['% М','Нейтрализация большинства соперника'], pkGoals:['ЗШМ','Заброшено в меньшинстве'],
  penalty:['Штр','Штрафные минуты'], drawn:['ШтрС','Штрафные минуты соперников'],
  minAvg:['Штр/И','Штрафных минут за матч'], net:['Баланс','Минуты соперников минус свои'],
}
const tabs: {name:string, keys: Key[], sort: Key}[] = [
  {name:'Турнирная таблица', keys:['games','w','otw','sw','sl','otl','l','gf','ga','diff','points','lostPoints'], sort:'points'},
  {name:'Атака и оборона', keys:['games','gf','ga','diff','gfAvg','gaAvg','clean','blank'], sort:'gfAvg'},
  {name:'Спецбригады', keys:['games','pp','ppGoals','ppRate','ppLost','pk','pkLost','pkRate','pkGoals'], sort:'ppRate'},
  {name:'Дисциплина', keys:['games','penalty','minAvg','drawn','net'], sort:'minAvg'}
]
const lower = ['rank','lostPoints','ga','gaAvg','sl','otl','l','blank','ppLost','pkLost','penalty','minAvg']
let order: Key | 'name' = 'points'
let asc = false
function format(key: Key, val: number) {
  if (!Number.isFinite(val)) return '—'
  if (['ppRate','pkRate','efficiency','winRate'].includes(key)) return val.toFixed(1).replace('.',',') + '%'
  if (key.endsWith('Avg')) return val.toFixed(2).replace('.',',')
  return (['net','diff'].includes(key) && val > 0 ? '+' : '') + val
}
const clubLogoFile=(t:Team)=>tuHockey && t.name==='АКМ' ? flowerLogo : t.logo
function logo(t:Team) {
  const file=clubLogoFile(t)
  return file ? `<img class="logo" alt="" src="logos/${escapeHtml(file)}">` :
    `<span class="logo initial">${h(t.name.slice(0,1))}</span>`
}
function matches(t: Team, v: Venue) {
  return season.matches.filter(m => (v !== 'away' && t.name === m.home) || (v !== 'home' && t.name === m.away))
}
const won = (t: Team, m: Game) => winner(m)===t.name
const result = (m: Game) => `${m.day} · ${m.home} ${finalScore(m)} ${m.extra} ${m.away}`
function form(t: Team) {
  return recentGames(t, venue).slice(0,5).reverse().map(m =>
    `<span title="${stageLabel(m)} · ${h(result(m))}" class="${won(t,m)?'win':'loss'}">${won(t,m)?'В':'П'}</span>`).join('')
}
function plural(n: number, one: string, few: string, many: string) {
  return n%100 >= 11 && n%100 <= 14 ? many : n%10 === 1 ? one : [2,3,4].includes(n%10) ? few : many
}
function leaders() {
  const cards = [
    ['Лидер чемпионата','trophy','points','очко','очка','очков'],
    ['Лучшая атака','target','gf','шайба','шайбы','шайб'],
    ['Сухие матчи','shield','clean','матч','матча','матчей']
  ] as const
  el('#leaders').innerHTML = cards.map(([title, symbol, key, one, few, many]) => {
    const t = season.teams.reduce((best,next) => next.all[key] > best.all[key] ? next : best)
    const value = t.all[key]
    return `<button class="card ${symbol}" data-team="${season.teams.indexOf(t)}">
      <span class="eyebrow">${icon(symbol)}${title}</span>
      <strong>${h(t.name)}</strong>
      <span class="metric"><b>${value}</b> ${plural(value,one,few,many)}</span>${logo(t)}</button>`
  }).join('')
}

function visibleTeams() {
  const q = query.value.toLowerCase().trim()
  return season.teams.map((team,index) => ({team,index,stats:metrics(team,venue)}))
    .filter(({team}) => (view !== 'favorites' || favorites.has(team.name)) &&
      (clubSearch(team.name) + ' ' + (team.city || '')).toLowerCase().includes(q))
    .sort((a,b) => {
      const diff = order === 'name' ? displayText(a.team.name).localeCompare(displayText(b.team.name),'ru') : a.stats[order]-b.stats[order]
      return (asc ? diff : -diff) || a.stats.rank - b.stats.rank
    })
}
function head(key: Key | 'name') {
  const [label, title] = key === 'name' ? ['Клуб','Название клуба'] : columns[key]
  const active = order === key
  return `<th scope="col" class="${key}" ${active?`aria-sort="${asc?'ascending':'descending'}"`:''}>
    <button data-sort="${key}" title="${title}">${label}${active?icon('arrow'):''}</button></th>`
}
const compact = matchMedia('(max-width: 760px)')
function table() {
  if(inAttendance())return attendanceTable()
  const teams = visibleTeams()
  const showForm = category === 0
  const keys: Key[] = compact.matches && showForm
    ? ['games','points','lostPoints','diff','w','otw','sw','sl','otl','l','gf','ga'] : tabs[category].keys
  el('#listing thead').innerHTML = `<tr><th scope="col" class="rank" title="${order==='points'?columns.rank[1]:'Номер строки'}">№</th>${head('name')}${keys.map(head).join('')}
    ${showForm?'<th title="Последние пять матчей, последний справа">Форма</th>':''}<th aria-label="Избранное"></th></tr>`
  el('#listing tbody').innerHTML = teams.map(({team:t,index,stats:s},row) => {
    const fav = favorites.has(t.name)
    const name = h(t.name)
    const label = (fav ? 'Убрать из избранного' : 'В избранное') + ' · ' + name
    return `<tr data-team="${index}" class="${t.name==='Югра'?'yugra':''} ${champion(season,t)?'gold':''}">
      <td class="rank">${order==='points'?s.rank:row+1}</td>
      <td class="name"><a href="#club/${season.id}/${t.code}">${logo(t)}<span>${name}</span>${cupFor(season,t)}</a></td>
      ${keys.map(key => `<td class="${key} ${key===order?'sorted':''} ${key==='diff'||key==='net' ? s[key]>0?'positive':s[key]<0?'negative':'':''}">${format(key,s[key])}</td>`).join('')}
      ${showForm?`<td><div class="form">${form(t)}</div></td>`:''}
      <td><button class="star" data-star="${index}" aria-pressed="${fav}" aria-label="${label}" title="${label}">${icon('star')}</button></td>
    </tr>`
  }).join('')
  el('#empty').hidden = !!teams.length
  el('#empty').textContent = query.value.trim() ? 'Клуб не найден. Попробуйте другое название или город.' :
    'В этом сезоне нет избранных клубов. Нажмите на звезду рядом с клубом в таблице.'
  el<HTMLButtonElement>('#csv').disabled = !teams.length
  el('.hint').textContent = showForm ? maximum(season)+' × число сыгранных матчей − набранные очки = потерянные очки. Форма за 5 матчей, включая плей-офф · В — победа, П — поражение. Последняя игра справа.' + (season.playoffs?.champion?' Жёлтым выделен победитель плей-офф.':'') :
    keys.slice(1).map(k => columns[k].join(' — ')).join('  ·  ')
}
function highlightView(page:string) {
  each('[data-view]', b => b.setAttribute('aria-pressed', String(b.dataset.view === page)))
}
function render() {
  const compare = view === 'compare'
  highlightView(view)
  document.title=leagueTitle
  el('h1').textContent = compare ? 'Сравнение клубов' : view === 'favorites' ? 'Избранные клубы' : 'Статистика клубов'
  const {teams, matches} = season
  el('#subtitle').innerHTML = `Регулярный чемпионат <em></em> ${teams.length} ${plural(teams.length,'клуб','клуба','клубов')} <em></em> ${matches.length} ${plural(matches.length,'матч','матча','матчей')}`
  el<HTMLAnchorElement>('#source').href = `https://vhlru.ru/stats/teams/${season.id}/`
  el('#stage-nav').innerHTML=view==='clubs'?stageSwitch('#standings/'+season.id,playoffHref(season)):''
  el('#leaders').hidden = view !== 'clubs'
  el('#listing').hidden = compare
  el('#comparison').hidden = !compare
  if (compare) return comparison()
  const crowd=inAttendance()
  el('#attendance-filter').hidden=!crowd
  if(!crowd)el('#attendance-filter').replaceChildren()
  el('#listing').classList.toggle('attendance',crowd)
  el('#attendance-tab').hidden=view!=='clubs'
  el('#attendance-tab').setAttribute('aria-pressed',String(crowd))
  if (view === 'clubs'&&!crowd) leaders()
  each('[data-category]', b => b.setAttribute('aria-pressed', String(!crowd && Number(b.dataset.category) === category)))
  each('[data-venue]', b => b.setAttribute('aria-pressed', String(b.dataset.venue === venue)))
  el('#venue').hidden = crowd || category === 2
  table()
}
function show(content: string) {
  el('#details').innerHTML = content
  modal.showModal()
  modal.scrollTop = 0
}
function comparisonBar(left:number,right:number) {
  if(!Number.isFinite(left)||!Number.isFinite(right)||left<0||right<0) return ''
  const total=left+right
  return `<span class="series-bar" aria-hidden="true">${total?`<i style="width:${100*left/total}%"></i>`:''}</span>`
}
function splitStat(label:string,left:number,right:number,options:{
  format?:(value:number)=>string, className?:string, better?:number, bar?:boolean
}={}) {
  const {format=String,className='',better=0,bar=true}=options
  const value=(n:number,best:boolean)=>`<b${best?' class="best"':''}>${Number.isFinite(n)?format(n):'—'}</b>`
  return `<div class="split-stat ${className}">${value(left,better>0)}<span>${label}</span>${value(right,better<0)}
    ${bar?comparisonBar(left,right):''}</div>`
}
function comparisonHref() {
  return '#compare/'+season.id+'/'+pair.map(i=>season.teams[i].code).join('/')
}
function comparison() {
  const [a,b] = pair.map(i => metrics(season.teams[i],'all'))
  const keys: Key[] = ['rank','games','points','lostPoints','efficiency','wins','winRate','gf','ga','diff','gfAvg','gaAvg','clean','ppRate','pkRate','penalty','minAvg']
  el('#comparison').innerHTML = `<div class="pair">${pair.map((id,i) =>
    `<label>${logo(season.teams[id])}<select aria-label="Клуб ${i+1}">${season.teams.map((t,j) =>
      `<option value="${j}" ${j===id?'selected':''} ${j===pair[1-i]?'disabled':''}>${h(t.name)}</option>`).join('')}</select></label>`).join('<b>и</b>')}</div>
    <small class="comparison-note">Длина полосы показывает величину показателя. Лучший результат подчёркнут.</small>
    ${keys.map(k => {
      const value=(s:typeof a)=>(k==='ppRate'&&!s.pp)||(k==='pkRate'&&!s.pk)?NaN:s[k]
      const left=value(a),right=value(b)
      const better=k==='games'||format(k,left)===format(k,right)?0:(left-right)*(lower.includes(k)?-1:1)
      return splitStat(columns[k][1],left,right,{className:'versus',format:n=>format(k,n),better,bar:k!=='rank'&&k!=='diff'})
    }).join('')}
    ${pairMeetings(season.teams[pair[0]],season.teams[pair[1]])}`
  el('.pair').querySelectorAll('select').forEach((input,i) => {
    input.onchange = () => {
      pair[i] = +input.value
      history.replaceState(null,'',comparisonHref())
      comparison()
    }
  })
}
function navigate(page: string) {
  if(page==='compare'){
    location.hash=comparisonHref()
    return
  }
  if (page === 'history') {
    if (location.hash === '#history') openRoute()
    else location.hash = 'history'
    return
  }
  routeVersion++
  el('#archive-status').hidden=true
  if(clubPage.hidden&&location.hash.startsWith('#history'))history.replaceState(null,'',location.pathname+location.search)
  if(/^#(standings|compare|attendance)\//.test(location.hash)) history.replaceState(null,'',location.pathname+location.search)
  if (page === 'cards') {
    location.hash = 'cards/' + season.id + (activeTeam ? '/' + activeTeam.code : '')
    return
  }
  if (page === 'leaders' || page === 'analytics' || page === 'calendar') {
    location.hash = page==='leaders'?leaderHref(season,location.hash.startsWith('#playoffs/')||!!playerRoute()?.post):page+'/'+season.id
    return
  }
  if (!el('#club').hidden) {
    el('.season').hidden=false
    leaveClub()
    location.hash = ''
  }
  view = page
  query.value = ''
  render()
}
function exportCsv() {
  const keys = tabs[category].keys
  const rows = visibleTeams().map(({stats,team},row) => {
    const name = /^[=+@-]/.test(team.name) ? "'" + team.name : displayText(team.name)
    return [String(order==='points'?stats.rank:row+1),name,...keys.map(k => format(k,stats[k]))]
  })
  rows.unshift(['№','Клуб',...keys.map(k => columns[k][1])])
  downloadRows(rows,tabs[category].name+'-'+venue)
}
function downloadRows(rows:string[][],name:string) {
  const text = rows.map(row => row.map(cell => '"' + cell.replaceAll('"','""') + '"').join(';')).join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\uFEFF',text], {type:'text/csv;charset=utf-8'}))
  link.download = `ВХЛ-${season.label.replace('/','-')}-${name}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
function updateLeagueTimestamp(){
  el('#updated').textContent = 'Данные на ' + new Date(data.updated).toLocaleString('ru-RU',
    {day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'}) + ' МСК'
}
function startLeague(snapshot:League) {
  data = snapshot
  seasons = [...data.seasons]
  season = seasons[0]
  compact.onchange = () => table()
  initArchive()
  updateLeagueTimestamp()
  document.body.classList.remove('loading')
  render()
  window.addEventListener('hashchange',openRoute)
  openRoute()
}
select.onchange = ()=>chooseSeason()
el('#tabs').innerHTML = tabs.map((t,i) => `<button data-category="${i}">${t.name}</button>`).join('')
el('#tabs').insertAdjacentHTML('beforeend','<button id="attendance-tab">Посещаемость</button>')
el('#attendance-tab').onclick=()=>{
  if(!inAttendance())location.hash=attendanceHref(season)
}
each('[data-view]', b => b.onclick = () => navigate(b.dataset.view!))
each('[data-category]', b => b.onclick = () => {
  if(inAttendance()){
    history.replaceState(null,'','#standings/'+season.id)
    el('#tabs').scrollLeft=0
  }
  category = Number(b.dataset.category)
  if (category === 2) venue = 'all'
  order = tabs[category].sort
  asc = lower.includes(order)
  el('#listing .scroll').scrollLeft = 0
  render()
})
each('[data-venue]', b => b.onclick = () => { venue = b.dataset.venue as Venue; render() })
el('main').onclick = event => {
  const target = event.target as Element
  const star = target.closest<HTMLElement>('[data-star]')
  const team = target.closest<HTMLElement>('[data-team]')
  const sort = target.closest<HTMLElement>('[data-sort]')
  if (star) {
    const name = season.teams[Number(star.dataset.star)].name
    if (favorites.has(name)) favorites.delete(name)
    else favorites.add(name)
    remember('stars',JSON.stringify([...favorites]))
    table()
  } else if (team && !target.closest('a')) {
    location.hash=team.querySelector('a')?.hash||clubHref(season.teams[Number(team.dataset.team)])
  }
  else if (sort) {
    const key = sort.dataset.sort as typeof order
    asc = order === key ? !asc : lower.includes(key) || key === 'name'
    order = key
    table()
  }
}
query.oninput = table
el('#csv').onclick = ()=>inAttendance()?attendanceCsv():exportCsv()
el('#legend').onclick = () => inAttendance()?attendanceHelp():show(`<h2 id="modal-title">Обозначения</h2>
  <dl><dt>№</dt><dd>${order==='points'?columns.rank[1]:'Номер строки'}</dd>${tabs[category].keys.map(k => `<dt>${columns[k][0]}</dt><dd>${columns[k][1]}</dd>`).join('')}</dl>
  <small>При сортировке по очкам показано место по данным ВХЛ. При любой другой сортировке строки нумеруются с единицы.</small>`)
el('.close').onclick = () => modal.close()
modal.onclick = e => { if (e.target === modal) modal.close() }

function checkedLeague(snapshot:League | undefined): League {
  if (!snapshot || !Number.isFinite(Date.parse(snapshot.updated)) ||
      !Array.isArray(snapshot.seasons) || !snapshot.seasons.length || !snapshot.articles ||
      !snapshot.seasons.every(s=>Array.isArray(s.teams) && s.teams.length>=2 &&
        Array.isArray(s.days) && Array.isArray(s.matches) && Array.isArray(s.upcoming) &&
        s.teams.every(t=>t.name && t.code && t.all && t.home && t.away && t.power &&
          Array.isArray(t.players) && Array.isArray(t.ranks)))) {
    throw Error('Некорректный снимок статистики')
  }
  return snapshot
}

async function snapshotRange(start:number,end:number){
  const response=await fetch('./snapshot.js',{headers:{Range:'bytes='+start+'-'+end},signal:AbortSignal.timeout(30000)})
  if(!response.ok)throw Error('HTTP '+response.status)
  // Preview servers may send the whole file. Slice bytes before decoding Cyrillic.
  const bytes=new Uint8Array(await response.arrayBuffer())
  const block=response.status===206?bytes:bytes.subarray(start,end+1)
  if(block.length!==end-start+1)throw Error('Неполный блок снимка')
  return new TextDecoder().decode(block)
}

async function loadLeague() {
  const status = el('#load-status')
  const local = location.protocol === 'file:'
  let snapshot: League | undefined
  if (!local) {
    try {
      const response = await fetch('./league.json', {
        cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(10000)
      })
      if (!response.ok) throw Error('HTTP '+response.status)
      snapshot = checkedLeague(await response.json())
    } catch (error) {
      console.warn('Не удалось получить league.json',error)
    }
  }
  status.hidden = local || !!snapshot
  if (!snapshot) {
    try {
      if(!local && window.leagueRange){
        snapshot = checkedLeague(JSON.parse(await snapshotRange(...window.leagueRange)))
      }else{
        await new Promise<void>((resolve,reject) => {
          const script = document.createElement('script')
          script.src = './snapshot.js'
          script.onload = () => resolve()
          script.onerror = reject
          document.head.append(script)
        })
        snapshot = checkedLeague(window.leagueSnapshot)
      }
      status.textContent = 'Не удалось загрузить актуальные данные. Показана резервная копия на дату, указанную в шапке.'
    } catch {
      status.hidden = false
      status.textContent = 'Статистика недоступна. Попробуйте перезагрузить страницу позже.'
      return
    }
  }
  startLeague(snapshot)
}
