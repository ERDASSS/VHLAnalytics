import { readFile, writeFile, copyFile, cp } from 'node:fs/promises'
const font = 'node_modules/@fontsource-variable/inter/'
const data = JSON.parse(await readFile('data/league.json', 'utf8'))
const html = await readFile('src/index.html', 'utf8')
await cp('data/logos', 'dist/logos', { recursive: true })
for (const name of ['style.css', 'weave.svg']) await copyFile('src/' + name, 'dist/' + name)
await copyFile('logo/yugra-ornament.svg', 'dist/yugra-ornament.svg')
for (const lang of ['latin', 'cyrillic']) {
  await copyFile(font + `files/inter-${lang}-wght-normal.woff2`, `dist/${lang}.woff2`)
}
await copyFile(font + 'LICENSE', 'dist/Inter-LICENSE.txt')
// Inline the snapshot so the same build works on file:// and in a bucket subfolder.
const json = JSON.stringify(data, (key, val) => key === 'image' ? undefined : val).replaceAll('<', '\\u003c')
await writeFile('dist/index.html', html.replace('<!-- snapshot -->', () => json))
console.log('Готово: dist/index.html')
