import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

test('El escritorio importa solo la carpeta elegida y recuerda la biblioteca',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-app-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  process.env.MEDIATEKAHOME=path.join(dir,'datos')
  const {respond}=await import('./service.js')
  const request=(route,choose,change)=>respond(new Request('mediateka://app/'+route,change?{
    method:'POST',headers:{'X-Mediateka':'1'},body:JSON.stringify(change)
  }:{}),choose)
  const add={action:'add',type:'books',dir:path.join(dir,'invalid')}
  const cancel=async()=>undefined
  assert.equal((await request('folders',cancel)).status,404)
  assert.equal((await request('library',cancel,add)).status,204)
  await fs.writeFile(path.join(dir,'Libro.epub'),'epub')
  const result=await (await request('library',async()=>dir,add)).json()
  assert.equal(result.items[0].title,'Libro')
  const saved=JSON.parse(await fs.readFile(path.join(process.env.MEDIATEKAHOME,'folders.json'),'utf8'))
  assert.deepEqual(saved,[{dir:await fs.realpath(dir),type:'books'}])
  assert.equal((await request('play?id='+result.items[0].id,cancel)).status,404)
})
