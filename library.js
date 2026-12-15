import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'

import {describe,accepts,findCover,bookFile,imageFile} from './describe.js'
export {describe}

export async function scan(roots) {
  const files=new Map(), errors=[]
  async function visit(dir,type) {
    let entries
    try { entries=await fs.readdir(dir,{withFileTypes:true}) }
    catch { errors.push(dir); return }
    const names=new Map(entries.filter(e=>e.isFile()).map(e=>[e.name.toLowerCase(),e.name]))
    const hasBooks=[...names.keys()].some(name=>bookFile.test(name))
    for(const entry of entries){
      if(entry.name.startsWith('.')) continue
      const file=path.join(dir,entry.name)
      if(entry.isDirectory()) await visit(file,type)
      if(!entry.isFile() || !accepts(entry.name,type,hasBooks)) continue
      const info=describe(file,type)
      const art=imageFile.test(file)?entry.name:findCover(entry.name,names)
      const id=createHash('sha256').update(file).digest('hex')
      files.set(id,{...info,id,file,art:art && path.join(dir,art),format:path.extname(file).slice(1).toUpperCase()})
    }
  }
  for(const root of roots) await visit(root.dir,root.type)
  return {files,errors}
}
