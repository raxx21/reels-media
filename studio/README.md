# Content Studio site

Static site for @therajeshchityal's reel production: pipeline, series, calendar, insights, activity, Claude inbox and Style Book.

- Data: `data/*.json` (jobs, series, activity, presets, posts, insights, inbox). Claude updates these from chat; the site writes them through the GitHub API when the owner connects a key on the site.
- Media: `media/` (thumbnails, stills, preview videos, storyboards). Final reels live in `../2026-12/`.
