# KewTube configuration

Copy `.env.example` to `.env` for local development. Compose reads the same variables from the environment. Secrets must remain server-side.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection used by the app |
| `YOUTUBE_API_KEY` | YouTube Data API v3 key |
| `YOUTUBE_OAUTH_ACCESS_TOKEN` | Optional owner token for owner-visible fields such as dislikes |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Initial administrator credentials |
| `APP_URL` | Public URL used to derive OAuth callback URLs |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google OAuth2 |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI` | Discord OAuth2 |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI` | GitHub OAuth2 |
| `FILEPOT_ENDPOINT`, `FILEPOT_BUCKET`, `FILEPOT_REGION`, `FILEPOT_ACCESS_KEY`, `FILEPOT_SECRET_KEY`, `FILEPOT_PATH_STYLE` | Optional FilePot defaults |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Compose PostgreSQL service |

Administrators can override FilePot settings at `/admin`. Dashboard values are stored in PostgreSQL and environment variables provide defaults. The settings API returns a browser-safe DTO without the secret key.

Register each enabled OAuth provider's callback at `/api/auth/<provider>/callback`, using the public `APP_URL` or provider-specific redirect URI.
