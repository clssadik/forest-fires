# Agent Instructions

Follow all project rules and context in [CLAUDE.md](CLAUDE.md).

## Git Commit Rule (Mandatory)

- **Create meaningful commits after every meaningful unit of work.** Once a logical change (feature, fix, refactor, experiment) is complete and passes tests/build, commit it with a clear, descriptive English commit message before starting the next task.
- Split unrelated changes into separate commits rather than bundling everything together.
- Never commit `docs/`, `data/`, or secrets (e.g. `backend/.env` / `FIRMS_MAP_KEY`).
- Push only when explicitly requested by the user.
