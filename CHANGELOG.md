# Changelog

All notable changes to this project are listed here.

## 1.2.0 - 2026-12-22

Update if you run drop yourself: this release fixes a bug that let a broken GIF stop the server.
On Cloudflare, run `npm run db:migrate` before you deploy (`0008_ai_budget.sql`). On Node.js the migration is applied on start.

### Security
- GIFs with broken frame data are refused. Before, checking one could keep the server busy without end.
- GIF data is read with less memory.

### Added
- A daily Workers AI budget for the image check. The result of a check is kept for 30 days, so the same image isn't checked twice.
- On Cloudflare, images that are opened also go to the zone cache, where the CSAM Scanning Tool can see them if you have turned it on.

### Changed
- The image check uses at most 1,000 Workers AI neurons a day by default. GIFs without a token can have up to 38 frames at that limit; frames that look exactly the same count once.

### Fixed
- Parallel image checks can no longer run past the daily limit together, and no check runs when the count can't be read.

## 1.1.0 - 2026-12-17

### Security
- PostHog no longer captures URL hashes, and every property value is scrubbed before it is sent.
- Random ids are generated without bias.

### Added
- Uploads, listings and deletes accept stem mandates, so an agent can act within a mandate it was given.
- Cookieless usage statistics, error tracking and AI observability with PostHog.
- Masked request logs, and a PostHog privacy section that explains the log export.

### Changed
- Relicensed under the MIT License.
- Title and description now say plainly what drop does.
- `robots.txt` allows AI training crawlers.
- Toolchain and dependencies updated to their latest versions; the build now targets ES2025.
- Workers real-time issues are turned on.

### Fixed
- Code quality findings from SonarQube resolved.
