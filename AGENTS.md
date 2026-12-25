# TypeScript and Oxlint policy

- Use the [change map](README.md#change-the-policy) to find the owning file.
- Consumers pin commits and waive rules by name. Treat rule names, namespaces,
  options, and diagnostics as public contracts.
- Keep consumer-specific exemptions in consumer configs, never the portable
  default.
- `npm run check` rebuilds tracked `dist/`. Review and commit it with the source;
  CI rejects stale output.
- Update [NOTICE.md](NOTICE.md) when adding or removing derived code.
