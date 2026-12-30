# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo mark" width="48" height="48">

[简体中文](README.md)

Keylo Console is a modern web administration platform for [Keylo](https://github.com/bruceblink/Keylo). It provides a unified interface, localization, and themes, connecting directly to Keylo business services. The projects are maintained independently and delivered as a versioned pair.

Released Console [v1.0.0](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.0) is paired with [Keylo v3.0.0](https://github.com/bruceblink/Keylo/releases/tag/v3.0.0). The Console 1.0.1 candidate is paired with the [Keylo 3.0.2 candidate commit](https://github.com/bruceblink/Keylo/commit/c2bc43acaf8703ddc31741ae3b88b38fb5856b4e). See the [changelog](CHANGELOG.md) for the version and API digest.

See the [version baseline](docs/versions.md) for the Keylo commit and API digest paired with the current development branch.

## Features

- Installation and sessions, organizations and members, roles and permissions, invitations, and audit.
- Workbench, dictionaries, settings, announcements, files, import/export jobs, and approvals.
- Platform identity sources, certificates, trust domains, certificate profiles, and workload identity directories and status operations.
- Organization announcement archival approvals, audit filters, and in-app inbox receipt statistics.
- Interfaces and actions based on the current organization and user permissions.
- The installation wizard checks the deployment mode and public URL and supports administrator authenticator setup.

See the [Keylo development plan](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md) for the current scope. Console is a browser frontend that calls Keylo through its paired OpenAPI and same-origin proxy.

## Technology stack

- Frontend: TypeScript, React, TanStack, Base UI.
- Tooling: Node.js, pnpm, Vite.
- Backend: Keylo (Rust, PostgreSQL).

## Docker deployment

Keylo 3.0 requires a fresh installation. In-place upgrades and data migration from older Keylo versions are not supported. Retain previous-version backups for independent recovery only.

Download the Docker image for your architecture and the checksum manifest from the [Console v1.0.0 release](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.0). Verify the checksum and import the image with `docker load -i`.
With GHCR access, you can also pull `ghcr.io/bruceblink/keylo-console:1.0.0`. Use the image digest in production. See the [deployment guide](docs/deployment.md) for networking, same-origin proxying, and rollback.

The development version of the wizard uses the deployment mode reported by Keylo. Only the multi-organization platform requires an initial organization. A configured public URL is shown read-only. Sign in with the platform administrator account after setup.

## Local development

Use Node.js 24 LTS (24.11.0 or later) and pnpm 12.30.1. Start the separate Keylo service using the [local development guide](docs/local-development.md):

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://localhost:5173`. Run `pnpm build` to build static assets in `apps/admin/dist`. The image serves Console and the Keylo API through the same HTTPS origin.

## Documentation

[Keylo development plan](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md) · [Brand guidelines](docs/brand-spec.md) · [Local development](docs/local-development.md) · [Testing](docs/testing.md) · [Paired Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/8c338514b3dcc9610b880a0771b739005a4e694e/docs/design/keylo.openapi.json)

## License

[AGPL-3.0-only](LICENSE). Derived from [Verluma](https://github.com/zhe-qi/verluma), retaining upstream MIT and [third-party notices](docs/third-party-notices.md). Network deployments must provide the corresponding source and license information.
