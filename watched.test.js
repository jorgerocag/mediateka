import test from 'node:test'
import assert from 'node:assert/strict'
import {describe} from './describe.js'
import {watchList,watchedState,seasonsOf} from './public/watched.js'

test('Se conservan los vistos anteriores y se distinguen pendientes y sin marcar',()=>{
  const storage={watched:'["uno"]'}
  const watched=watchList(storage)
  const items=[{id:'uno'},{id:'dos'}]
  assert.equal(watched.get('uno'),'seen')
  assert.equal(watched.get('dos'),'none')
  watched.mark(items,'pending')
  assert.equal(watchedState(items,watchList(storage)).label,'Pendiente')
  watched.mark(items,'none')
  assert.equal(watchedState(items,watchList(storage)).label,'Sin marcar')
  watched.mark(items,'seen')
  assert.equal(watchedState(items,watched).label,'Vista')
  items.push({id:'nuevo'})
  assert.equal(watched.get('nuevo'),'none')
  assert.deepEqual(watchedState(items,watched),{count:2,pending:0,value:'mixed',label:'En curso'})
  assert.equal(watchedState([{id:'uno',book:true}],watched).label,'Leído')
})

test('Un capítulo pendiente no convierte al resto de la serie en pendiente',()=>{
  const watched=watchList({})
  const items=[{id:'a'},{id:'b'}]
  watched.mark([items[0]],'pending')
  assert.equal(watchedState(items,watched).label,'1 pendiente')
  assert.equal(watchedState([items[1]],watched).value,'none')
})

test('Agrupa por temporada del archivo o carpeta y separa especiales de episodios sin temporada',()=>{
  const files=['Serie S00E01','Serie 1x01','Serie/Temporada 1/02','Serie/Season 2/03','Serie/S03/04','Serie/Piloto']
  const seasons=seasonsOf(files.map(file=>describe(file+'.mp4','series')))
  assert.deepEqual([...seasons.keys()],[0,1,2,3,null])
  assert.equal(seasons.get(1).length,2)
})
