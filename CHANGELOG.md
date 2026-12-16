# Changelog

All notable changes to this project are listed here.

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
