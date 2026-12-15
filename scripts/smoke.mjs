import {app,dialog} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const testTMDB=process.argv.includes('--tmdb')
if(testTMDB)globalThis.fetch=async url=>{
  if(url.pathname==='/3/configuration')return Response.json({})
  if(url.pathname==='/3/search/movie')return Response.json({results:[]})
  if(url.pathname==='/3/search/tv')return Response.json({results:[
    {id:8,name:'Otra serie'},{id:7,name:'Serie localizada',first_air_date:'2020-03-04'}
  ]})
  assert.equal(url.pathname,'/3/tv/7')
  return Response.json({name:'Serie localizada',overview:'Sinopsis de prueba',number_of_seasons:3})
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mediateka-smoke-'))
app.setPath('userData',dir)
process.env.MEDIATEKAHOME=path.join(dir,'library')
const media=path.join(dir,'Vídeos')
fs.mkdirSync(media)
fs.copyFileSync('test-data/cover3.epub',path.join(media,'Libro.epub'))
const srt='1\n00:00:01,000 --> 00:00:04,500\n'
const source=path.join(dir,'source.srt')
fs.writeFileSync(source,srt+'Integrados')
fs.writeFileSync(path.join(media,'Serie S01E01.es.srt'),srt+'Español')
execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=red:s=320x180:d=5','-i',source,'-c:s','mov_text','-metadata:s:s:0','language=spa',path.join(media,'Serie S01E01.mp4')])
fs.copyFileSync(path.join(media,'Serie S01E01.mp4'),path.join(media,'Película.mp4'))
dialog.showOpenDialog=async()=>({filePaths:[media]})
dialog.showErrorBox=(title,error)=>{console.error(title,error);app.exit(1)}
const timeout=setTimeout(()=>{console.error('Tiempo agotado');app.exit(1)},30000)
app.on('browser-window-created',(_,win)=>{
  const web=win.webContents
  web.on('console-message',event=>console.log(event.message))
  web.once('did-finish-load',async()=>{
    try{
      const run=script=>web.executeJavaScript(script)
      async function waitFor(expression){
        for(let i=0;i<100;i++){
          if(await run(expression))return
          await new Promise(resolve=>setTimeout(resolve,100))
        }
        throw Error(expression+' '+await run('document.body.innerText'))
      }
      await waitFor('!!document.querySelector("#hero button")')
      await run('document.querySelector("#hero button").click(); document.querySelector("#add").click()')
      await waitFor('document.querySelectorAll(".card").length===3')
      await waitFor('[...document.querySelectorAll(".card img")].filter(i=>i.naturalWidth).length===3')
      await run(`document.querySelector('nav button:nth-child(4)').click()
        const search=document.querySelector('input[type=search]')
        search.value='Libr'
        search.dispatchEvent(new Event('input'))
        document.querySelector('.card').click()`)
      await waitFor('document.querySelector("#info .book img")?.naturalWidth>0')
      assert.equal(await run('document.querySelector("#library").hidden && !document.querySelector("dialog[open]")'),true)
      await run('document.querySelector("#back").click()')
      await waitFor('document.querySelector("#detail").hidden')
      assert.equal(await run('document.querySelector("input[type=search]").value'),'Libr')
      assert.equal(await run('document.activeElement.className'),'card')
      await run('history.forward()')
      await waitFor('document.querySelector("#title")?.textContent==="Libro"')
      await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))')
      await waitFor('document.querySelector("#detail").hidden')
      await run('document.querySelector("nav button:nth-child(2)").click();document.querySelector(".card").click()')
      await waitFor('document.querySelector("#info video")?.duration>4')
      assert.equal(await run('document.querySelector("#title").textContent'),'Película')
      await run('history.back()')
      await waitFor('document.querySelector("#detail").hidden && !document.querySelector("video")')
      await run('document.querySelector("nav button:nth-child(3)").click()')
      console.log('Páginas de libro y película, búsqueda y navegación verificadas')
      if(testTMDB){
        await run(`document.querySelector('#settings').click()
          document.querySelector('#credential').value='prueba'
          document.querySelector('#connect').requestSubmit()`)
        await waitFor('document.querySelector("#sync").textContent.includes("2 sin coincidencia")')
        await run(`document.querySelector('#preferences').close()
          document.querySelector('.card').click()
          document.querySelector('#identify').click()`)
        await waitFor('document.querySelectorAll("#suggestions button").length===2')
        await run(`document.querySelector('#match-title').value='Serie localizada'
          document.querySelector('#match-year').value='2020'
          document.querySelector('#match-form').requestSubmit()`)
        await waitFor('document.querySelectorAll("#suggestions button").length===2')
        await run('document.querySelector("#suggestions button:last-child").click()')
        await waitFor('!document.querySelector("#matcher").open && document.querySelector("#title").textContent==="Serie localizada"')
        assert.equal(await run('document.querySelector("#identify").textContent'),'Cambiar ficha de TMDB')
        console.log('Identificación manual verificada')
        let requests=0
        globalThis.fetch=async()=>{requests++;throw Error('Sin conexión')}
        await new Promise(resolve=>{
          web.once('did-finish-load',resolve)
          web.reload()
        })
        await waitFor('document.querySelector("#title")?.textContent==="Serie localizada"')
        assert.equal(requests,0)
        console.log('Ficha recuperada sin conexión')
      }
      if(!testTMDB)await run('document.querySelector(".card").click()')
      await waitFor('document.querySelector("#library").hidden && !!document.querySelector("#info video")')
      if(testTMDB)await waitFor('document.querySelector(".metadata").textContent.includes("Sinopsis de prueba")')
      await waitFor('document.querySelector("video")?.duration>4')
      await run('document.querySelector("video").currentTime=3')
      await waitFor('document.querySelector("video").readyState>=2 && !document.querySelector("video").seeking')
      await waitFor('document.querySelector(".subtitles select").options.length>=3')
      const choose=async prefix=>run(`{
        const select=document.querySelector('.subtitles select')
        select.selectedIndex=[...select.options].findIndex(o=>o.text.startsWith('${prefix}'))
        select.dispatchEvent(new Event('change'))
      }`)
      const active='[...document.querySelector("video").textTracks].find(t=>t.mode==="showing")?.activeCues?.[0]?.text'
      await choose('Serie')
      await waitFor(active+'==="Español"')
      await choose('Integrados')
      await waitFor(active+'==="Integrados"')
      await run(`{
        const picker=document.querySelector('.subtitles input')
        const files=new DataTransfer()
        files.items.add(new File([${JSON.stringify(srt)}+'Manual'],'otra.srt'))
        picker.files=files.files
        picker.dispatchEvent(new Event('change'))
      }`)
      await waitFor(active+'==="Manual"')
      await choose('Desactivados')
      await waitFor('!'+active)
      assert.equal(await run('typeof require'),'undefined')
      if(testTMDB){
        await run('document.querySelector("#back").click()')
        await waitFor('document.querySelector("#detail").hidden && !document.querySelector("video")')
        await run(`document.querySelector('#settings').click()
          document.querySelector('#disconnect').click()`)
        await waitFor('document.querySelector(".card span").textContent==="Serie"')
        console.log('Configuración, ficha y desconexión de TMDB verificadas')
      }
      console.log('Interfaz, importación, portadas, reproducción y subtítulos verificadas')
      clearTimeout(timeout)
      app.exit(0)
    }catch(error){console.error(error);app.exit(1)}
  })
})
app.on('quit',()=>fs.rmSync(dir,{recursive:true,force:true}))
const output=testTMDB?'dist/tmdb':'dist'
await import(process.argv.includes('--packaged')?`../${output}/mac-arm64/Mediateka.app/Contents/Resources/app.asar/desktop.js`:'../desktop.js')
