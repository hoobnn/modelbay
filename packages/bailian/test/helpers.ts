import { assetContext, fixtureReader } from '../../shared/test/adapter'
export { fixtureReply, type Reply, type FakeOptions } from '../../shared/test/adapter'
export { sse } from '../../shared/test/helpers'

export const fixture = fixtureReader(import.meta.url)
export const fakeContext = assetContext('BAILIAN_API_KEY', 'image/png')
