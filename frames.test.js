import test from 'node:test'
import assert from 'node:assert/strict'
import {captureFrame} from './public/frames.js'

function preview(t){
  const video={
    duration:100,videoWidth:1920,videoHeight:1080,
    removeAttribute(name){delete this[name]},
    load(){this.released=true}
  }
  const canvas={
    getContext(){return {
      drawImage(){},
      getImageData(){return {data:new Uint8Array([video.currentTime===10?0:100,0,0,255])}}
    }},
    toBlob(callback,type){callback(new Blob(['frame'],{type}))}
  }
  globalThis.document={createElement:tag=>tag==='video'?video:canvas}
  t.after(()=>delete globalThis.document)
  return {video,canvas}
}

test('La miniatura evita un fotograma negro y mantiene las proporciones',async t=>{
  const {video,canvas}=preview(t)
  const frame=captureFrame('blob:episodio')
  assert.equal(video.muted,true)
  video.onloadedmetadata()
  assert.equal(video.currentTime,10)
  video.onseeked()
  assert.equal(video.currentTime,25)
  video.onseeked()
  assert.equal((await frame).type,'image/jpeg')
  assert.deepEqual([canvas.width,canvas.height],[800,450])
  assert.equal(video.released,true)
  assert.equal(video.src,undefined)
})

test('Un vídeo incompatible libera el reproductor y deja la miniatura por defecto',async t=>{
  const {video}=preview(t)
  const frame=captureFrame('blob:pelicula')
  video.onerror()
  assert.equal(await frame,null)
  assert.equal(video.released,true)
})
