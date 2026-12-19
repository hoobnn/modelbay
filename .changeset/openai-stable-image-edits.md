---
'modelbay': patch
---

OpenAI 图片接口支持多轮编辑。GPT Image 2.6 Sunburst 可用 `previous_request_id` 继续已保存的编辑。Sunburst 和 Flare 均可通过 `return_edit_state` 取回加密状态，再与对应图片一起提交。普通生图保持原有输出。
