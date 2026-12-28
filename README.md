# Skill Progression

**Side project** · Source under review

Track personal practice with evidence references and portable achievement records.

[Current scope](docs/STATUS.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Notices](THIRD-PARTY-NOTICES.md) · [Badge artwork](examples/ASSET-RIGHTS.md)

## Try a small example

Start with [`examples/starter.catalog.json`](examples/starter.catalog.json).

Compare a sample badge with a practice record. Check that exporting a copy preserves the evidence references. Read the [artwork terms](examples/ASSET-RIGHTS.md).

## Scope and data

The badge illustrations have separate reuse terms. An illustration or self-recorded achievement does not establish independent certification.

Use fictional inputs in a separate workspace. Keep credentials, personal data, exports and backups outside the checkout.

## Check the source

Use Node 24.18 or a compatible later 24.x release and npm. See [package scripts](package.json) for the available checks. Start in a clean checkout at the repository root.

```sh
npm ci --ignore-scripts
npm run build
```

These checks cover selected components. See [validation boundaries](docs/STATUS.md) before using the results to assess a release.

## License

[Source-available evaluation](LICENSE) applies to the original project material. Third-party components retain their own terms.
