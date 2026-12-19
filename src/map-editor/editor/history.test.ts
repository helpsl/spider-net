import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { History } from './history'

const e = (vec: string, rasters: Record<string, string> = {}) => ({ vec, rasters })

describe('History', () => {
  it('undoes and redoes through recorded states', () => {
    const h = new History()
    h.push(e('a')); h.push(e('b')); h.push(e('c'))
    assert.equal(h.undo()?.vec, 'b')
    assert.equal(h.undo()?.vec, 'a')
    assert.equal(h.undo(), null)
    assert.equal(h.redo()?.vec, 'b')
    assert.equal(h.canRedo, true)
  })

  it('ignores a state equal to the current one without losing redo', () => {
    const h = new History()
    h.push(e('a')); h.push(e('b')); h.undo()
    assert.equal(h.push(e('a')), false)
    assert.equal(h.redo()?.vec, 'b')
  })

  it('treats a changed raster as a new state and truncates redo on a real change', () => {
    const h = new History()
    h.push(e('a', { l: 'x' }))
    assert.equal(h.push(e('a', { l: 'y' })), true)
    h.push(e('b')); h.undo()
    h.push(e('c'))
    assert.equal(h.canRedo, false)
    assert.equal(h.undo()?.rasters.l, 'y')
  })

  it('caps the number of entries', () => {
    const h = new History(3)
    for (const v of ['a', 'b', 'c', 'd']) h.push(e(v))
    assert.equal(h.undo()?.vec, 'c')
    assert.equal(h.undo()?.vec, 'b')
    assert.equal(h.undo(), null)
  })
})
