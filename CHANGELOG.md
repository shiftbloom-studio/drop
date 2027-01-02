# Changelog

All notable changes to this project are listed here.

## Unreleased

### Added
- Black out parts of a picture before it's uploaded: tick the option under the drop zone and draw boxes. They're painted into a new file in your browser, and only that file is sent. GIFs and other animated pictures can't be edited.

### Fixed
- On Node.js, drop takes up to 128 KB of request headers, like on Cloudflare. stem mandates with post-quantum (ML-DSA) signatures need more than Node's 16 KB.

## 1.2.0 - 2026-12-22

On Cloudflare, run `npm run db:migrate` before you deploy (`0008_ai_budget.sql` and `0009_albums.sql`). Without the first one, images uploaded without a token stay on hold. On Node.js both are applied on start.

### Security
- Checking GIFs uploaded without a token is more robust. Update if your instance runs on Cloudflare with public uploads and Workers AI.

### Added
- Albums: 2 to 20 uploaded files under one link, from the start page or with `POST /api/albums`.
- A daily Workers AI budget for the image check, 1,000 neurons by default (`AI_DAILY_NEURONS`). The result of a check is kept for 30 days, so the same image isn't checked twice.
- On Cloudflare, images that are opened or shown as a preview also go to the zone cache, where the CSAM Scanning Tool can see them if you have turned it on.

### Changed
- With Workers AI, GIFs without a token can have up to 38 different frames at the default budget. Frames that look exactly the same count once.

### Fixed
- Raw uploads (`PUT /api/upload`) go through the same metadata step as form uploads.
- Background jobs tidy up after items that were deleted while the job was running.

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
