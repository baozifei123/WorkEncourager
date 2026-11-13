# Tasks

## 1. Skin Assets and Packaging

- [ ] 1.1 Create or obtain distributable original frame sets for the warm-assistant and armored-whale skins; record source/license in `assets/character-design.md` and verify frame dimensions, transparency, and pose coverage with `node --test tests/pet-assets.test.js`.
- [ ] 1.2 Add skin assets to both launcher and build resource maps, and verify they remain in sync with `node --test tests/launcher.test.js`.

## 2. Skin Selection and Rendering

- [ ] 2.1 Add a validated skin catalogue and settings selector; persist the optional skin ID and verify defaulting, selection, and reload compatibility with HTA runtime tests.
- [ ] 2.2 Pass skin selection to the pet process and switch the pose frames with same-skin fallbacks; verify custom-image compatibility, invalid-skin fallback, and no cross-skin frame mixing with `node --test tests/pet-native.test.js`.

## 3. Documentation and Integration

- [ ] 3.1 Document skin selection, static custom-image behavior, and the non-official/licensing status of inspired themes in `README.md`; verify the documented steps match the settings and resource layout.
- [ ] 3.2 Run `node --test tests/*.test.js` and `node tools/build-exe.js`; verify all tests pass and the launcher embeds every skin asset.
