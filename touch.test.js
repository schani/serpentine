import test from 'node:test'
import assert from 'node:assert/strict'
import { SteeringPad, ViewGesture } from './touch.js'
import { Resolution } from './resolution.js'

const point = (pointerId, clientX, timeStamp = 0, clientY = 0) => ({
  pointerId,
  clientX,
  clientY,
  timeStamp,
  shiftKey: false,
})

test('the pad tracks one thumb independently of a second finger and resets between strokes', () => {
  const pad = new SteeringPad()
  pad.start(point(7, 500))
  assert.equal(pad.move(point(2, 1080, 10), 1100), 0)
  pad.end(2)
  assert.equal(pad.move(point(7, 500, 20), 1100), 0)
  assert.ok(pad.move(point(7, 480, 60), 1100) < 0)
  pad.end(7)
  assert.equal(pad.move(point(7, 600, 70), 1100), 0)
  pad.start(point(8, 45, 80))
  assert.equal(pad.move(point(8, 45, 90), 1100), 0)
})

test('fine aiming stays close to the thumb, a quick swipe covers the playable range', () => {
  for (const width of [768, 1024, 1366]) {
    const pad = new SteeringPad()
    pad.start(point(1, 0))
    const correction = pad.move(point(1, 2, 20), width) * width
    assert.ok(correction > 1.5 && correction < 2.3)
    assert.ok(pad.move(point(1, 172, 170), width) > 0.85)
  }
})

test('pinching pans around the midpoint, lifting either finger returns to orbit without a jump', () => {
  const view = new ViewGesture()
  view.start(point(1, 50))
  view.start(point(3, 150))
  assert.deepEqual(view.move(point(3, 200)), [25, 0, 1.5, true])
  assert.deepEqual(view.move(point(1, 20)), [-15, 0, 1.2, true])
  view.points.delete(3)
  assert.deepEqual(view.move(point(1, 22, 0, 3)), [2, 3, 1, false])
})

test('tablet resolution adapts to sustained load and recovers after stable frames', () => {
  const res = new Resolution()
  const ratio = () => res.ratio(1100, 750, 2)
  const frames = (count, fps) => {
    for (let i = 0; i < count; i++) res.sample(1 / fps)
  }
  frames(3, 18)
  frames(72, 60)
  assert.equal(ratio(), 2)
  frames(54, 30)
  assert.ok(ratio() < 2)
  frames(360, 30)
  assert.equal(ratio(), 1)
  frames(120, 60)
  assert.equal(ratio(), 1)
  frames(2100, 60)
  assert.equal(ratio(), 2)
  assert.ok(res.ratio(1366, 1024, 2) ** 2 * 1366 * 1024 <= 3600001)
})
