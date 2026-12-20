# TypeScript and Oxlint policy

Pin one reviewed commit archive of `@yazanabuashour/oxlint-config` in
`devDependencies` for both strict TypeScript profiles and Oxlint rules.
This public GitHub repository distributes the package under MIT.

The default combines type-aware native correctness, suspicious, performance,
React Hooks, TypeScript safety, and accessibility rules with project-owned
custom rules. `effectConfig` adds opt-in Effect conventions.
Consumer-specific exemptions stay in consumer configs.

## Use the policy

[Install the package and its exact lint peers](docs/consumer.md). Import the
default export in `oxlint.config.ts` and extend
`@yazanabuashour/oxlint-config/tsconfig/<profile>.json` in `tsconfig.json`.
This example lets a bundler handle JavaScript output.

```json
{
  "extends": "@yazanabuashour/oxlint-config/tsconfig/bundler.json",
  "include": ["src"]
}
```

Choose a profile for TypeScript 7 or newer. Each inherits its parent's checks.

| Profile                                        | Parent   | Adds                                                             |
| ---------------------------------------------- | -------- | ---------------------------------------------------------------- |
| [base](tsconfig/base.json)                     | —        | Strict checks for source and declaration files                   |
| [portable](tsconfig/portable.json)             | base     | Isolated modules, erasable syntax and verbatim imports           |
| [node](tsconfig/node.json)                     | portable | NodeNext modules and resolution                                  |
| [node-ts-source](tsconfig/node-ts-source.json) | node     | Local `.ts` imports and extension rewriting on emit              |
| [bundler](tsconfig/bundler.json)               | portable | Bundler resolution, preserved modules, `.ts` imports and no emit |

Keep the target, libraries, global types, JSX, file selection and output paths
in the consumer. Set `noEmit` locally if Node runs TypeScript source directly.

## Change the policy

Use Node.js 22.19 or newer. Run these commands from a complete source checkout.

```sh
npm ci
npm run check
```

`npm run check` verifies formatting, TypeScript contracts, the generated build,
rule regressions, and Oxlint.
It rebuilds tracked `dist/`; inspect that diff along with the source changes.
For focused tests, run `npm run build` before `npm test`. Run `npm run format`
for Oxfmt formatting.
Oxlint's structural spacing fixes use `npm run lint -- --fix` before formatting.

### Where to make changes

- **TypeScript profiles** live in [`tsconfig/`](tsconfig/). Keep their package
  exports in [`package.json`](package.json) in sync.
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
- **Build:** [`scripts/build.mjs`](scripts/build.mjs). Build and
  consumer-install regressions live in [`test/build.test.mjs`](test/build.test.mjs).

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
