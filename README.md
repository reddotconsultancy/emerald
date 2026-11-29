# Paramount

Order flow for the studio. No dependencies.

```bash
node server.js
```

Open http://localhost:3000.

- **Select** — customer picks photos and a package, staff enters name / WhatsApp / email, sends to cashier.
- **Cashier** — make bill, mark paid.
- **Orders** — every order and where it is.

Photos go in `photos/incoming/` (or set `PHOTOS_DIR`). Packages and prices are in `config/packages.json` (placeholder prices for now). Agent instructions are in `CLAUDE.md`.
