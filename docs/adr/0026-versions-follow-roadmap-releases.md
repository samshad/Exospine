# Versions follow the roadmap releases

The app version follows the release table in `docs/ROADMAP.md`. The MVP (M1 plus M2) ships as 0.1.0, each later milestone raises the minor version, and 1.0.0 is M6. SRS 01 §4.7 says the version becomes 1.0.0 at "the first release fully on the new code", which would be this MVP. The owner keeps 1.0 for the polished release, so the number tells real users this is an early version. `package.json` is the one source of the version. The UI and the Backup envelope read it from there.

Between milestone releases, the version is the next minor with `-dev` (e.g. 0.2.0-dev) once the stored format changes; the milestone release drops `-dev` and commits its own format-1 sample.

**Changed by the owner on 2026-12-23:** the app stays on 0.1.x. Each merged change a user would notice since 0.1.0 counts as one patch number, which gives 0.1.23 today (it was 0.2.0-dev). The rules above for minor versions and `-dev` wait until the owner leaves 0.1.x. A new version still commits its own format-1 sample.

**One exception, 2026-12-24:** the owner chose 0.1.24 to test the review and merge agents, with no change a user would notice. Counting goes on from there: the next such change is 0.1.25.
