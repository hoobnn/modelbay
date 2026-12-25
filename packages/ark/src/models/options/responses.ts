// 方舟按量对话模型共用的 Responses API 参数声明。仅在模型列表的「联网内容插件」列确认支持后引用。
// 2026-12-25 核对模型列表、创建模型响应和联网搜索工具的取值范围及默认值。
// https://docs.volcengine.com/docs/ark/model-list?lang=zh
// https://docs.volcengine.com/docs/ark/create-model-responses-api?lang=zh
// https://docs.volcengine.com/docs/ark/web-search?lang=zh
export const responsesOptions = {
  type: 'object',
  properties: {
    web_search: {
      title: '联网搜索',
      type: 'object',
      description:
        '启用 Responses API 的 web_search 工具；传空对象即用默认设置。需先在方舟控制台开通联网内容插件或豆包搜索。',
      properties: {
        limit: {
          title: '最大结果数',
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: '每轮搜索最大返回结果数量，官方默认 10',
        },
        max_keyword: {
          title: '最大关键词数',
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: '最大并行搜索关键词数量',
        },
        sources: {
          title: '搜索来源',
          type: 'array',
          items: {
            type: 'string',
            enum: ['toutiao', 'douyin', 'moji', 'search_engine', 'doubao'],
          },
          description:
            '限制可检索的信息来源；doubao 不能与其他来源同时配置，传 ["doubao"] 时 limit、max_keyword、user_location 不生效',
        },
        filters: {
          title: '搜索过滤',
          type: 'object',
          description:
            '仅在 sources 为 ["doubao"] 时生效；域名按字符串包含匹配，须填完整的小写域名',
          properties: {
            allowed_domains: {
              title: '允许的站点',
              type: 'array',
              items: { type: 'string' },
              maxItems: 20,
            },
            blocked_domains: {
              title: '屏蔽的站点',
              type: 'array',
              items: { type: 'string' },
              maxItems: 5,
            },
            auth_info_level: {
              title: '权威性等级',
              type: 'integer',
              minimum: 0,
              maximum: 1,
              description: '0 不限制（官方默认），1 仅返回非常权威的内容',
            },
          },
        },
        time_range: {
          title: '发布时间范围',
          type: 'string',
          description:
            '仅在 sources 为 ["doubao"] 时生效；取 OneDay、OneWeek、OneMonth、OneYear 或 YYYY-MM-DD..YYYY-MM-DD',
        },
        user_location: {
          title: '用户位置',
          type: 'object',
          description: '用于搜索优化的用户地理位置',
          properties: {
            type: { title: '位置类型', type: 'string', enum: ['approximate'] },
            city: { title: '城市', type: 'string' },
            country: { title: '国家', type: 'string' },
            region: { title: '地区', type: 'string' },
            timezone: { title: '时区', type: 'number' },
          },
          required: ['type'],
        },
      },
    },
    previous_response_id: {
      title: '上轮响应 ID',
      type: 'string',
      description:
        '上一个模型回复的 ID，用于多轮对话；会带入上一轮的输入和回答，本次输入 token 相应增加。连续请求之间官方建议间隔约 100 毫秒',
    },
    max_tool_calls: {
      title: '最大工具调用轮次',
      type: 'integer',
      minimum: 1,
      maximum: 10,
      description: '最大工具调用轮次，尽力而为；web_search 默认 3',
    },
  },
}
