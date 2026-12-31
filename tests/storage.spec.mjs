import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { execFileSync } from 'node:child_process'

test('При открытии получаем новый JSON, при сбое показываем резервный снимок',async ({page})=>{
  const data = JSON.parse(await readFile('dist/league.json','utf8'))
  let requests = 0, backups = 0
  const server = createServer(async (req,res)=>{
    const file = req.url.replace(/^\/site\//,'')
    if (file==='league.json') {
      requests++
      if(requests===3) return res.writeHead(503).end()
      if(requests===4) return res.writeHead(200).end('{}')
      data.seasons[0].teams[0].all.points = 110+requests
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'public,max-age=3600'})
      return res.end(JSON.stringify(data))
    }
    if(file==='snapshot.js') backups++
    if(!/^(?:logos\/)?[\w-]+\.\w+$/.test(file)) return res.writeHead(404).end()
    const bytes=await readFile('dist/'+file).catch(()=>null)
    if(!bytes) return res.writeHead(404).end()
    const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'}
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'})
    res.end(bytes)
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try {
    const url=`http://127.0.0.1:${server.address().port}/site/index.html`
    const points=page.locator('tbody .points').first()
    await page.goto(url)
    await expect(points).toHaveText('111')
    await page.goto('about:blank')
    await page.goto(url)
    await expect(points).toHaveText('112')
    expect(backups).toBe(0)
    for (let i=0;i<2;i++) {
      await page.reload()
      await expect(page.locator('#load-status')).toContainText('резервная копия')
      await expect(points).toBeVisible()
    }
    await page.reload()
    await expect(points).toHaveText('115')
    await expect(page.locator('#load-status')).toBeHidden()
    expect(requests).toBe(5)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('Архив запрашивает только нужный диапазон, поддерживает и полный ответ',async({page})=>{
  const snapshot=await readFile('dist/snapshot.js')
  const ranges=[]
  await page.route('https://vhl.test/**',async route=>{
    const file=new URL(route.request().url()).pathname.slice(1)
    if(file!=='snapshot.js')return route.fulfill({path:'dist/'+file})
    const range=route.request().headers().range
    ranges.push(range)
    if(ranges.length===2)return route.fulfill({body:snapshot})
    const [,start,end]=range.match(/^bytes=(\d+)-(\d+)$/).map(Number)
    await route.fulfill({status:206,body:snapshot.subarray(start,end+1),
      headers:{'Content-Range':'bytes '+start+'-'+end+'/'+snapshot.length}})
  })
  await page.goto('https://vhl.test/index.html')
  await expect(page.locator('#season option')).toHaveCount(17)
  expect(ranges).toEqual([])
  await page.locator('#season').selectOption({label:'Сезон 2010/11'})
  await expect(page.locator('#listing tbody tr')).toHaveCount(20)
  expect(ranges).toHaveLength(1)
  const [,start,end]=ranges[0].match(/^bytes=(\d+)-(\d+)$/).map(Number)
  expect(end-start).toBeLessThan(snapshot.length/10)
  await page.goto('https://vhl.test/index.html#history')
  await expect(page.locator('#all-time')).toBeVisible()
  expect(ranges).toHaveLength(3)
})

test('Ручной режим --data-only без --cards выгружает только JSON',()=>{
  const output=execFileSync(process.execPath,['scripts/deploy.mjs','--aws','--data-only','--dry-run'],{
    env:{...process.env,BUCKET:'yugra-dry-run'}, encoding:'utf8'
  })
  expect(output.trim().split('\n')).toHaveLength(1)
  expect(output).toContain('dist/league.json s3://yugra-dry-run/league.json')
  expect(output).toContain('application/json')
})

test('GitHub OIDC отправляет только файлы сайта, главную страницу последней',()=>{
  const plan=(...flags)=>execFileSync(process.execPath,[
    'scripts/deploy.mjs','--oidc','--verify-public','--dry-run',...flags
  ],{env:{...process.env,BUCKET:'yugra-dry-run'}, encoding:'utf8'}).trim().split(/\r?\n/)
  const prefix='PUT https://storage.yandexcloud.net/yugra-dry-run/'
  expect(plan('--data-only')).toEqual([prefix+'league.json'])
  const full=plan()
  expect(full.at(-1)).toBe(prefix+'index.html')
  expect(full).toContain(prefix+'league.json')
  expect(full).toContain(prefix+'snapshot.js')
  expect(full.some(line=>line.startsWith(prefix+'logos/'))).toBe(true)
  expect(full).toContain(prefix+'logos/tile-sarov.png')
  expect(full.filter(line=>line.startsWith(prefix+'logos/')).every(line=>line.endsWith('.png'))).toBe(true)
  expect(full).toContain(prefix+'logos/ska-neva.png')
  expect(full.every(line=>line.startsWith(prefix))).toBe(true)
  expect(new Set(full).size).toBe(full.length)
})

test('После таймаута IAM повторяем обмен и сверяем JSON без токена',()=>{
  const scenario=`
    import assert from 'node:assert/strict'
    let attempts=0, uploaded
    globalThis.fetch=async (url,options)=>{
      const {hostname,pathname}=new URL(url)
      if(hostname==='issuer.example') return Response.json({value:'example-oidc'})
      if(hostname==='auth.yandex.cloud'){
        if(++attempts===1) throw new TypeError('timeout')
        return Response.json({access_token:'example-iam'})
      }
      if(hostname==='storage.yandexcloud.net'){
        assert.equal(pathname,'/yugra-dry-run/league.json')
        assert.equal(options.headers.Authorization,'Bearer example-iam')
        assert.equal(options.method,'PUT')
        uploaded=options.body
        return new Response(null)
      }
      assert.equal(hostname,'yugra-dry-run.website.yandexcloud.net')
      assert.equal(pathname,'/league.json')
      assert.equal(options.headers?.Authorization,undefined)
      return new Response(uploaded)
    }
    process.argv.push('--oidc','--data-only','--verify-public')
    await import('./scripts/deploy.mjs')
    assert.equal(attempts,2)
    assert.ok(uploaded.length)
  `
  const result=execFileSync(process.execPath,['--input-type=module','-e',scenario],{
    env:{...process.env,FORCE_COLOR:'0',BUCKET:'yugra-dry-run',GITHUB_REPOSITORY:'example/test',
      ACTIONS_ID_TOKEN_REQUEST_URL:'https://issuer.example/',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'example',
      YC_SERVICE_ACCOUNT_ID:'example'},encoding:'utf8',stdio:'pipe'
  })
  expect(result).toContain('Проверено файлов на сайте: 1')
})
