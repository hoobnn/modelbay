import { definePlatform } from '@modelbay/core'
import { createDoubaoAdapter, type DoubaoAdapterOptions } from './adapter'
import { ACCESS_TOKEN_NAMES, API_KEY_NAMES, APP_ID_NAMES } from './http'
import { doubaoSpeechTools } from './mcp/tools'
import { all } from './models/index'

const [apiKey, ...apiKeyAliases] = API_KEY_NAMES
const [appId, ...appIdAliases] = APP_ID_NAMES
const [accessToken, ...accessTokenAliases] = ACCESS_TOKEN_NAMES

/** 豆包语音：新版 API Key，或旧版 APP ID + Access Token。 */
export const doubaoSpeechPlatform = definePlatform<DoubaoAdapterOptions>({
  key: 'doubao-speech',
  title: 'Doubao Speech',
  primaryChannel: 'doubao-speech',
  models: all,
  secrets: {
    required: [[apiKey], [appId, accessToken]],
    aliases: {
      [apiKey]: apiKeyAliases,
      [appId]: appIdAliases,
      [accessToken]: accessTokenAliases,
    },
  },
  createAdapters: (options = {}) => [createDoubaoAdapter(all, options)],
  mcp: { tools: doubaoSpeechTools },
})
