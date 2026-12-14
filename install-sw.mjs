import {copyFileSync,renameSync} from "node:fs"
renameSync('dist/dev.html','dist/index.html')
for(const src of ['192.png','512.png','THIRD_PARTY.txt'])copyFileSync(src,'dist/'+src)
import {readdirSync,writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const files=readdirSync('dist').filter(f=>f!=='sw.js')
const hash=createHash('sha256'); for(const f of files)hash.update(readFileSync('dist/'+f))
writeFileSync('dist/sw.js',`const name='volt27-${hash.digest('hex').slice(0,14)}', files=${JSON.stringify(['./',...files])}
self.oninstall=e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files)))
self.onactivate=e=>e.waitUntil(caches.keys().then(a=>Promise.all(a.filter(k=>k.startsWith('volt27-')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))
self.onfetch=e=>{if(e.request.method==='GET')e.respondWith(caches.open(name).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))}
`)
