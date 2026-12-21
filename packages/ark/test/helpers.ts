import { fixtureReader } from '../../shared/test/adapter'
export { fakeContext, jsonResponse } from '../../shared/test/adapter'

export const fixture = fixtureReader<unknown>(import.meta.url)
