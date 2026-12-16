# Card Vault

A personal Pokemon TCG app: search any card, add it to your collection, and see what it's worth in Australian dollars.

## What it does

- **Search** every English Pokemon card by name, number (e.g. `Pikachu 25/102`) and set, with card images.
- **Collection**: print (holo, reverse holo, 1st edition...), condition, grading (PSA, BGS, CGC, TAG), quantity, what you paid, and notes. Shows total value, cost basis and gain or loss.
- **Prices in AUD**, side by side for each card:
  - TCGplayer market price (USD, converted)
  - Cardmarket trend price (EUR, converted), as a second opinion
  - eBay Australia sold price (from the daily job, or typed in by you)
  - Collectr value (typed in by you)
- **Estimated AU value**: by default the eBay AU sold price, or the median of the other sources when there's no eBay figure. You can change the method in Settings.
- **Export** to JSON (backup or move devices) or CSV (spreadsheet).
- Works on a phone. Use "Add to Home Screen" for an app icon.

## How it updates every day, with nothing to approve

- **TCGplayer, Cardmarket and exchange rates** refresh on their own whenever you open the app: any card whose price is more than 20 hours old is fetched again. TCGplayer data in the Pokemon TCG API is itself refreshed once a day, so this is as fresh as the source.
- **eBay Australia** is fetched by a GitHub Actions job at 6am AEDT every day (`.github/workflows/daily.yml`). It runs on GitHub's servers, so your computer doesn't need to be on, and there's nothing to click. It writes `data/ebay-au.json`, which the app reads.

## Price trend graphs

Each card's detail view and the Collection tab have a stock-style graph with 1, 3, 6 and 12 month ranges. TCGplayer and Cardmarket don't publish price history through their free data, so the history is built up day by day from when you start using the app:

- **In your browser**: every time prices refresh, today's price is saved for your cards and for any card you look at, and your collection's total value is saved too. This needs no setup, but it only fills in on days you open the app and it stays on that device.
- **On GitHub (recommended)**: the daily 6am job saves today's price for every card in `data/watchlist.json` to `data/history.json`, whether or not you open the app. Keep the watchlist up to date (Settings → Copy eBay watchlist) and the graphs fill in every day.

After a month you'll have a full 1M graph, and after a year the 12M graph.

## Data sources and their limits

| Source | How the app gets it | Limit |
|---|---|---|
| TCGplayer | Pokemon TCG API (pokemontcg.io), free | 1,000 requests a day without a key, 20,000 with a free key |
| Cardmarket | Same API | Same |
| eBay AU sold | eBay Marketplace Insights API | eBay only grants this to approved developers. Until then the job uses live AU "Buy it now" listings and labels them as asking prices. |
| Collectr | None | Collectr has no public API. Type its value in; the app shows how old it is. |
| AUD rates | Frankfurter (European Central Bank) | Updated each working day |

## Setting up the eBay feed (optional, about 15 minutes)

1. Create a free account at https://developer.ebay.com and make a **Production** keyset. Copy the App ID (Client ID) and Cert ID (Client Secret).
2. In this repo on GitHub: Settings → Secrets and variables → Actions → New repository secret. Add `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET`.
3. In the app: Settings → **Copy eBay watchlist**, then paste it into `data/watchlist.json` on GitHub and commit. Do this again whenever you add cards.
4. To get real **sold** prices, apply for Marketplace Insights access from your eBay developer account (Application Growth Check). Without it, the feed shows AU asking prices, which run higher than sold prices.

## How to keep prices as accurate as possible

1. **Treat eBay AU sold as the truth for Australia.** TCGplayer is a US market; AU buyers usually pay more once shipping and GST are added, and some cards trade at a local premium or discount. Use the "eBay AU sold listings" link on each card (it filters to sold, completed, Australian listings in the trading cards category).
2. **Use the median of the last 5 to 10 sales, not the last sale.** One auction can be wildly off. The daily job already drops listings under half or over double the median.
3. **Match the exact card.** Same set, same number, same print (holo vs reverse holo vs 1st edition), same language. Searching by `name number/total` avoids most mistakes.
4. **Set condition and grade honestly.** TCGplayer and Cardmarket prices are for near-mint raw cards; the app scales them down for played cards (LP 85%, MP 70%, HP 50%, damaged 35%). They are ignored for graded cards, because a PSA 10 can be worth many times a raw copy. For graded cards, eBay AU sold and Collectr are the only sources that count.
5. **Refresh manual prices for your valuable cards monthly.** eBay and Collectr values you type in turn red after 30 days.
6. **Add an import margin if you buy from the US.** Settings has an "extra margin" box (try 5 to 15%) that's applied to USD and EUR prices.
7. **Get a free Pokemon TCG API key** (https://dev.pokemontcg.io) if you have more than a few hundred cards, so refreshes don't hit the daily limit.
8. **Low-value cards (under about $2) are noise.** Bulk sells by the hundred, so don't read much into their single-card price.

## Hosting

The app is plain HTML, CSS and JavaScript with no build step. GitHub Pages serves it from the `main` branch. Your collection is stored in your browser, not in the repo, so a public repo exposes only the code and the shared eBay price file. Export a backup now and then; clearing browser data clears the collection.

Not affiliated with Nintendo, The Pokemon Company, TCGplayer, eBay or Collectr.
