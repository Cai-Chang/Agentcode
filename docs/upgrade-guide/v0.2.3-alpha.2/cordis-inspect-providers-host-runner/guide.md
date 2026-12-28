---
kind: upgrade-guide
description: "The @bld/bld-tool-cordis/host plugin entry is removed; cordis-host-runner registers the Host inspect providers."
---

# Host inspect providers move into `cordis-host-runner`

English | [中文](guide.zh.md)

## Change

`@bld/bld-tool-cordis/host` no longer exists. `@bld/bld-cordis-host-runner` now registers the Host inspect providers (`Service`, `Event`, `Config`, `Runtime`, and `Tool`) when it mounts, so a composition no longer mounts a separate providers row. The `@bld/bld-tool-cordis` row in each agent preset still registers `cordis_inspect`. Shipped profiles are already updated. A custom `cordis.yml`, patch, or overlay that names `@bld/bld-tool-cordis/host` fails to load that row after the upgrade, and code that imports the subpath fails to resolve it.

## Migration

1. Delete every Loader row whose `name` is `@bld/bld-tool-cordis/host`, usually with `id: cordis-inspect-providers`. Keep the `@bld/bld-cordis-host-runner` row in the host composition.
2. Remove imports of `@bld/bld-tool-cordis/host`; mounting `@bld/bld-cordis-host-runner` registers the same providers.
3. Confirm that `cordis_inspect` called without `query` lists the Host providers `Service`, `Event`, `Config`, `Runtime`, and `Tool`.
