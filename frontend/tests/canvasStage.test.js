import test from 'node:test'
import assert from 'node:assert/strict'
import {stagePath,stageLabel,syncChanged} from '../src/lib/canvasStage.js'
test('search parameters encoded and validated',()=>{
  const url=new URL(stagePath(' Data & AI ','present'),'http://localhost')
  assert.equal(url.searchParams.get('q'),'Data & AI')
  assert.equal(url.searchParams.get('status'),'present')
  assert.throws(()=>stagePath('x'.repeat(151),'present'))
  assert.throws(()=>stagePath('','published'))
})
test('present and retired are explicitly unpublished',()=>{
  assert.equal(stageLabel(true),'Staged · Unpublished')
  assert.equal(stageLabel(false),'Retired · Unpublished')
})
test('unchanged sync and reconciled changes distinguished',()=>{
  assert.equal(syncChanged({modules_created:0,documents_created:0}),0)
  assert.equal(syncChanged({modules_created:4,documents_created:6,documents_revised:2}),12)
})
