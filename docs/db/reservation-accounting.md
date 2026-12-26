# Model call reservations

Send one post-llm settlement per successful pre-llm reservation. Use the same
actor, subject, enforcement point and budget subjects. Send actualTokens and
actualCostMicros for the usage incurred. Retry with the same settlement request
ID if the response is lost.

A client settlement releases the full recorded hold, even when tokens or
costMicros is smaller. A client that abandons a call should settle with zero
actual usage once it knows the call incurred no charge. There is no client
lease or automatic timeout. A missing settlement or a remainder from a client
settlement before this upgrade can continue to consume capacity in the original
window. The migration does not guess whether outstanding calls finished.

An attempt may retain a partial hold until it ends. On failure or lease expiry,
each **unsettled** call counts at its reserved token and cost estimates against
the original counters. This can overstate or understate provider usage. A
settled call keeps its actual charge and releases any remainder. Other terminal
transitions release holds without adding charges. Report usage before ending
the attempt. Late reports are refused and cannot charge a second time.
