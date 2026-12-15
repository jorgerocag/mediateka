import http from 'node:http'
import {Readable} from 'node:stream'
import {respond} from './service.js'

const port=Number(process.env.PORT||3210), host='127.0.0.1:'+port
const origin='http://'+host
http.createServer(async(req,res)=>{
  if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!==origin)){
    res.writeHead(403)
    return res.end()
  }
  const response=await respond({url:origin+req.url,method:req.method,headers:new Headers(req.headers),body:req})
  for(const [key,value] of response.headers)res.setHeader(key,value)
  res.statusCode=response.status
  if(!response.body)return res.end()
  const stream=Readable.fromWeb(response.body)
  res.on('close',()=>stream.destroy())
  stream.on('error',()=>res.destroy()).pipe(res)
}).listen(port,'127.0.0.1',()=>console.log('Mediateka en '+origin))
