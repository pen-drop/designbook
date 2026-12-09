# storybook

Storybook process management. The `sb` skill is a passthrough to this family.

```text
Usage: debosh storybook [options] [command]

Storybook process management

Options:
  -h, --help                   display help for command

Commands:
  start [options]              Start Storybook dev server and exit when ready
                               (Storybook continues as daemon)
  stop                         Stop a Storybook process started by storybook
                               start
  status                       Check if a Storybook daemon is running
  logs [options]               Print Storybook daemon log output
  restart [options]            Restart the Storybook daemon (stop + start)
  check [options] <story-url>  Validate a story: staleness preflight,
                               console-error scan, font check, behavior smoke.
  help [command]               display help for command
```

## start / restart

```text
Usage: debosh storybook start [options]

Start Storybook dev server and exit when ready (Storybook continues as daemon)

Options:
  --port <port>  Port to start Storybook on (auto-detected when omitted)
  --force        Stop any running Storybook before starting
```

```bash
debosh storybook start
debosh storybook start --force
debosh storybook restart
```

There is no static `DESIGNBOOK_URL` in config. Read the live URL back from `storybook status`.

## status, stop, logs

```bash
debosh storybook status
debosh storybook logs
debosh storybook stop
```

`status` has no options besides `-h`. `logs` accepts `-f, --follow` to tail with polling.

## check

```text
Usage: debosh storybook check [options] <story-url>

Options:
  --files <list>     Comma-separated component files whose mtime gates staleness
  --fonts <list>     Comma-separated expected font families
  --behavior <json>  Behavior probe JSON:
                     {"trigger":"<sel>","expect":"<sel|sel@attr=val>"}
```

`<story-url>` is required. Use after [preview](/get-started/preview) when you need a machine gate on a story.
