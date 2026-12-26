# The CV exists only once it is published

This repo is public, and Vic writes the CV text after the site launches. The site therefore has a CV only when `content/cv.yaml` is in the repo: committing that file is what publishes it. Drafts live in `content/cv.local.yaml`, and git ignores every `*.local.yaml` file. An unfinished CV can never be read in the repo, and there is no switch to flip by accident.

## Considered Options

- **A `published: false` switch in a committed file**: gives the draft history, a backup and editing from anywhere, but anyone browsing the repo can read the unfinished text.
- **CV text in a private store that the build reads**: keeps even the finished text out of the repo, but adds a second place to edit and another secret. The public PDF holds the same text anyway.

## Consequences

- A missing `cv.yaml` is normal, not a broken build. The page then leaves out "Read my CV" and makes "Email me" the solid button.
- Until it is published, checks build a made-up sample CV, which is never deployed.
- A draft exists only on Vic's machine and has no backup.
- Previews are public too, so a pull request that adds `cv.yaml` already publishes it.
- A tailored CV is a copy with its own `*.local.yaml` name, turned into a PDF on Vic's machine. It must never be committed: the file name alone can say who it is for.
- Taking the CV offline later does not remove its text from the git history.
