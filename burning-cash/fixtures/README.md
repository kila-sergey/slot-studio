# Фиксированные раунды Burning Cash

Набор `frontend-math/` предназначен для разработки интерфейса. Он задаёт один режим, поле 5×3, 20 тестовых линий и собственные символы. Тестовые выплаты и равные веса служат для локального воспроизведения. Арт символов пока отображается штатными плитками.

Запускать из `burning-cash/` на Node.js 22.

```sh
ARTUBEPLATE_MATH=./fixtures/frontend-math npm run dev
```

Открыть `http://localhost:8080/?intro=0&force=base:4` и нажать Spin. Параметр `force` выбирает исход для следующего раунда.

| Индекс | Сценарий | Выплата от общей ставки |
| ---: | --- | ---: |
| 0 | Проигрыш | 0× |
| 1 | Линия из трёх Gear | 0,40× |
| 2 | Четыре линии со стеком из двух Wild | 1,40× |
| 3 | Три Scatter | 0,90× |
| 4 | Линия Gear и три Scatter | 1,30× |

В books и weights используется тот же сжатый формат, что и в `math/`. Посмотреть записи можно командой `zstd -dc fixtures/frontend-math/books_base.jsonl.zst`.

## Формат базового book

Каждая строка задаёт результат одного раунда. В `burning-cash/book@1` поле `betCredit` задаёт число кредитов на одну общую ставку, а `payoutMultiplier` и `win` хранят целые кредиты. Сумма компонентов соответствует выплате записи до платформенного ограничения и денежного округления. Итоговый выигрыш и баланс клиент получает из RGS.

`reveal` идёт первым и содержит `gameType: "base"` и поле `[reel][row]`. За ним могут следовать `winInfo` с выигрышами по линиям и `scatterWin` с отдельной выплатой Scatter. ID линии и индексы координат начинаются с нуля. Позиции выигрыша по линии записываются слева направо. Этот срез охватывает базовый спин. События входа и шагов Hold & Win добавляются при реализации бонусного цикла.

```sh
node --disable-warning=ExperimentalWarning --experimental-strip-types --test fixtures/model.test.mjs
npm exec -- artubeplate math validate fixtures/frontend-math
ARTUBEPLATE_MATH=./fixtures/frontend-math npm run build:demo
```
