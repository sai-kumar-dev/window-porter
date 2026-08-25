# Compatibility

Window Porter is designed around a browser-neutral WPS file plus thin WebExtension adapters.

| Browser | Status | Build |
|---|---|---|
| Chrome | Primary target / runtime validation pending | Chromium |
| Edge | Primary target / runtime validation pending | Chromium |
| Firefox 139+ | Primary target / runtime validation pending | Firefox Full |
| Brave | Chromium compatibility target | Chromium |
| Vivaldi | Chromium compatibility target | Chromium |
| Opera / Opera GX | Chromium compatibility target | Chromium |
| Chromium derivatives | Chromium compatibility target | Chromium |
| Firefox Legacy/ESR | compatibility mode | Legacy/ESR |
| Safari | planned | Not shipped |
| Mobile | not currently targeted | — |

`*` Depends on the derivative exposing compatible Chromium extension and tab-group APIs. Public claims distinguish **supported/field-tested** from **expected compatible**. Runtime validation is pending (Issue #7).

## Cross-browser rule

The portable file is authoritative; browser-generated tab/group IDs are not.

```text
Browser API → Window Porter adapter → WPS v1 → target adapter → target browser
```

A feature unsupported by the target browser should degrade gracefully rather than make the entire restore fail.

## Intentional portability limits

Window Porter cannot guarantee exact transfer of:

- browser-internal pages
- pages owned by another extension
- cookies/login state
- passwords
- unsent form state
- scroll position
- in-page JavaScript memory
- media playback position unless encoded in the URL
- window coordinates across different monitor layouts

When an internal URL cannot be recreated, Window Porter opens a local recovery page containing the original URL.
