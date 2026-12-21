---
"modelbay": patch
---

Honor the host socket factory for speech connections unless the call specifies its own. Finish pending and subsequent speech socket reads when the peer closes the connection. Close the socket if the realtime session handshake fails. Redact credentials in OpenAI chat error codes as well as messages.
