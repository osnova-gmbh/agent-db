# @agentdb/contracts

The executable models in `src/models.js` generate the committed JSON Schema,
smallest-valid fixtures, and OpenAPI 3.1 release contract.

From the workspace root, regenerate artifacts after a model change or perform a
non-mutating drift check:

```text
pnpm generate:contracts
pnpm contracts:check
```
