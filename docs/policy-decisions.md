# Policy decisions

[T3 Code at d4cd7d5](https://github.com/pingdotgg/t3code/tree/d4cd7d5c33122473da22ae118c93477ef7e38310)
informed the native lint and compiler choices; this policy does not copy its
application plugins. Its warning severities, disabled React exhaustive-dependency
checking, and manual Effect runtime debt ceilings would weaken the shared safety
checks. Its API restrictions, UI components, aliases, and framework settings are
application contracts, not portable defaults.

Keep the local alias analysis, Node.js `node:test` import exception, Schema
compiler checks, and host-runtime adapter contract rather than replacing them
with name-only checks. Host-runtime checks resolve imported `node:os` bindings,
so shadowed injected contracts and type-only imports do not receive runtime-read
diagnostics.

Typed linting remains enabled independently of a consumer's Effect compiler
integration. `test/type-aware.test.mjs` requires semantic diagnostics and accepted
code through the compiled policy; a silently disabled backend cannot pass it.
Keep `tsc` as a separate gate rather than enabling experimental lint-time compiler
diagnostics. The local switch-exhaustiveness waiver in
`src/plugin/shared/widening-assertion-types.ts` belongs to an AST predicate that
intentionally recognizes only a subset of node kinds, not to the portable default.

## Analysis limits

Custom-rule analysis remains syntactic, not full TypeScript inference. The
native Oxlint rules separately enable type-aware analysis. Imported types and
cross-file signatures are unsupported. Dictionary interface analysis collects
only top-level interfaces. Known predicate calls use direct unknown-input syntax
and same-file signatures. Unknown array receivers and lazy iterators remain
outside the eager-array rule.
