# Keylo Console

<img src="docs/assets/brand/keylo-mark.png" alt="Keylo mark" width="48" height="48">

[简体中文](README.md)

Keylo Console is a modern web administration platform for [Keylo](https://github.com/bruceblink/Keylo). It provides a unified interface, localization, and themes, connecting directly to Keylo business services. The projects are maintained independently and delivered as a versioned pair.

Released Console [v1.0.2](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.2) is paired with [Keylo v3.0.3](https://github.com/bruceblink/Keylo/releases/tag/v3.0.3). See the [changelog](CHANGELOG.md) for release changes.

Released Console [v1.0.3](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.3) pairs with [Keylo v3.0.4](https://github.com/bruceblink/Keylo/releases/tag/v3.0.4) and OpenAPI `1.23.0` (149 operations). See the [version baseline](docs/versions.md) for the pinned commits and digests.

The Console candidate is `1.1.0-rc.1`, paired with Keylo 3.1. The paired OpenAPI specification is `1.26.0` (158 operations). See the [version baseline](docs/versions.md) for the exact commit and digest. No candidate tag or Release has been created. See the [deployment guide](docs/deployment.md) for compatibility limits and release order.

## Features

- Installation and sessions, organizations and members, roles and permissions, invitations, and audit.
- Workbench, dictionaries, settings, announcements, files, import/export jobs, and approvals.
- Platform identity sources, certificates, trust domains, certificate profiles, and workload identity directories and status operations.
- Organization announcement archival approvals, audit filters, and in-app inbox receipt statistics.
- Interfaces and actions based on the current organization and user permissions.
- The installation wizard checks the deployment mode and public URL and supports administrator authenticator setup.
- Personal accounts can enroll or disable a TOTP authenticator when policy allows.

With full permissions, the sidebar provides 15 entries. The workbench contains the overview and inbox. Organization and permissions contains applications, departments, members, and roles. System management contains dictionaries, files, settings, and announcements. Security governance contains approvals and audit logs. Platform management contains accounts, certificates and identities, and identity sources. Some workspaces have separate organization and platform pages. Available entries depend on deployment mode and permissions.

Use the role row's Permission management menu to view permissions, or Edit permissions to change a manageable organization role. Platform management covers accounts, identity sources, certificates, and workload identities. The certificate workspace also contains trust domains and certificate profiles. Sensitive writes use the operator's authenticator when Keylo requires verification.

Open Manage authenticator in your personal account. Enter your password, scan the QR code or enter the secret manually, and verify within five minutes. Changing the authenticator signs out Console sessions on all devices. Accounts required to use an authenticator cannot disable it.

See the [Keylo development plan](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md) for the current scope. Console is a browser frontend that calls Keylo through its paired OpenAPI and same-origin proxy.

## Technology stack

- Frontend: TypeScript, React, TanStack, Base UI.
- Tooling: Node.js, pnpm, Vite.
- Backend: Keylo (Rust, PostgreSQL).

## Docker deployment

Moving from Keylo 2.x or other older versions to 3.0 requires a fresh installation. For an existing Keylo 3.0.2 installation, follow the backend deployment manual to migrate the original database and preserve the administrator and TOTP. Back up the database, keys, and configuration and verify recovery before upgrading.

Download the Docker image for your architecture and the checksum manifest from the [Console v1.0.1 release](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.1). Verify the checksum and import the image with `docker load -i`.
With GHCR access, you can also pull `ghcr.io/bruceblink/keylo-console:1.0.1`. Use the image digest in production. See the [deployment guide](docs/deployment.md) for networking, same-origin proxying, and rollback. This image pairs with Keylo v3.0.2.

The [Console v1.0.2](https://github.com/bruceblink/Keylo-console/releases/tag/v1.0.2) image pairs with Keylo 3.0.3. Download the image and checksum manifest from the release or use `ghcr.io/bruceblink/keylo-console:1.0.2`.

The development version of the wizard uses the deployment mode reported by Keylo. Only the multi-organization platform requires an initial organization. A configured public URL is shown read-only. Sign in with the platform administrator account after setup.

## Local development

Use Node.js 24 LTS (24.11.0 or later) and pnpm 12.30.1. Start the separate Keylo service using the [local development guide](docs/local-development.md):

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://localhost:5173`. Run `pnpm build` to build static assets in `apps/admin/dist`. Configure the same HTTPS origin for Console and Keylo API access in deployment.

## Documentation

[Keylo development plan](https://github.com/bruceblink/Keylo/blob/main/docs/plans/01-keylo-development-plan.md) · [Brand guidelines](docs/brand-spec.md) · [Local development](docs/local-development.md) · [Testing](docs/testing.md) · [Paired Keylo OpenAPI](https://github.com/bruceblink/Keylo/blob/2829cda12057eaf1c3a5f6d3f4ce4732afd89ef1/docs/design/keylo.openapi.json)

## License

[AGPL-3.0-only](LICENSE). Derived from [Verluma](https://github.com/zhe-qi/verluma), retaining upstream MIT and [third-party notices](docs/third-party-notices.md). Network deployments must provide the corresponding source and license information.
