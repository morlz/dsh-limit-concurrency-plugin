# Schemastery API

- DSH's vendored `@deepseek-ai/schemastery` (v3.19) has no `.integer()`
  builder on number schemas; calling it throws
  `z.number(...).integer is not a function` at plugin import time.
- Enforce integral values with `z.number().step(1)` combined with
  `.min()` / `.max()` bounds.
