# TOP TICK

A daily memecoin chart-reading practice app for Solana Mobile.

Six real past Solana charts a day, names hidden. **Press and hold to buy. Lift to sell.** A $1,000 paper bag carries across all six. The token is revealed after each chart, and the day ends with a score out of 600.

No real money. Not financial advice. On-chain data: Powered by [Coingecko API](https://www.coingecko.com/en/api/).

**[Download the APK](../../releases/latest)**

| Start | Play | Reveal | Result |
|---|---|---|---|
| ![Start screen](docs/start.png) | ![Holding a position](docs/play.png) | ![Reveal after a chart](docs/reveal.png) | ![Result of the day](docs/result.png) |

## What it does

- **Daily run:** the same six charts for everyone, one play per day. It resets at 00:00 UTC.
- **Hold to trade:** one entry and one exit per chart. Never pressing is a skip. While you hold, a STOP line trails 15% under the highest price since your buy. It is a guide and never sells for you.
- **Reveal:** points, your buy and sell, the best buy and sell, the token, and one tag for what the chart did, such as VOLUME FADED or LONG WICK.
- **Result:** score, six score candles, a trader type, SHARE (image) and SIGN & SAVE (wallet).
- **Practice:** unlimited past charts, not counted.

### Points

`r` is your return. `B` is the best possible return on that chart. Every chart has `B` of at least 50%.

| Points | Callout | Rule |
|---|---|---|
| 100 | TOP TICK | r ≥ 80% of B, and r ≥ 25% |
| 75 | SNIPER | r ≥ 50% of B, and r ≥ 25% |
| 50 | CLEAN EXIT | r ≥ 25% |
| 25 | PAPER HANDS | r from −5% to 25% |
| 10 | BAGHOLDER | r from −80% to −5% |
| 0 | EXIT LIQUIDITY | r ≤ −80% |
| 50 | DODGED | skipped, and it fell more than 10% |
| 25 | SAT OUT | skipped, and it ended between −10% and 0% |
| 0 | MISSED IT | skipped, and it went up |

## How Coingecko API is used

Real on-chain price data from the [Coingecko API](https://www.coingecko.com/en/api/) is the whole game. All calls are in [`server/src/index.ts`](server/src/index.ts).

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/trending_pools` | Finding active pools |
| `/onchain/networks/solana/new_pools` | Remembering new pools and revisiting them 1 to 3 days later |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | The 1-minute candles you play |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Name, ticker and image for the reveal |

A Cloudflare Worker wakes every 10 minutes and builds the day's set once, in small batches that stay under the Demo plan's rate limit. A chart needs 80 back-to-back minutes, at least $20,000 of volume in the played part, few empty minutes, and a real chance to profit. The set mixes charts that rose, fell and went sideways.

**The API key never reaches the phone.** It is a Worker secret. The app only talks to the Worker, which sends charts without the token name until the reveal.

## How Solana Mobile is used

- Built from the official Solana Mobile template `expo-kit-wallet`, created with `npx solana-mobile@latest create`.
- **Connect and sign with Mobile Wallet Adapter.** SIGN & SAVE on the result screen opens the wallet, connects, and signs the day's score as a message. See [`app/src/game/Save.tsx`](app/src/game/Save.tsx).
- **The signature is checked on the server.** The Worker recomputes the score from your trades, rebuilds the message, and verifies the Ed25519 signature before saving. See `/save` in [`server/src/index.ts`](server/src/index.ts).
- **Cluster: devnet.** The app asks the wallet to connect on Solana devnet (`solana:devnet`). It only signs a message, so nothing is sent on chain and no SOL is needed. The charts are real mainnet token history.
- No transactions and no funds. It only ever asks for a message signature.
- Native Android, made for a thumb: hold, lift, vibration.

## Try it

1. Install the APK from the [latest release](../../releases/latest) on an Android phone (arm64) or emulator (x86_64).
2. Install a Mobile Wallet Adapter wallet. For testing, run `npx solana-mobile@latest device install fakewallet`.
3. Play the six charts, then tap **SIGN & SAVE**.

## Setup

You need Node 22 or newer, Android Studio (SDK and an emulator) and JDK 17 or newer. Expo Go does not work, because Mobile Wallet Adapter needs native code.

**App**

```bash
cd app
npm install
npm run android
```

It uses the live server by default. To use your own, change `API` in [`app/src/game/api.ts`](app/src/game/api.ts).

**Server**

```bash
cd server
npm install
# create .dev.vars from ../.env.example and add your free Coingecko Demo key
npm run dev
```

To deploy your own, create a KV namespace with `npx wrangler kv namespace create TT`, put its id in `wrangler.toml`, then:

```bash
npx wrangler secret put COINGECKO_API_KEY
npx wrangler secret put ADMIN_TOKEN
npm run deploy
```

**Release APK**

```bash
cd app
npx expo prebuild -p android
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
```

Release signing reads a properties file kept outside the repo ([`app/plugins/with-release-signing.js`](app/plugins/with-release-signing.js)). Without one, the build uses the debug key.

On Windows, use a short path and turn on long paths. If the native build still fails on path length, replace the Android SDK's `ninja.exe` with version 1.12 or newer.

## Limitations

- The phone receives a full chart before it plays, so someone reading network traffic could look ahead. Scores are computed on the server, but that cannot stop this.
- One play per day is enforced on the phone, and the server keeps the first score per install. Reinstalling gives a new install id.
- Below 30 players in a day, the result curve compares you with simulated random traders. The app labels it that way.
- Tested on the Android emulator with Solana's Fake Wallet. Not yet tested on a physical Seeker.
- Android only.

## Credits

Data: Powered by [Coingecko API](https://www.coingecko.com/en/api/). Font: Martian Mono (OFL). Sounds and icon: generated by the scripts in [`app/scripts`](app/scripts). App template: Solana Mobile, see [`app/LICENSE`](app/LICENSE).
