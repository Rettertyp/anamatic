# Anamatic

Welcome to Anamatic, a game where the player has to find as many German words that consist of the given characters as possible. There is no time limit.
The number of points a word is worth depends on two factors: The length of the word, and its rarity.

Words and their rarity are checked using the [DWDS API](https://www.dwds.de/d/api).

## Play Online

You can play the game online at [https://rettertyp.github.io/play-anamatic/](https://rettertyp.github.io/play-anamatic/). Please note that the backend uses a free hosting provider, so it may take a while to start and the words might stay in the blue "pending" box for a bit.

## Development

### Requirements

In order to run the dev-environment, the following requirements should be installed:

- [Node.js](https://nodejs.org/en/download/) 24.15 or later in the 24.x line, or 26+
- [Yarn](https://yarnpkg.com/) (recommended via Corepack)
- [ESLint](https://eslint.org/)
- [prettier](https://prettier.io/)

### Setup

1. Install all dependencies:

```sh
yarn install
```

2. Start the dev-environment (watches for file changes):

- To serve both backend and frontend concurrently:

```sh
yarn start
```

- To serve only the frontend:

```sh
yarn start:frontend
```

- To serve only the backend:

```sh
yarn start:backend
```

### Initialize or update the DWDS dictionary

Before starting the API for the first time with this feature, set `DB_URI` to the same MongoDB database the API uses and run the explicit import from a checkout with dependencies installed. The CLARIN download is a ZIP archive containing UTF-8 LMF XML. Use the official download or pass an already extracted copy of the XML to the import command.

```sh
curl --fail --location https://hdl.handle.net/21.11120/0000-000B-17AD-9 --output dwds-headwords.zip
unzip -p dwds-headwords.zip dwdswb-headwords.lmf.xml > dwdswb-headwords.lmf.xml
yarn dictionary:import ./dwdswb-headwords.lmf.xml
```

Then start or deploy the backend with the same `DB_URI`. Before serving requests, the API learns the previously accepted words in saved games, then recalculates their targets. The migration processes games in batches and can be restarted. It preserves scores, found words, and play timestamps. Startup fails if a completed dictionary import is unavailable or the migration fails.

To update the DWDS baseline, run the same import command with the updated LMF XML. The importer preserves capitalization, normalizes to NFC, deduplicates spellings, and indexes playable headword forms using the German tile alphabet and the game's two-character minimum. New games use the latest completed DWDS import as their baseline. Existing games keep their original baseline.

The shared local dictionary also learns words accepted by the live DWDS API. A learned spelling counts at most once, even when a DWDS import contains it. For saved games, the API updates the progress target when the game loads and after a successful submission. A discovery in one game can therefore increase the target in another game with compatible tiles. The signature query enumerates unique letter subsets, so its worst-case size grows exponentially with the number of distinct tiles.

The DWDS team released *Digitales Wörterbuch der deutschen Sprache, Wörterbuchkomponente (Stichwortliste)* on 28 July 2022 through CLARIN/BBAW under CC BY-SA 4.0. The list was initially based on *Wörterbuch der deutschen Gegenwartssprache* (1962–1977), published by Akademie-Verlag in Berlin. Anamatic adapts the data by selecting playable forms, normalizing Unicode and adding signatures. [CLARIN/BBAW source](https://clarin.bbaw.de/de/objects/dwds%3A2/) · [CC BY-SA 4.0 license](https://creativecommons.org/licenses/by-sa/4.0/)

### Run the MongoDB integration tests

Set `TEST_MONGO_URI` to a disposable MongoDB server. The tests create and drop their own isolated database.

```sh
TEST_MONGO_URI=mongodb://127.0.0.1:27017 yarn test
```
