# Contributing to ShardLens

Thank you for your interest in contributing to ShardLens!

## Development Workflow

1. Fork the repository and create a feature branch.
2. Run `npm install`.
3. Make your changes inside `src/core/`, `src/cli.ts`, or `src/ui/`.
4. Verify everything passes before opening a pull request:

```bash
npm run typecheck
npm test
npm run build
```

5. If your change affects core visualization metrics or strategy outputs, regenerate the README SVG previews:

```bash
npm run previews
```

## License

All contributions to ShardLens are licensed under the **GNU General Public License v3.0 (GPL-3.0)** as specified in [LICENSE](LICENSE).
