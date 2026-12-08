---
trigger:
  steps: [create-sample-data]
  outputs: [sample-data]
filter:
  backend: drupal
---

# Sample Rule: formatted-text

Applies when `field_type` matching is active for `formatted_text` / `text_with_summary` / `text_long`.

## Output Structure

Generate simple markup:

```yaml
body: "<p>First paragraph content.</p><p>Second paragraph with <strong>emphasis</strong>.</p>"
```


