import test from 'node:test'
import assert from 'node:assert/strict'
import {mergeRects} from './page-layer.mjs'

const rows=rects=>rects.map(r=>r.map(v=>+v.toFixed(2))).sort((a,b)=>a[1]-b[1]||a[0]-b[0])

test('selection bands join same-line fragments but keep lines and columns apart',()=>{
  const rects=[
    [41,10,100,30],[12,9.5,41,30.5],[100.8,10,160,30],[161,10,200,30],
    [12,34,180,54],
    [300,10,380,30]
  ]
  assert.deepEqual(rows(mergeRects(rects)),[
    [12,9.5,200,30.5],
    [300,10,380,30],
    [12,34,180,54]
  ])
})

test('selection bands bridge word-sized gaps and short fragments',()=>{
  assert.deepEqual(rows(mergeRects([[14,2,21,22],[23,1,70,21.5]])),[[14,1,70,22]])
  assert.deepEqual(rows(mergeRects([[0,0,40,20],[62,0,100,20]])),[[0,0,40,20],[62,0,100,20]])
})

test('selection bands follow vertical text on rotated pages',()=>{
  const rects=[[0,0,20,12],[0,13,20,30],[0,31,20,60],[30,0,50,12],[30,13,50,30]]
  assert.deepEqual(rows(mergeRects(rects,true)),[[0,0,20,60],[30,0,50,30]])
})
