import test from 'node:test'
import assert from 'node:assert/strict'
import {groupSubtitles} from './describe.js'
import {parseSrt} from './public/subtitles.js'

const subtitleFiles=(video,names)=>groupSubtitles(names).get(video)

test('Cada episodio usa solo sus subtítulos y admite sufijos de idioma',()=>{
  const names=['Serie 1.mp4','Serie 1 extra.mp4','Serie 10.mp4','Serie 1.ES.SRT','Serie 1.extra.srt','Serie 1 extra.srt','Serie 10.srt','otro.srt']
  assert.deepEqual(subtitleFiles(names[0],names),['Serie 1.ES.SRT','Serie 1.extra.srt'])
  assert.deepEqual(subtitleFiles(names[1],names),['Serie 1 extra.srt'])
  assert.deepEqual(subtitleFiles(names[2],names),['Serie 10.srt'])
  assert.deepEqual(subtitleFiles('Sol.mkv',['Sol.mkv','Español.srt']),['Español.srt'])
})

test('SRT admite varias líneas, BOM, tildes y saltos de Windows',()=>{
  const bytes=Buffer.from('\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n¡Qué tal!\r\nOtra línea\r\n\r\n2\r\n00:00:05,000 --> 00:00:04,000\r\nNo')
  assert.deepEqual(parseSrt(bytes),[{start:1.5,end:3,text:'¡Qué tal!\nOtra línea'}])
  assert.equal(parseSrt(Buffer.from('00:01:00.000 --> 00:01:05.000\nEspañol','latin1'))[0].text,'Español')
})

test('El servicio solo entrega los SRT asignados al vídeo seleccionado',async t=>{
  const {default:fs}=await import('node:fs/promises')
  const {default:os}=await import('node:os')
  const {default:path}=await import('node:path')
  const {subtitleResponse}=await import('./subtitles.js')
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mediateka-srt-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const item={file:path.join(dir,'Sol.mp4')}
  await Promise.all(['Sol.mp4','Sol.es.srt','Luna.mp4','Luna.srt'].map(name=>fs.writeFile(path.join(dir,name),name)))
  const list=await (await subtitleResponse(item,new URLSearchParams())).json()
  assert.deepEqual(list.tracks.map(t=>t.label),['Sol.es.srt'])
  const read=track=>subtitleResponse(item,new URLSearchParams({track}))
  assert.equal(await (await read(list.tracks[0].id)).text(),'Sol.es.srt')
  assert.equal((await read('file:Luna.srt')).status,404)
  assert.equal((await read('file:../Sol.es.srt')).status,404)
})
