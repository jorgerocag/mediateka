import test from 'node:test'
import assert from 'node:assert/strict'
import {epubCover} from './epub.js'
import {describe,scan} from './library.js'
import http from 'node:http'
import {Readable,Writable} from 'node:stream'
import {finished} from 'node:stream/promises'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'

test('Títulos y episodios',()=>{
  assert.equal(describe('Luna (2023).1080p.mp4','auto').title,'Luna')
  assert.equal(describe('Mi.Serie.S02E04.mkv','auto').title,'Mi Serie')
  assert.equal(describe('Mi Serie 2x04.mp4','auto').number,4)
  assert.equal(describe('Serie/Temporada 1/01.mp4','series').title,'Serie')
})
test('Biblioteca y lectura parcial',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  process.env.MEDIATEKAHOME=path.join(dir,'.mediateka')
  const file=path.join(dir,'Sol (2025).mp4')
  const ffmpeg=(()=>{try{execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=red:s=320x180:d=2',file]);return true}catch{return false}})()
  if(!ffmpeg)await fs.writeFile(file,'0123456789')
  let handler
  const mock=t.mock.method(http,'createServer',fn=>{handler=fn;return {listen(){}}})
  await import('./server.js')
  mock.mock.restore()
  async function request(url,body,range){
    const req=Object.assign(Readable.from(body?[JSON.stringify(body)]:[]),{url,method:body?'POST':'GET',headers:{host:'127.0.0.1:'+(process.env.PORT||3210),'x-mediateka':'1',...(range?{range}:{})}})
    const chunks=[]
    const res=Object.assign(new Writable({write(c,enc,next){chunks.push(c);next()}}),{setHeader(){},writeHead(s){this.statusCode=s}})
    await handler(req,res)
    await finished(res)
    return {code:res.statusCode,bytes:Buffer.concat(chunks)}
  }
  const {items}=JSON.parse((await request('/library',{action:'add',dir,type:'auto'})).bytes)
  assert.equal(items.length,1)
  const id=items[0].id
  const part=await request('/play?id='+id,null,'bytes=2-6')
  assert.equal(part.code,206)
  assert.deepEqual(part.bytes,(await fs.readFile(file)).subarray(2,7))
  if(ffmpeg)assert.equal((await request('/cover?id='+id)).bytes.readUInt16BE(),0xffd8)
  assert.equal(JSON.parse((await request('/library',{action:'remove',dir:await fs.realpath(dir)})).bytes).items.length,0)
  await fs.access(file)
  await fs.writeFile(path.join(dir,'1984.epub'),'book')
  await fs.writeFile(path.join(dir,'1984.JPG'),'cover')
  const books=JSON.parse((await request('/library',{action:'add',dir,type:'books'})).bytes).items
  assert.equal(books.length,1)
  assert.equal(books[0].title,'1984')
  assert.equal(books[0].book,true)
  assert.equal((await request('/cover?id='+books[0].id)).bytes.toString(),'cover')
  assert.equal((await request('/play?id='+books[0].id)).code,404)
  await fs.copyFile('test-data/cover3.epub',path.join(dir,'1984.epub'))
  const embedded=await request('/cover?id='+books[0].id)
  assert.equal(embedded.bytes.readUInt32BE(),0x89504e47)
})

test('Detección automática y carpetas de portadas',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const titles=async type=>[...(await scan([{dir,type}])).files.values()]
  await fs.writeFile(path.join(dir,'Dune.png'),'cover')
  assert.equal((await titles('auto')).length,0)
  assert.equal((await titles('books'))[0].title,'Dune')
  await fs.writeFile(path.join(dir,'Dune.PDF'),'book')
  await fs.writeFile(path.join(dir,'Sol.mp4'),'movie')
  const items=await titles('auto')
  assert.equal(items.length,2)
  assert.equal(items.find(i=>i.book).art,path.join(dir,'Dune.png'))
  assert.equal((await titles('movies')).length,1)
  assert.equal((await titles('books')).length,1)
})

test('Portada EPUB 2 sin servidor y archivo dañado',async()=>{
  const file=new Blob([await fs.readFile('test-data/cover2.epub')])
  const cover=await epubCover(file)
  assert.equal(cover.type,'image/png')
  assert.equal(await epubCover(new Blob(['incompleto'])),undefined)
})
