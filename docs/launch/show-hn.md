Show HN: IntentSutra AI, an offline CLI for requirements traceability

https://github.com/shahvatsalofficial/intentsutra-ai

I built IntentSutra AI to keep track of who approved which version of a requirement and what evidence backs it. It is a Node.js command line tool with no runtime dependencies and no API key. You record requirements, approve a specific revision, and link evidence such as code or test runs. Each link is pinned to a hash, so a later edit shows up as stale. An audit command then writes a sealed report that anyone can verify offline. On the shipped benchmark, tamper detection is 1 and false alarms are 0. An audit PASS is not a certificate, and rival tools have not been run on the same inputs yet. I would like to hear how you track this today.
