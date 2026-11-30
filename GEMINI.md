# Gemini Workspace Configuration — Arthanir Voice

- **Active Project:** `arthanir-voice` (Standalone Voice-First Bilingual GST Dispatch Invoice & Weighbridge GRN Gate Studio).
- **Operational Boundary:** Confine all file edits and commands to this repository root.
- **Zero Secret Keys:** Never introduce external paid API keys, `.env` secrets, or mandatory backend servers — the app must run 100% client-side via `bun install && bun run dev` and build cleanly to static `dist/` via `bun run build`.
- **Context Discovery:**
  1. Read `@AGENTS.md`, `@docs/AI_CONTEXT.md`, and `@docs/ARCHITECTURE.md`.
  2. Read `@docs/round-1/activity-1-idea.md`, `@docs/round-1/activity-2-prompt.md`, and `@docs/round-1/activity-3-impact.md` for locked product specifications.
  3. If `.hackathon-context/HANDOVER_CONTEXT.md` is present locally on disk, read it for session continuity, Pitch Deck briefs, YouTube Demo scripts, and local portal screenshots (`.hackathon-context/` is intentionally `.gitignore`d and must never be force-added to public Git).
- **Quality Gate:** Run `bun run check` after every code change.
