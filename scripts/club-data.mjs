import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const clean = str => str.replace(/\s+/g,' ').trim()
const playerId = ($, row) => $(row).find('a[href^="/players/"]').attr('href')?.match(/^\/players\/(\d+)\/$/)?.[1]
const cells = ($, row) => $(row).children().toArray().map(el => clean($(el).text()))
const roles = ['Вратари','Защитники','Нападающие']
const skaters = 'Игрок # Клуб И Ш А О +/- + - Штр ШР ШБ ШМ ШО ШП РБ БВ %БВ БВ/И Вбр ВВбр %Вбр ВП/И См/И СПр БлБ'
const goalies = 'Игрок # Клуб И В П ИБ БВ ПШ ОБ %ОБ КН Ш А И"0" Штр ВП'

export function players($, club) {
  const people = new Map()
  assert.equal($('.table-players').length,3,club)
  for (const table of $('.table-players')) {
    const role = roles.indexOf(clean($(table).prev().text()))
    assert(role >= 0)
    const labels = cells($,$(table).find('thead tr'))
    assert.equal(labels.join(' '),role ? skaters : goalies)
    for (const tr of $(table).find('tbody tr')) {
      const id = playerId($,tr)
      const [name,number,team,...values] = cells($,tr)
      assert(id && !people.has(id) && name && team === club, `${club} · ${team} · ${name}`)
      assert.equal(values.length,labels.length - 3)
      const stats = values.map(value => {
        if (value === '-') return null
        if (/^\d+:\d\d$/.test(value)) return value
        assert(value && Number.isFinite(+value),`${name} · ${value}`)
        return +value
      })
      people.set(id,{id,name,number,role,stats})
    }
  }
  assert(people.size >= 10,club)
  return people
}

export function roster($, people) {
  for (const tr of $('.team_table tr:has(td)')) {
    const id = playerId($,tr)
    const [number,position,full,birth,country] = cells($,tr)
    const role = ['вратарь','защитник','нападающий'].indexOf(position)
    if (!id || role < 0) continue
    const name = full.split(' ').slice(0,2).join(' ')
    const player = people.get(id) ?? {id,name,role,number}
    Object.assign(player,{active:true,birth,country,number})
    people.set(id,player)
  }
  const coach = $('p').filter((_,e)=>clean($(e).text()).startsWith('Главный тренер')).first().find('b').text()
  return clean(coach)
}

export async function collectPlayers(get, season, team, current) {
  const people = players(await get(`/stats/players/${season}/all/${team.code}/`),team.name)
  if (current && team.logo) {
    await delay(260)
    team.coach = roster(await get(`/teams/${team.logo.split('.')[0]}/`), people)
  }
  team.players = [...people.values()]
  await delay(260)
}

// Match quoted club names, including inflected forms. Avoid e.g. «Динамо-Алтай» for «Динамо СПб».
const aliases = {
  'Югра':'югр[аыеу]|югрой', 'Звезда':'звезд[аыеу]|звездой', 'Дизель':'дизел[ьяюе]|дизелем',
  'Магнитка':'магнитк[аеуи]|магниткой', 'Олимпия':'олимпи[яию]|олимпией',
  'ХК Калуга':'калуг[аиеу]|калугой', 'Динамо СПб':'динамо (?:спб|санкт-петербург)|динамо',
  'Омские Крылья':'омски(?:е|х|м|ми) крыл(?:ья|ьев|ьям|ьях|ьями)',
  'Зауралье':'заураль[еяю]|зауральем','Горняк-УГМК':'горняк(?:а|у|е|ом)?(?:-угмк)?',
  'Южный Урал':'южн(?:ый|ого|ому|ом|ым) урал(?:а|у|е|ом)?',
  'Рязань-ВДВ':'рязан[ьи]-вдв|рязанью-вдв','Челны':'челн(?:ы|ах|ов|ам|ами)',
  'ХК Норильск':'норильск(?:а|у|е|ом)?','ХК Тамбов':'тамбов(?:а|у|е|ом)?',
  'Динамо-Алтай':'динамо-алта[йяюе]|динамо-алтаем'
}
export function concerns(title, club) {
  const name = club.toLowerCase().replace(/^хк /,'')
  const variants = aliases[club] ?? name + '(?:а|у|е|ом)?'
  const re = new RegExp(`^(?:хк )?(?:${variants})$`)
  const normalized = title.toLowerCase().replaceAll('ё','е').replace(/[–‑—]/g,'-')
  if (['акм','цск ввс','ска-вмф'].includes(name)) return new RegExp(`(?:^|[^а-я])${name}(?![а-я-])`).test(normalized)
  if (name === 'динамо спб' && /динамо.*барнаул/.test(normalized)) return false
  return [...normalized.matchAll(/[«“"]([^»”"]+)[»”"]/g)].some(m=>re.test(m[1].trim())) ||
    new RegExp(`(?:^|\\s)хк (?:${variants})(?=$|[\\s,.:!?])`).test(normalized)
}
export async function news(get, names, previous = {}) {
  const articles = Object.fromEntries([...names].map(name=>[name,[]]))
  let url = '/lenta/'
  for (let i=0; url && i<28; i++) {
    const $ = await get(url)
    assert($('.lenta__item').length, 'Не удалось прочитать ленту ВХЛ')
    for (const item of $('.lenta__item')) {
      const link = $(item).find('.lenta__item-name')
      const id = link.attr('href')?.match(/^\/lenta\/(\d+)\/$/)?.[1]
      const title = clean(link.text())
      const date = clean($(item).find('time').text())
      if (!id || !title) continue
      for (const [name,list] of Object.entries(articles)) {
        if (list.length<8 && !list.some(a=>a.id===id) && concerns(title,name)) list.push({id,title,date})
      }
    }
    if (i>=1 && Object.values(previous).some(list=>list.length) &&
      Object.entries(articles).some(([name,list])=>list.some(a=>a.id===previous[name]?.[0]?.id))) break
    url = $('.page_navigation__item--next').attr('href')
    await delay(300)
  }
  for (const [name,list] of Object.entries(articles)) {
    const combined = [...list,...(previous[name]??[])]
    articles[name] = [...new Map(combined.map(a=>[a.id,a])).values()].slice(0,8)
  }
  return articles
}
