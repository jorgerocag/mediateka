import test from 'node:test'
import assert from 'node:assert/strict'
import {localDay,monthDays,recordViewing,dayEntries,dailyPosters,viewingLabel} from './public/calendar.js'

test('Calendario local con febrero bisiesto y cambio de año',()=>{
  assert.equal(monthDays(new Date(2024,1,1)).length,29)
  assert.equal(monthDays(new Date(2025,1,1)).length,28)
  assert.equal(localDay(monthDays(new Date(2025,12,1))[0]),'2026-01-01')
})

test('Un registro por episodio y día local, conservando las finalizaciones',()=>{
  const storage={watchStates:'[["a","seen"]]'}
  const episode={id:'a',series:true,title:'Serie',episode:'T1 · E1'}
  const date=new Date(2025,11,31,23,59)
  assert.deepEqual(dayEntries(storage,'2025-12-31'),[])
  for(const done of [false,true,false])recordViewing(storage,episode,date,done)
  recordViewing(storage,{...episode,id:'b',episode:'T1 · E2'},date,false)
  recordViewing(storage,episode,new Date(2026,0,1,0,1),false)
  assert.deepEqual(dayEntries(storage,'2025-12-31').map(e=>[e.episode,e.finished]),[['T1 · E1',true],['T1 · E2',false]])
  assert.equal(dayEntries(storage,'2026-01-01')[0].finished,false)
})

test('Una miniatura por serie, incluso si un episodio ya no está disponible',()=>{
  const first={id:'a',title:'Mar',year:'2020',episode:'T1 · E1'}
  const second={...first,id:'b',episode:'T1 · E2'}
  const library=new Map([['b',{item:{...second,series:true}}]])
  const entries=[first,second,{...first,id:'c',year:'2024'},{id:'d',title:'Mar'}]
  assert.deepEqual(dailyPosters(entries,library).map(p=>p.entry.id),['b','c','d'])
})

test('El calendario distingue el capítulo de la versión del archivo',()=>{
  const entry={episode:'[Judas] Witch Hat Atelier - S01E09 V2'}
  assert.equal(viewingLabel(entry),'Temporada 1, capítulo 9')
  assert.equal(viewingLabel({episode:'T1 · E9 V2'}),'Temporada 1, capítulo 9')
  assert.equal(viewingLabel(entry,{season:2,number:4}),'Temporada 2, capítulo 4')
  assert.equal(viewingLabel({episode:'V2'}),'Episodio')
  assert.equal(viewingLabel({episode:null}),'Película')
})
