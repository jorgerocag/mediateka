import test from 'node:test'
import assert from 'node:assert/strict'
import {pickMovies,searchable} from './public/selection.js'

test('Busca sin acentos en ambas direcciones',()=>{
  assert.equal(searchable('PELÍCULA'),searchable('pelicula'))
  assert.equal(searchable('ÁÉÍÓÚü'), 'aeiouu')
  assert.equal(searchable(undefined),'')
})
test('Elige hasta diez películas distintas sin alterar la biblioteca',()=>{
  const movies=Array.from({length:25},(_,id)=>({title:'Título '+id,id}))
  const ids=pickMovies(movies)
  assert.equal(new Set(ids).size,10)
  assert.equal(ids.length,10)
  assert.ok(ids.every(id=>movies[id].id===id))
  assert.equal(movies.length,25)
})
test('Excluye series, libros y copias, y conserva remakes',()=>{
  assert.deepEqual(pickMovies([]),[])
  const movie={title:'Dune',id:1,year:1984}
  const remake={...movie,id:2,year:2021,tmdb:{id:99}}
  assert.deepEqual(pickMovies([movie,remake,{...movie,id:3},{...remake,id:4,title:'Duna'},
    {series:true},{book:true}]).sort(),[1,2])
})
