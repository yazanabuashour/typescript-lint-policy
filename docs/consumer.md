# Use the TypeScript and Oxlint policy

`@yazanabuashour/oxlint-config` is distributed from
[typescript-lint-policy](https://github.com/yazanabuashour/typescript-lint-policy);
there is no registry package. Consumers pin reviewed full 40-character commits,
not release tags or the package version.

## Install and configure

Add `@yazanabuashour/oxlint-config` to the consumer's `devDependencies` using
the reviewed commit's archive URL:

```json
{
  "devDependencies": {
    "@yazanabuashour/oxlint-config": "https://github.com/yazanabuashour/typescript-lint-policy/archive/<full-commit>.tar.gz"
  }
}
```

With npm 12+, add `allow-remote=root` to the consumer's `.npmrc` so npm allows
root-declared archive URLs while keeping transitive remote URLs blocked.

Install the exact `oxlint`, `@oxlint/plugins`, and `oxlint-tsgolint` peer versions
from the policy's `package.json` in the consumer project. Follow the consumer's
instructions for installing dependencies and updating its lockfile. Type-aware
linting is on by default; missing typed-lint tooling fails the lint run rather
than silently falling back to syntax checks. Keep the TypeScript compiler check
as a separate gate; Oxlint's experimental compiler diagnostics (`typeCheck`) are
disabled.

Choose a [TypeScript profile](../README.md#use-the-policy). When migrating
from `@yazanabuashour/tsconfig`, replace that package prefix in every
`extends` entry with `@yazanabuashour/oxlint-config/tsconfig`. Keep the same
profile filename, remove the old dependency and refresh the lockfile.

Create an `oxlint.config.ts` that extends the default export. The named
`strictestConfig` export is the same configuration:

```ts
import policy from "@yazanabuashour/oxlint-config"
import { defineConfig } from "oxlint"

export default defineConfig({ extends: [policy] })
```

Use the consumer's npm scripts or `npm exec -- oxlint` so local tool binaries are
available. Run Oxlint's `--fix` for structural spacing fixes, then Oxfmt for
formatting. Neither tool replaces the other.

Keep consumer-specific exemptions in the consumer's config. The portable default
supplies no generated-file exemptions, host-runtime adapter allowlists, or
restricted-import targets. Preserve the `project` and `project-effect` rule names
in local, justified waivers.

## Default contracts and options

- Unhandled promises (including `void promise`), promises used as booleans,
  awaiting non-thenables, and non-exhaustive union switches are errors. Await,
  return, or attach a rejection handler to owned async work.
- Unused lint-disable directives are errors, including runs without a special
  CLI flag.
- `project/require-readable-spacing` inserts structural blank lines with
  whitespace-only fixes. Consecutive imports, short local bindings, and overloads
  stay grouped.
- `project/no-runtime-typeof` bans runtime `typeof` narrowing. Comparisons with
  the string `"undefined"` are allowed as existence probes. Set
  `"project/no-runtime-typeof": ["error", { allowInTypeGuards: true }]` to permit
  checks directly inside predicate and assertion functions. The default is false.
- Conditional empty-object spreads are banned without an autofix. Omitting a
  property is not equivalent to assigning `undefined`.
- `project/no-multiline-comments` limits ordinary comments to one physical line,
  including adjacent `//` prose runs and `/* ... */` blocks. Longer `/** ... */`
  documentation is allowed on directly exported declarations and their
  non-private class, interface, type-literal, enum, and exported namespace members.
  Separate export lists do not turn internal comments into API documentation.
  Shebangs, recognized tool directives, and copyright/license notices are exempt.
  Tool directives also break adjacent prose runs. The rule does not judge whether
  prose is necessary or identify historical metadata; review owns those decisions.
  It offers no shortening autofix.
- `project/require-safety-comment-for-type-assertion` requires a non-empty
  justification. Its optional `markers` array replaces the default `["SAFETY"]`.
  Comments above exported declarations count. Keep ordinary safety comments on
  one line to satisfy the comment rule too.
- Adjacent eager array filter/map passes and reducer accumulator copies are
  rejected. Native `oxc/no-accumulating-spread` covers spreads. Review callback
  order, indexes, sparse arrays, ownership, and runtime support before switching
  APIs; these rules do not autofix.
- `max-lines` allows 300 effective lines; `max-lines-per-function` allows 100.
  Blank lines and comments are skipped; immediately invoked function expressions
  count as functions. These are readability preferences, not operational
  capacity limits or evidence that larger code is unhealthy.
  `receipts/size-limits.json` retains historical counts whose source roles and
  health were not classified.

Custom project and Effect rules use syntax and lexical scope, not full type
inference. Same-file aliases resolve where supported; imported types and
cross-file call signatures do not. Unknown array receivers and lazy iterator
pipelines are outside the array rule. The local host-runtime, Schema-compilation,
and Effect-test-runtime rules recognize dot names and string-literal keys, not
variable computed keys. Native type-aware rules use TypeScript project information
and inferred projects for standalone files.

## Opt in to Effect conventions

If the consumer depends directly on Effect, extend `effectConfig` too:

```ts
import policy, { effectConfig } from "@yazanabuashour/oxlint-config"
import { defineConfig } from "oxlint"

export default defineConfig({ extends: [policy, effectConfig] })
```

This enables all five `project-effect` rules:

- `no-service-constructor-imports`: reject named `make<CapabilityName>` imports
  from relative modules outside tests. Import the owning Layer and yield the
  contextual service instead. Package imports, path aliases, default imports,
  and static constructors such as `WorkspaceName.make` remain outside its scope.
- `no-manual-effect-error-tag`: use tagged Effect error handlers instead of
  manually branching on `_tag` inside broad catch handlers.
- `no-manual-tag-comparison`: use `Match` or `Predicate.isTagged` instead of
  manual `_tag` comparisons and switches.
- `no-manual-tagged-construction`: use constructors rather than object literals
  with a string `_tag`. Direct `Match.when` and `Match.not` patterns are allowed.
- `prefer-effect-match`: replace chained literal ternaries over the same value
  with `Match`. Tagged branches owned by the catch-handler rule receive only
  its more specific guidance.

These are repository-wide Effect conventions, not type-inferred checks. Tag
rules also cover plain tagged unions; they do not prove that a constructor
exists. Handler and pattern recognition uses the literal `Effect` and `Match`
names. Keep necessary protocol-boundary waivers local and justified. No dependency
or Effect-version discovery runs at configuration time. The project-owned Effect
test rule remains in the default.

## Update the policy

1. Select a reviewed full 40-character commit ID on `main`.
2. Update the `@yazanabuashour/oxlint-config` archive URL in `devDependencies`.
3. Match the exact `oxlint`, `@oxlint/plugins`, and `oxlint-tsgolint` peer
   versions from that commit's `package.json`.
4. Update the consumer's lockfile and run its gates.

### Check for drift

From the installed consumer's root, compare each peer version in the first
command's output with both the declared pin and the installed version. All
three must match exactly. For npm 12+ archive installs, the last command
should print `allow-remote=root`.

```sh
node -p "require('./node_modules/@yazanabuashour/oxlint-config/package.json').peerDependencies"
npm pkg get devDependencies.oxlint devDependencies.@oxlint/plugins devDependencies.oxlint-tsgolint
npm ls --depth=0 oxlint @oxlint/plugins oxlint-tsgolint
grep -Fx 'allow-remote=root' .npmrc
```
