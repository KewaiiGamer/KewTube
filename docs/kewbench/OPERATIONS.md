# KewTube operations

## Docker Compose

```sh
cp .env.example .env
docker compose up --build -d
docker compose ps
```

Compose starts PostgreSQL and the Next.js app on port `3000`. The `postgres_data` and `app_data` volumes persist database and writable media/download state. The image includes Node, Python, `yt-dlp`, and FFmpeg.

## FilePot

Sign in as an administrator and open `/admin`. Configure the S3 endpoint, bucket, region, access key, secret key, and path-style option, then test the connection. FilePot is external to the Compose stack unless a separate service is added.

## GitHub publication

The repository is `https://github.com/KewaiiGamer/KewTube`. The server's SSH configuration uses `/home/t3/.ssh/id_ed25519_github`. The API token is stored outside the repository at `/home/t3/.config/kewtube/github_token` with owner-only permissions.

```sh
git push -u origin main
```

Never commit tokens, `.env`, or downloaded media.
