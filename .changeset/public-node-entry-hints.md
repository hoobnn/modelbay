---
'modelbay': patch
'@modelbay/cli': patch
---

SDK 注册表和 CLI 的 `models` 清单只列一次多渠道共享的声明，保留各渠道的模型 ID 和默认选择。方舟、百炼和豆包语音缺少 Node 扩展时，错误信息会提示可从公开的 `modelbay/<平台>/node` 子路径导入相应实现。
