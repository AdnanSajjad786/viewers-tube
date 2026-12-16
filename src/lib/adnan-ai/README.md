# Permanent Viewers Tube AI Runtime Knowledge

This directory contains the permanent TypeScript knowledge modules
used by the Viewers Tube assistant API.

Current runtime modules:

- founder-knowledge.ts
- platform-knowledge.ts
- privacy-policy.ts

The assistant API must import these permanent modules directly.

Do not move these files into backups.
Do not load runtime knowledge from backups.
Do not delete or replace existing knowledge without a verified migration.

Documentation source of truth: /ai/

When documentation changes affect assistant answers, update the
corresponding TypeScript runtime module as well.
