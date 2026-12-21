import { assetContext, fixtureReader } from '../../shared/test/adapter'
export { fixtureReply, type Reply } from '../../shared/test/adapter'

export const fixture = fixtureReader<unknown>(import.meta.url)
export const fakeContext = assetContext('DOUBAO_API_KEY', 'audio/wav')
