# Changelog

All notable changes to this project are listed here.

## Unreleased

### Changed
- The image check uses at most 1,000 Workers AI neurons a day by default (was 5,000). GIFs without a token can have up to 38 different frames at that limit; a frame that repeats pixel for pixel is counted and checked once.

### Fixed
- Parallel image checks can no longer run past the daily limit together, and no check runs when the count can't be read.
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
