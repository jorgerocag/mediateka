import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

test('MKV conserva AAC, adapta la pista AC-3 predeterminada y elimina la copia al cerrar',async t=>{
  try{
    for(const tool of ['ffmpeg','ffprobe'])execFileSync(tool,['-version'])
  }catch{return t.skip('Requiere FFmpeg y FFprobe')}
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-test-'))
  t.after(()=>fs.rm(dir,{force:true,recursive:true}))
  process.env.MEDIATEKAHOME=dir
  const {respond}=await import('./service.js')
  const {preparedFile}=await import('./playback.js')
  const request=(route,method='GET',headers={})=>respond(new Request('http://localhost/'+route,{method,headers}))
  for(const name of ['aac','ac3']){
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=160x90:d=1',
      '-f','lavfi','-i','sine=duration=1','-map','0:v','-map','1:a','-map','1:a',
      '-c:a:0','aac','-c:a:1',name,'-disposition:a:0','0','-disposition:a:1','default',path.join(dir,name+'.mkv')])
  }
  const {items}=await (await respond(new Request('http://localhost/library',{
    method:'POST',headers:{'x-mediateka':'1'},body:JSON.stringify({action:'add',type:'movies',dir})
  }))).json()
  assert.equal(items.length,2)
  for(const item of items){
    const key=randomUUID(),query='?id='+item.id+'&session='+key
    const audio=method=>request('audio'+query,method,{'x-mediateka':'1'})
    assert.equal((await request('audio'+query,'POST')).status,403)
    const result=await (await audio('POST')).json()
    if(item.title.toLowerCase()==='aac'){
      assert.deepEqual(result,{})
      continue
    }
    assert.equal(result.converted,true)
    const file=preparedFile(item,key)
    const response=await request('play'+query,'GET',{range:'bytes=10-19'})
    assert.equal(response.status,206)
    assert.equal((await response.arrayBuffer()).byteLength,10)
    assert.equal((await audio('DELETE')).status,204)
    await assert.rejects(fs.stat(file),{code:'ENOENT'})
    assert.equal((await request('play'+query)).status,404)
    assert.equal((await request('play?id='+item.id,'HEAD')).status,200)
  }
})
