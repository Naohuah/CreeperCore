# Changelog

## 0.1.1 — 2026-11-18

### Added

- Minimal theme fixed window: 470×420.
- Draggable minimal navigation rail with orientation adaption, edge docking, persisted position, and double-click reset.
- Flat minimal layout: one-line page header, underline inputs, borderless lists, text tabs.
- Reusable version-selector component with icon, border, hover, focus, disabled, wallpaper, and minimal variants.
- Small BETA badges for the Minimal and Cover Wall theme cards.
- Cover Wall shell is now lazy-loaded.

### Fixed

- Custom wallpaper is now visible on all normal pages, not only the launch page.
- Removed the dark radial vignette from the launch hero in wallpaper mode.
- Fixed wallpaper letterboxing and incomplete display; default is full-bleed cover, complete display remains available.
- Fixed minimal Version/Download row layout conflicts; date, state, and actions no longer misalign.
- Fixed zero-width action/state columns in the default version table.
- Fixed Cover Wall focus page bottom dock being covered by the global rail.
- Reworked download tabs from a 3×2 tiny-font grid into a single readable tab row.
- Fixed blurry Windows text by changing UI font stack and font smoothing settings.
- Fixed theme names, page titles, and other garbled UI strings.
- Removed dead minimal page/navigation components and test screenshots.

### Changed

- Default window: 785×550; minimum: 720×500.
- Cover Wall focus page: dock bottom-left, navigation bottom-right.
- Wallpaper default fit changed to `cover`; `contain` remains available in Settings.
- Version updated to 0.1.1.

## 0.1.0 — 2026-10-31

- Initial portable launcher MVP.
