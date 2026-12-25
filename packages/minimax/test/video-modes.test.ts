import { describe, expect, it } from 'vite-plus/test'
import { toModelInfo, videoModelProblem } from '@modelbay/core'
import { all } from '../src/models/index'

const counts = { image: 0, video: 0, audio: 0 }

describe('MiniMax H3 视频模式', () => {
  it.each([
    ['MiniMax-H3', true],
    ['MiniMax-H3-Lite', true],
    ['MiniMax-H3-Highspeed', true],
    ['MiniMax-H3-Max', false],
  ] as const)('%s 单独传尾帧：%s，首尾帧可用', (id, lastFrame) => {
    const model = toModelInfo(all.find((m) => m.id === id)!)
    const params = { model: `minimax/api:${id}`, aspectRatio: 'auto' }
    const problem = videoModelProblem(model, { ...params, mode: 'lastFrame' }, counts, '海边')
    if (lastFrame) expect(problem ?? '').not.toMatch(/不支持/)
    else expect(problem).toMatch(/不支持「仅尾帧」/)
    expect(
      videoModelProblem(model, { ...params, mode: 'frames' }, counts, '海边') ?? '',
    ).not.toMatch(/不支持/)
  })
})
