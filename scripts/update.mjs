import { load } from 'cheerio'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { collectPlayers, news } from './club-data.mjs'
import { positions } from './positions.mjs'
import { collectPlayoffs, playoffId } from './playoffs.mjs'
import { collectReports } from './reports.mjs'
import { friendshipGames } from './friendship.mjs'
import { calendarVideos } from './goal-video.mjs'

const videoKeys=new Map()

const source = 'https://vhlru.ru'
const path = 'data/league.json'
const directory = 'data/logos'
await mkdir(directory, { recursive: true })
const cached = JSON.parse(await readFile(path, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return 'null'
  throw error
}))

async function get(url, image = false) {
  const target = new URL(url, source)
  assert.equal(target.origin, source)
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(30000), redirect: 'error' })
      if (!response.ok) throw Error(`${target} — HTTP ${response.status}`)
      if (!image) {
        const $=load(await response.text())
        if(target.pathname.startsWith('/calendar/'))calendarVideos($,videoKeys)
        return $
      }
      const buffer = Buffer.from(await response.arrayBuffer())
      assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', String(target))
      return buffer
    } catch (error) {
      if (attempt === 3) throw error
      await delay(1500 * attempt)
    }
  }
}

const normalize = str => str.replace(/\s+/g, ' ').trim()
const names = new Map([['Металлург Нк','Металлург'], ['Сокол Кр','Сокол'], ['ХК Кристалл С','Кристалл']])
const nameOf = text => names.get(normalize(text)) ?? normalize(text)

async function clubs() {
  const $ = await get('/teams/')
  const clubs = new Map()
  for (const item of $('.club_item')) {
    const name = normalize($(item).find('.club_item__title').text())
    const city = normalize($(item).find('.club_item__area').text())
    const id = $(item).closest('a').attr('href').match(/^\/teams\/(\d+)\/$/)[1]
    const logo = id + '.png'
    const url = $(item).find('img').attr('src')
    const file = `${directory}/${logo}`
    const old = cached?.seasons[0].teams.find(team => team.logo === logo)
    if (old?.image !== url || !await readFile(file).catch(() => null)) {
      await writeFile(file, await get(url, true))
    }
    clubs.set(name, { city, logo, image: url })
  }
  assert(clubs.size >= 16, 'Список клубов неполон')
  return clubs
}

const general = 'И В ВО ВБ ПБ ПО П О Ибз И"0" ЗШ ПШ Штр ШтрС'
const special = 'И Бол ЗШ %Б ПШБ Мен ПМШ %М ШМ'
async function table(id, type, header = general) {
  const $ = await get(`/stats/teams/${id}/${type}/`)
  const cells = row => $(row).children().toArray().map(el => normalize($(el).text()))
  const rows = new Map()
  const labels = cells($('.table-teams thead tr'))
  assert.equal(labels.slice(2).join(' '), header, `ВХЛ изменила столбцы ${type}`)
  for (const row of $('.table-teams tbody tr')) {
    const [rank, name, ...values] = cells(row)
    assert.equal(values.length, labels.length - 2)
    assert(values.every(val => /^\d+([.,]\d+)?$/.test(val)), `${type}: ${name} ${values}`)
    rows.set(nameOf(name), [Number(rank), ...values.map(val => Number(val.replace(',', '.')))])
  }
  assert(rows.size >= 16, `Нет полной статистики ${id}/${type}`)
  return rows
}

function stats([rank, games, w, otw, sw, sl, otl, l, points, blank, clean, gf, ga, penalty, drawn]) {
  assert.equal(w + otw + sw + sl + otl + l, games)
  assert.equal(2 * (w + otw + sw) + sl + otl, points)
  return { rank, games, w, otw, sw, sl, otl, l, points, blank, clean, gf, ga, penalty, drawn }
}

async function calendar(id, teams) {
  const $ = await get(`/calendar/${id}/0/`)
  const matches = [], upcoming = [], codes = new Map()
  // The calendar removes the start time once play begins. Keep the last
  // announced time for series that straddle a refresh.
  const prior = cached?.seasons.find(s => s.id === id)
  const times = new Map([...(prior?.matches ?? []), ...(prior?.upcoming ?? [])]
    .filter(m => m.game && m.time).map(m => [m.game, m.time]))
  for (const option of $('option')) {
    const code = $(option).attr('value')?.match(/^\/calendar\/\d+\/0\/(\d+)\/$/)?.[1]
    if (code) codes.set(nameOf($(option).text()),code)
  }
  for (const el of $('.calendar-page__match')) {
    const day = normalize($(el).closest('.calendar-page__day').find('.calendar-page__day-date').text()).toLowerCase()
    const find = field => normalize($(el).find('.calendar-page__match-' + field).text())
    const [home, away] = $(el).find('.calendar-page__match-team-name').toArray().map(node => nameOf($(node).text()))
    assert(teams.has(home) && teams.has(away), `Неизвестный клуб: ${home} — ${away}`)
    if ($(el).closest('.calendar-page__group--code-future').length) {
      const game = $(el).find('.calendar-page__match-detail-link').attr('href')?.match(/online\/(\d+)\.html/)?.[1]
      upcoming.push({day, home, away, time: find('date-time') || times.get(game) || '', game})
      continue
    }
    const score = find('score_total').match(/^(\d+)\s*:\s*(\d+)$/)
    if (!score || score[1] === score[2]) continue
    const game = $(el).find('.calendar-page__match-detail-link').attr('href')?.match(/idgame=(\d+)/)?.[1]
    matches.push({ day, home, away, a: +score[1], b: +score[2], extra: find('score_type'), game, time: times.get(game) })
  }
  return {matches, upcoming, codes}
}

async function season({id, label}, directory, current) {
  console.log(`Загрузка сезона ${label}`)
  const all = await table(id, 'standings')
  const home = await table(id, 'home')
  const away = await table(id, 'road')
  const power = await table(id, 'powerplay-gf', special)
  const {matches, upcoming, codes} = await calendar(id, all)
  const teams = []
  for (const [name, values] of all) {
    const total = stats(values)
    const atHome = stats(home.get(name))
    const onRoad = stats(away.get(name))
    const [, games, pp, ppGoals, ppRate, ppLost, pk, pkLost, pkRate, pkGoals] = power.get(name)
    const played = matches.filter(m => m.home === name || m.away === name)
    const message = `${label} · ${name}: разделы ВХЛ расходятся, повторите обновление позже`
    assert.equal(games, total.games, message)
    for (const field of ['games','points','gf','ga']) {
      assert.equal(total[field], atHome[field] + onRoad[field], message)
    }
    assert.equal(played.length, total.games, message)
    assert.equal(played.filter(m => m.home === name).length, atHome.games, message)
    const wins = played.filter(m => (m.home === name) === (m.a > m.b)).length
    const goals = played.reduce((sum, m) => sum + (m.home === name ? m.a : m.b), 0)
    assert.equal(wins, total.w + total.otw + total.sw, message)
    assert.equal(goals, total.gf, message)
    const club = directory.get(name)
    const city = club?.city ?? ({'Торпедо-Горький':'Нижний Новгород','Ростов':'Ростов-на-Дону','Челны':'Набережные Челны'})[name]
    assert(codes.has(name), name)
    teams.push({ name, code:codes.get(name), ...club, city, all: total, home: atHome, away: onRoad,
      power: { pp, ppGoals, ppRate, ppLost, pk, pkLost, pkRate, pkGoals } })
  }
  console.log(`${teams.length} клубов, ${matches.length} матчей`)
  const days = positions(teams,matches)
  for (const team of teams) await collectPlayers(get,id,team,current)
  return { id, label, teams, matches, upcoming, days }
}

const $ = await get('/stats/teams/')
const regular = $('option').toArray().flatMap(option => {
  const id = $(option).attr('value')?.match(/^\/stats\/teams\/(\d+)\/$/)?.[1]
  const year = normalize($(option).text()).match(/^(\d\d\/\d\d) \| Регулярный чемпионат$/)?.[1]
  return id && year ? [{id, label: '20' + year}] : []
}).slice(0, 2)
assert.equal(regular.length, 2)
const directoryByName = await clubs()
const seasons = []
for (const item of regular) {
  const archive = seasons.length && !process.argv.includes('--all') && cached?.seasons[1]?.id === item.id && cached.seasons[1].days
  seasons.push(archive ? cached.seasons[1] : await season(item, directoryByName, !seasons.length))
}
// Closed editions are attached from data/playoffs at build time. Refresh the
// current edition as soon as the league publishes its separate tournament ID.
for (const s of seasons) {
  const id=playoffId($,s.label)
  if(!id)continue
  if(s!==seasons[0] && (s.playoffs?.champion || await readFile('data/playoffs/'+s.id+'.json').catch(e=>{
    if(e.code!=='ENOENT')throw e
  })))continue
  s.playoffs=await collectPlayoffs(async path=>{await delay(260);return get(path)},id,s)
}
const cupSeason=seasons.find(s=>s.id==='1430')
if(cupSeason){
  const previous=cached?.seasons.find(s=>s.id===cupSeason.id)?.friendship
  cupSeason.friendship=await friendshipGames(previous)
}
await collectReports(seasons,process.argv.includes('--all'),undefined,videoKeys)
const namesInLeague = new Set(seasons.flatMap(s=>s.teams.map(t=>t.name)))
const articles = await news(get,namesInLeague,process.argv.includes('--all') ? {} : cached?.articles)
await writeFile(path + '.tmp', JSON.stringify({ updated: new Date().toISOString(), seasons, articles }))
await rename(path + '.tmp', path)
