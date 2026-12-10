# Pawvia Workspace Rules

The authoritative architecture, design system, database schema, security, i18n/RTL, and 3D performance specification for this project lives in `docs/PAWVIA_MASTER_SPEC.md`.

## Mandatory Workflow
- Re-read `docs/PAWVIA_MASTER_SPEC.md` at the beginning of every phase.
- Enforce every rule in the spec: design tokens & contrast, TypeScript strict (`no any`), Tailwind logical properties (`ms-`/`me-`/`ps-`/`pe-`/`start-`/`end-`), KWD 3-decimal formatting with Latin digits, `getRenderTier()` & R3F budgets, RLS + `SECURITY DEFINER` order/coupon logic, and after-phase verification (typecheck, lint, build, browser screenshots).

@[Pawvia Master Spec](docs/PAWVIA_MASTER_SPEC.md)
