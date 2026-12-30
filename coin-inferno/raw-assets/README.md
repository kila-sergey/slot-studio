# raw-assets

## Структура экспорта Coin Inferno

AssetPack через плагин Artubeplate собирает `public/assets/` из `raw-assets/`. В dev сборка обновляется при изменении исходников. Каталог для клиента доступен как `artubeplate:assets`. Хеши, форматы и разрешения готовых файлов определяет сборка.

| Исходники | Результат |
|---|---|
| `game{m}/images/bg/bg-bonus.jpg` | Текстура `bg-bonus` в бандле `game` |
| `game{m}/images/symbols{tps}/` и `game{m}/images/fx{tps}/` | Два атласа в бандле `game`, каждый состоит из JSON и страницы текстур |
| `audio{m}/<bus>/<name>.wav` или `.mp3` | WebM/Opus и MP3 в бандле `audio`, с сохранением шин и номеров вариантов |
| `game{m}/images/logo/coin-inferno.png` и `game{m}/spine/main-game/base.{json,atlas,png}` | Бандл `game` с алиасами `game/images/logo/coin-inferno`, `game/spine/main-game/base.json` и `game/spine/main-game/base.atlas`. Атлас указывает на страницу текстур с хешем. |
| Montserrat из `@fontsource/montserrat` | Vite подключает CSS для начертаний 600, 800 и 900 |

Для набора спрайтов создайте папку с суффиксом `{tps}` внутри бандла. Имена кадров совпадают с именами PNG без расширения. AssetPack генерирует AVIF и WebP в разрешениях 1× и 0,5×. Рабочие материалы и скрипт подготовки Spine хранятся в `source{ignore}/`.

В сессии Mock RGS для `math/` каждому из 13 ID соответствуют три кадра `sym-<id>`, `tile-<id>` и `glyph-<id>`. ID символов — `H1`, `H2`, `H3`, `H4`, `M1`, `M2`, `A`, `K`, `Q`, `J`, `T`, `W`, `S`. Кадры эффектов — `fx-coin`, `fx-dot` и `fx-spark`.

Для [тестового набора Hold & Win](../fixtures/README.md) клиент пока рисует плитки программно. Его ID — `GEAR`, `FUSE`, `COIL`, `LENS`, `RIVET`, `INGOT`, `WILD`, `SCATTER`, `COIN`. При добавлении графики сверять имена кадров с `session.gameSettings.config.symbols` выбранного набора.

## Текущая сборка

The game's source art and sound. `npm run dev` and `npm run build` run the asset pipeline over
this folder (AssetPack, through the artubeplate Vite plugin) into `public/assets/`, and the game
reads the result as `import assets from 'artubeplate:assets'`.

| Folder tag | What happens |
|---|---|
| `name{m}` | a manifest bundle: `loadAssets(assets, { bundles: ['name'] })` loads it |
| `name{tps}` | the PNGs inside are packed into one spritesheet; each frame keeps its file name (`sym-H1`, `tile-H1`, `glyph-H1`) |
| (images) | @1x and @0.5x, png/jpg + webp; Pixi picks per device |
| `audio{m}/<bus>/` | webm (Opus) + mp3; the folder is the bus (reels, symbols, anticipation, wins, voiceover, ui, music, ambience) |
| `source{ignore}/logo/` | original artwork |
| `game{m}/images/logo/` | the 1200 px source PNG, packed as AVIF and WebP |
| `source{ignore}/background/` | editable artwork and export script |
| `game{m}/spine/main-game/` | single-page Spine export processed by AssetPack |

Run `node 'raw-assets/source{ignore}/background/export.mjs'` from the game directory to regenerate
`game{m}/spine/main-game/base.atlas`, `base.png` and `base.json` from the square `base.png` and
`effects.png` source images. The export uses the glow, smoke and spark quadrants of the effect sheet.
The Spine 4.2 JSON has a single eight-second `idle` loop. The scene centres the artwork and scales it
to cover the viewport. AssetPack rewrites the atlas page reference to the hashed AVIF or WebP file.

Sound names: `reel-stop.wav` plays as `reel-stop`; `reel-stop.1.wav`, `reel-stop.2.wav` are variants
(a different take on every play); in `music/`, `base.intro`, `base.loop` and `base.outro` are the
stems of the track `base`. The placeholder art here is drawn by artubeplate's
`tools/template-art/make-art.mjs`; the placeholder sounds by `tools/sfx/make_sfx.py`.
