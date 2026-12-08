---
trigger:
  steps: [verify-install]
---

# Verify Storybook

The verify procedure has a fixed shape regardless of backend or CSS framework. Run it
from the resolved `designbook.home` directory. When `cli.exec` is set in the written
`designbook.config.yml`, Node runs behind that prefix: run the dependency install and
the `curl` check through it; `designbook` commands reach it on their own.

## Resolve the run directory

Read `designbook.home` from the written `designbook.config.yml`. It is relative to
the config file's directory; run every command below from there.

## Install dependencies

Install JS dependencies in the resolved home directory. Use `pnpm install` when a
`pnpm-lock.yaml` or `pnpm-workspace.yaml` is present in that directory or any parent
up to the project root; otherwise `npm install`.

## Start Storybook

```
designbook storybook start --force
```

The command exits 0 once Storybook is reachable and outputs a JSON object. Parse its
`port` field and construct the URL as `http://localhost:<port>`. When the JSON's
`startup_errors` array is non-empty, print every entry; continue only if the
reachability check below still passes.

## Confirm reachability

```
designbook storybook status
curl -sf http://localhost:<port>/index.json
```

`status` must report `running: true` with that `url`; `curl` must return HTTP 200.

## Capture browser

When `cli.exec` is set, confirm the capture browser in that runtime with
`designbook storybook check <url>/iframe.html?id=<any story id from index.json>`. A missing
browser (Chromium/Playwright) is reported to the user as a finding of the install; the
install leaves the runtime's browser setup to the user.

## Outcome

- Any failure → stop, show the exact command output, and escalate to the user. Do not
  retry silently and do not mark the install successful. A missing capture browser is
  reported, not a failure.
- On success → print a summary (backend, install target, config file path, `cli.exec`,
  Storybook URL). Leave Storybook running and mention it can be stopped with
  `designbook storybook stop`.
  (In unattended or test environments, stop immediately after the check with
  `designbook storybook stop`.)
