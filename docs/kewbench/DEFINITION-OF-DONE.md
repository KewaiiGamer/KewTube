# KewTube definition of done

A change is ready for review when:

- The requested behavior is implemented in the appropriate App Router, component, or service layer.
- `npm test`, `npm run typecheck`, and `npm run build` pass.
- Authentication, member access, and admin-only operations are enforced.
- URL imports, live search, channel-wide sync, comments/replies, and partial failures behave as specified.
- FilePot settings remain secret and media fallback/deletion paths are covered.
- Documentation and `.env.example` are updated when interfaces change.
- Docker Compose configuration is checked when Docker is available; unavailable services are reported honestly.
- Changes are committed with a focused Conventional Commit and, when requested, pushed to `KewaiiGamer/KewTube`.

The original kewbench checklist is preserved at `upstream/DEFINITION-OF-DONE.md`.
