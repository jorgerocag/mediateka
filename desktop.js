import {app,BrowserWindow,dialog,Menu,protocol,session} from 'electron'
import {fileURLToPath} from 'node:url'

const home='mediateka://app/'
protocol.registerSchemesAsPrivileged([{
  scheme:'mediateka',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}
}])

let main
async function openWindow(){
  if(main){
    if(main.isMinimized())main.restore()
    main.focus()
    return
  }
  main=new BrowserWindow({
    title:'Mediateka',width:1240,height:840,minWidth:650,minHeight:480,
    icon:fileURLToPath(new URL('./build/icon.png',import.meta.url)),
    show:false,autoHideMenuBar:true,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}
  })
  main.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  main.webContents.on('will-navigate',event=>event.preventDefault())
  main.once('ready-to-show',()=>main?.show())
  main.on('closed',()=>{main=null})
  await main.loadURL(home)
}

async function chooseFolder(){
  const result=await dialog.showOpenDialog(main,{
    title:'Añadir carpeta a Mediateka',buttonLabel:'Añadir carpeta',properties:['openDirectory']
  })
  return result.filePaths[0]
}

async function start(){
  await app.whenReady()
  const {respond}=await import('./service.js')
  session.defaultSession.setPermissionRequestHandler((contents,permission,callback,details)=>{
    callback(permission==='fullscreen' && contents===main?.webContents &&
      details.isMainFrame && details.requestingUrl.startsWith(home))
  })
  protocol.handle('mediateka',request=>{
    if(!request.url.startsWith(home))return new Response(null,{status:403})
    return respond(request,chooseFolder)
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform==='darwin'?[{role:'appMenu'}]:[]),
    {label:'Archivo',submenu:[{role:'close',label:'Cerrar ventana'},...(process.platform==='darwin'?[]:[{role:'quit',label:'Salir'}])]},
    {role:'editMenu',label:'Edición'},
    {label:'Ver',submenu:[{role:'resetZoom',label:'Tamaño real'},{role:'zoomIn',label:'Ampliar'},{role:'zoomOut',label:'Reducir'},{role:'togglefullscreen',label:'Pantalla completa'}]},
    {role:'windowMenu',label:'Ventana'}
  ]))
  app.on('activate',openWindow)
  app.on('second-instance',openWindow)
  await openWindow()
}
if(!app.requestSingleInstanceLock())app.quit()
else{
  app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})
  start().catch(error=>{
    dialog.showErrorBox('No se pudo abrir Mediateka',error.message)
    app.quit()
  })
}
