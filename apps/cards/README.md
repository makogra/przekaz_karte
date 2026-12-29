# Karty

Jeden plik JSON na kategorię. Nazwa pliku (bez `.json`) to nazwa kategorii widoczna w grze.
Gra jest przeznaczona dla grupy znajomych.

```json
[
  { "id": "charakter-001", "text": ", która najszybciej się wkurza" }
]
```

## Jak pisać karty

- `text` to tylko dokończenie zdania „Przekaż kartę osobie”. Nigdy nie powtarzaj tej frazy.
- Po sklejeniu całość musi być poprawnym zdaniem po polsku, bez kropki na końcu.
- Zacznij od `, która …` / `, której …` / `, z którą …` (z przecinkiem) albo od ` z …` (ze spacją).
- „Osoba” jest rodzaju żeńskiego, więc: „która **była**”, „która **zasnęłaby**”, „**sławna**”.
  Dotyczy to wszystkich graczy, niezależnie od płci.
- Karta ma wskazywać jedną osobę z grupy („najbardziej”, „najczęściej”, „jako pierwsza”).
- Ton lekki i przyjazny. Bez tematów, które mogłyby kogoś zranić (wygląd, pieniądze, zdrowie).

## Identyfikatory

- `id` ma postać `<przedrostek>-NNN` i musi być unikalne we wszystkich plikach.
- Nowa karta dostaje kolejny numer po najwyższym z danym przedrostkiem. Nie używaj numerów ponownie.
- Nie zmieniaj `id` istniejącej karty (po nim zapisana jest historia). Karty `znajomi-*`
  zachowały stare `id` po przeniesieniu do nowych kategorii.

## Kategorie

| Plik | Przedrostek | O czym są karty |
| --- | --- | --- |
| Charakter | `charakter` | cechy osobowości, temperament |
| Podróże | `podroze` | wyjazdy, orientacja w terenie, koncerty i wydarzenia |
| Imprezy | `imprezy` | zachowanie na imprezach |
| Jedzenie | `jedzenie` | gotowanie, smaki, nawyki przy stole |
| Talenty i hobby | `talenty` | umiejętności i zainteresowania |
| Wpadki | `wpadki` | gapiostwo, pech, zabawne pomyłki |
| Nawyki | `nawyki` | codzienne przyzwyczajenia |
| Telefon i internet | `internet` | wiadomości, zdjęcia, media społecznościowe |
| Praca i nauka | `praca` | obowiązki, ambicje, organizacja |
| Przetrwanie | `przetrwanie` | co by było w sytuacjach ekstremalnych |
| Przyszłość | `przyszlosc` | kto co osiągnie lub zrobi |
| Randki i związki | `randki` | flirt i zakochiwanie się |

Nowa kategoria to nowy plik JSON; dopisz ją też do tabeli. Import:
`pnpm --filter @cardgame/server cards:import` (nie uruchamiaj w trakcie gry).
