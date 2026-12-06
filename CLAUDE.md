# market-monitor

Personal financial market monitoring tools. Design docs and build briefs live in `docs/design/`.

## Git & Commits
- Follow Conventional Commits (`feat`, `fix`, `refactor`, `docs`, `test`, `chore`) with imperative mood and <=72 char subjects.
- Keep commits atomic: inspect `git status` and `git diff` first, and stage files selectively by logical unit.
- Do not include `Co-Authored-By` AI attribution footers.
- Run `npm test && npm run lint` before committing. Never use `--no-verify`.
