# Jellyfin User Ratings Plugin

**Rate and review content with other users on your Jellyfin server**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Jellyfin 12.4+](https://img.shields.io/badge/Jellyfin-12.4%2B-blue)](https://jellyfin.org/)

A social rating system for Jellyfin that lets users rate movies, TV shows, and episodes, then browse and discover what other users on the server think through a dedicated ratings viewer with smart filtering and sorting.

> **Requires Jellyfin 12.4 or newer** and its default (modern) web layout.
> For older Jellyfin versions or the legacy layout use the
> [original plugin](https://github.com/aG00Dtime/Jellyfin.Plugin.UserRating).
>
> Works in the **web client only** (browsers, Jellyfin Media Player, Android mobile app).

---

## Screenshots

### Rating Items
<img src="screenshots/browser.png" alt="Rating Interface" width="800">

### Viewer Ratings Page
<img src="screenshots/view user ratings.png" alt="Viewer Ratings Page" width="800">

### Mobile Support
<img src="screenshots/mobile_app.png" alt="Mobile Interface" width="400">

---

## Features

- ⭐ Rate any content 1-5 stars
- 👥 See ratings from other users on your server
- 📊 Average ratings displayed automatically with total rating counts
- 🧑‍🤝‍🧑 Hover a card in the ratings overview to see who gave how many stars — every user has a star in their own color (on touch devices: tap the star badge)
- 💬 Optional notes/comments with ratings
- 📺 Works on movies, TV shows, and episodes
- 🎬 **Viewer Ratings Page** - Dedicated browsing interface with:
  - 📋 Recently Rated sections (Movies, Shows, Episodes)
  - 🔢 Paginated "All Rated Items" view (24 items per page)
  - 🔄 8 sorting options: Rating (High/Low), Title (A-Z/Z-A), Recently/Oldest Rated, Most/Least Ratings
  - ⚙️ Configurable limit for recently rated items (5-50)
  - 🖼️ Native Jellyfin card styling with clickable navigation
  - 📺 Smart thumbnails (episodes show series posters)
- 🌐 Web interface support (desktop & mobile browsers)

## Installation

### 1. Install "File Transformation" (recommended, required for Docker)

The ratings UI is a script that has to be loaded by the Jellyfin web client (`index.html`).
In Docker and most packaged installs the Jellyfin user is **not allowed to write** `index.html`,
so the UI silently never shows up. The [File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)
plugin solves this by patching `index.html` in memory while it is served (also survives Jellyfin updates).

1. **Dashboard** → **Plugins** → **Repositories** → **+**
2. Add `https://www.iamparadox.dev/jellyfin/plugins/manifest.json`
3. **Catalog** → install **File Transformation**

Without File Transformation the plugin falls back to writing `index.html` directly, which only
works if the Jellyfin process has write access to the `jellyfin-web` folder.

### 2. Install User Ratings

1. **Dashboard** → **Plugins** → **Repositories** → **+**
2. Add this repository URL:
   ```
   https://raw.githubusercontent.com/HerbertHorst/Jellyfin.Plugin.UserRating/main/manifest.json
   ```
3. **Catalog** → install **User Ratings**
   (if you previously used a different repository for this plugin, remove that repository
   and uninstall the old version first)
4. **Restart Jellyfin** (a full restart, not just "reload")
5. In the browser, do a hard refresh (`Ctrl+F5` / `Cmd+Shift+R`) or clear the site data,
   otherwise the cached `index.html` without the script is used

### Troubleshooting

- **Server log** (Dashboard → Logs), search for `[UserRatings]`:
  - `Script is injected via the File Transformation plugin` → everything fine
  - `Cannot write .../index.html` → install File Transformation (see above) and restart
- **Browser**: open the developer console (`F12`) on an item page; you should see
  `[UserRatings] Loading plugin...`. If not, the script is not being loaded
  (check the page source for `plugin="UserRatings"`).
- Only the **web client** is supported (browsers, and apps that embed the web client such as
  Jellyfin Media Player / the Android mobile app). Native clients (Android TV, Swiftfin,
  Infuse, Kodi, ...) do not load web plugins.

## Usage

### Rating Items

1. Open Jellyfin in a **web browser** (desktop or mobile)
2. Navigate to any **movie, TV show, or episode** detail page
3. Scroll down - the **User Ratings** section appears at the bottom
4. **Rate with 1-5 stars** by clicking the stars
5. Optionally **add a note** to share your thoughts
6. Click **Save Rating**
7. See **all ratings** from other users below your rating!

### Browsing Ratings (Viewer Ratings Page)

1. Click **User Ratings** in the top bar (next to *Favorites*).
   On phones/small windows open the side menu (☰) and tap **User Ratings**.
2. Browse **Recently Rated** sections for Movies, Shows, and Episodes
3. Scroll to **All Rated Items** for the complete paginated list
4. Use the **dropdown menu** to sort by:
   - Rating: High to Low / Low to High
   - Title: A-Z / Z-A
   - Recently Rated / Oldest Rated
   - Most Ratings / Least Ratings
5. Click any card to open that item. Use the back button or `Esc` to close the overview.

### Rating Features

- ⭐ **Your rating** - visible stars you can click to change
- 📝 **Optional notes** - add comments with your rating
- 👥 **Other users' ratings** - see everyone's ratings and notes
- 📊 **Average rating** - calculated automatically
- 🗑️ **Delete rating** - remove your rating anytime

## Configuration

**Dashboard** → **Plugins** → **User Ratings**

### Available Settings

- **Recently Rated Items Count** (5-50, default: 10)
  - Controls how many items appear in each "Recently Rated" section (Movies, Shows, Episodes)
  - The "All Rated Items" section remains paginated at 24 items per page


## Use Cases

**Family Server**
- Browse the Viewer Ratings page to see what family members are watching and enjoying
- Check ratings before picking your next movie night selection
- See trending content based on recent ratings

**Friend Group**
- Discover highly-rated content through the sorted "All Rated Items" view
- Track what everyone's been watching in the Recently Rated sections
- Compare opinions: "Dad rated Breaking Bad 5 stars, Mom gave it 3 stars"
- Share detailed thoughts with optional rating notes


## Releases

Every push to `main` automatically builds the plugin and publishes a new numbered
release (`v1.8.0`, `v1.8.1`, ...) via GitHub Actions. The new version is added to
`manifest.json`; older versions remain listed. `MAJOR.MINOR` is taken from
`VERSION.txt`, the patch number is counted up automatically. Changes that only touch
documentation (`*.md`, `screenshots/`, `LICENSE`) do not create a release.

## License

MIT License - see [LICENSE](LICENSE) file for details.

---

Made for the Jellyfin community

