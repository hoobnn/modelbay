---
'modelbay': patch
'@modelbay/mcp': patch
---

- 方舟 Seedream 5.5 自定义像素上限提高到 2880x2880（总像素 8294400），可直接出 3840x2160。
- 方舟 Seedream 5.0 Pro / Flash 声明 `background`，可基于一张带透明通道的参考图输出透明 PNG。
- 方舟 Seedance 2.x 不支持离线推理，移除 `service_tier`；传入时会在请求前报错。
- 方舟 `kimi-k3-1-pro-261024` 只接受固定的 `temperature` 和 `top_p`，不再发送这两个参数。
- 方舟按量对话模型的上下文与输出上限统一按 K = 1024 换算。
- 方舟套餐 `glm-5.4` 支持看图。
- 方舟联网搜索新增 `filters`（站点与权威性过滤）和 `time_range`（发布时间范围），仅在来源为 `doubao` 时生效。
- 豆包录音文件识别极速版按官方要求只接受 WAV、MP3、OGG OPUS。FLAC 和 M4A 请先转换格式。
