# TypeScript lint policy

`@yazanabuashour/oxlint-config` is a strict, portable Oxlint policy distributed
as public GitHub source under MIT. `private: true` prevents npm publication;
it does not make the source private. Consumers use compiled snapshots exported
from reviewed producer commits, not a registry package.

The default combines type-aware native correctness, suspicious, performance,
React Hooks, TypeScript safety, and accessibility rules with project-owned
custom rules. `effectConfig` adds opt-in Effect conventions.
Consumer-specific exemptions stay in consumer configs.

## Use the policy

- [Install, configure, and update a snapshot](docs/consumer.md): public exports,
  rule behavior, options, limitations, and local waivers. This guide becomes the
  exported snapshot's README.
- [Export a consumer snapshot](docs/export.md): producer gates, committed exports,
  and content-addressed provenance.

## Change the policy

Use Node.js 22.18 or newer. From a complete source checkout, run:

```sh
npm ci
npm run check
```

`npm run check` verifies formatting, TypeScript contracts, the generated build,
rule regressions, Oxlint, and package contents.
It rebuilds tracked `dist/`; inspect that diff along with the source changes.
For focused tests, run `npm run build` before `npm test`. Run `npm run format`
for Oxfmt formatting; policy snapshots are excluded.
Oxlint's structural spacing fixes use `npm run lint -- --fix` before formatting.

Start with the file that owns the change:

- **Native rules and public configs:** [`src/config.ts`](src/config.ts).
  Readability settings and historical counts live in
  [`receipts/size-limits.json`](receipts/size-limits.json).
- **Generic custom rules:** [`src/plugin/index.ts`](src/plugin/index.ts) composes
  the rules in [`rules/`](src/plugin/rules/). The spacing rule's engine lives in
  [`padding-line/`](src/plugin/padding-line/).
- **Effect rules:** [`src/plugin/effect/index.ts`](src/plugin/effect/index.ts).
- **Reused syntax and scope analysis:** [`src/plugin/shared/`](src/plugin/shared/).
- **This repository's exemptions:** [`oxlint.config.ts`](oxlint.config.ts), not
  the portable default.
- **Build and snapshot integrity:** [`scripts/build.mjs`](scripts/build.mjs),
  [`integrity.mjs`](scripts/integrity.mjs), and [`vendor.mjs`](scripts/vendor.mjs).
  Exporter regressions live in [`test/vendor.test.mjs`](test/vendor.test.mjs).

Preserve the `project` and `project-effect` namespaces, diagnostics, and options.
[`test/policy.test.mjs`](test/policy.test.mjs) protects config composition and
compiled-plugin behavior; the other `test/*.test.mjs` files cover focused rule
contracts and integration. `npm test` also runs the RuleTester cases beside each
rule in `src/plugin/**/*.test.ts`. Do not edit generated `dist/` directly.

[Policy decisions](docs/policy-decisions.md) records portable choices and the
limits of custom-rule analysis.

## Licenses

[LICENSE](LICENSE) covers project-owned material.
[LICENSE.anti-slop](LICENSE.anti-slop) and
[LICENSE.eslint-stylistic](LICENSE.eslint-stylistic) cover code derived from
those projects; [NOTICE.md](NOTICE.md) says which. All ship with the package.
