import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { positions } from '../scripts/positions.mjs'
import { concerns } from '../scripts/club-data.mjs'

test('При равенстве очков личная встреча важнее общей разницы шайб',()=>{
  const teams=['А','Б','В'].map(name=>({name,all:{games:2,points:2,w:1,otw:0,sw:0,gf:1,ga:1}}))
  teams[1].all.gf=8
  teams[2].all.ga=8
  for (const [i,t] of teams.entries()) t.all.rank=[2,1,3][i]
  const days=positions(teams,[
    {day:'03 сентября',home:'В',away:'А',a:1,b:0},
    {day:'02 сентября',home:'Б',away:'В',a:8,b:0},
    {day:'01 сентября',home:'А',away:'Б',a:1,b:0},
  ])
  expect(days).toEqual(['01 сентября','02 сентября','03 сентября'])
  expect(teams.map(t=>t.ranks[1])).toEqual([1,2,3])
  expect(teams[2].ranks[0]).toBeNull()
})

test('У каждого клуба есть непрерывная история с первой игры и данные игроков',async()=>{
  const {seasons}=JSON.parse(await readFile('data/league.json','utf8'))
  for (const season of seasons) {
    for (const team of season.teams) {
      expect(team.ranks).toHaveLength(season.days.length)
      expect(team.ranks.at(-1)).toEqual(team.all.rank)
      const first=team.ranks.findIndex(Boolean)
      expect(team.ranks.slice(first).every(v=>v>=1 && v<=season.teams.length)).toBe(true)
      expect(team.players.some(p=>p.stats?.[0]>0)).toBe(true)
      expect(team.players.every(p=>!p.stats||p.stats.length===(p.role?24:14))).toBe(true)
    }
  }
})

test('Подбор новостей учитывает склонение и различает одноимённые клубы',()=>{
  expect(concerns('Победа над «Югрой»','Югра')).toBe(true)
  expect(concerns('Игроки ЦСК ВВС','ЦСК ВВС')).toBe(true)
  expect(concerns('Победа «Динамо-Алтай»','Динамо СПб')).toBe(false)
  expect(concerns('АКМ-Юниор','АКМ')).toBe(false)
  expect(concerns('«Горняк-УГМК»','АКМ')).toBe(false)
})
