# Hs2d purchases and game store

Hs2d provides a config-driven, controller-friendly purchase menu for `roScreen`
games. The game UI does not call Roku billing APIs directly. It uses
`Hs2dStoreService`; the platform boundary is `Hs2dStorePurchaseProvider`.

On Roku, `Hs2dChannelStorePurchaseProvider` owns one classic `roChannelStore`
instance and attaches it to the same `roMessagePort` as the game's `roScreen`.
It intentionally does not use `roSGChannelStore`. On web, the Hosanna bridge
emulates `roChannelStore`, `roChannelStoreEvent`, and `roList`, including a
confirmation dialog and persistent durable-purchase history.

## Screen and controls

`Hs2dPurchaseMenuScene` is a paused overlay containing a horizontal card rail:

```text
                         PIT STOP

       previous       ┌──────────────────┐       next
       card edge      │ selected product │       card edge
                      │ art              │
                      │ title            │
                      │ description      │
                      │ platform price   │
                      └──────────────────┘

                    [ Restore purchases ]
              ← → Choose   OK Purchase   ↓ Restore
```

- Left and Right move between product cards.
- OK starts the selected purchase. Roku presents its own final confirmation UI.
- Down focuses Restore; Up returns to the card rail; OK runs restore.
- Back or Play closes the menu.
- The selected card is centered and adjacent cards remain partly visible.

Game code supplies the copy and art. Catalog price and availability come from
the platform. `emulatorPrice` is only the browser/test fallback.

## `app.config.json`

Define a top-level `store` branch in the active game's merged app config:

```json
{
  "store": {
    "title": "Pit Stop",
    "restoreLabel": "Restore purchases",
    "packages": [
      {
        "id": "full-game",
        "productId": "my_game_full_unlock",
        "purchaseType": "nonConsumable",
        "title": "Full Game",
        "description": "Unlock every standard course.",
        "image": {
          "assetBundleId": "my-game",
          "assetKey": "store.fullGame",
          "fallback": "pkg:/asset-bundles/my-game/images/full-game.png"
        },
        "emulatorPrice": "$4.99",
        "grants": [
          { "type": "entitlement", "id": "full-game" }
        ]
      },
      {
        "id": "coins-1000",
        "productId": "my_game_coins_1000",
        "purchaseType": "consumable",
        "title": "1,000 Coins",
        "description": "A one-time coin pack.",
        "image": "pkg:/asset-bundles/my-game/images/coins.png",
        "emulatorPrice": "$0.99",
        "grants": [
          { "type": "currency", "id": "coins", "amount": 1000 }
        ]
      },
      {
        "id": "supporter",
        "productId": "my_game_supporter_monthly",
        "purchaseType": "subscription",
        "title": "Supporter Pass",
        "description": "Monthly supporter access.",
        "image": "pkg:/asset-bundles/my-game/images/supporter.png",
        "emulatorPrice": "$1.99 / month",
        "grants": [
          { "type": "entitlement", "id": "supporter" },
          { "type": "inventory", "id": "supporter-badge", "quantity": 1 }
        ]
      }
    ]
  }
}
```

`productId` must match the Roku Product Catalog. Supported package types are
`consumable`, `nonConsumable`, and `subscription`. Supported grants are:

| Grant | Fields | Purpose |
| --- | --- | --- |
| `entitlement` | `id` | Durable unlock or active subscription access |
| `currency` | `id`, `amount` | Coins, gems, energy, or another numeric wallet |
| `inventory` | `id`, `quantity` | Boosters, tickets, cosmetic items, or lives |
| `custom` | `id`, optional `quantity` and `data` | A game-owned fulfillment rule |

An image may be a direct `pkg:/` URI or an asset bundle reference. Pass
`resolveImageUri` to `Hs2dPurchaseMenuScene` when the host uses asset bundles.

Parse configuration at the boundary so malformed packages fail during game
startup, not midway through a purchase:

```ts
const config = hs2dParseStoreConfig(appConfig.get('store'));
```

## Service setup

The smallest persistent setup uses the ready-made settings-backed wallet:

```ts
const provider = new Hs2dChannelStorePurchaseProvider(messagePort);
const store = new Hs2dStoreService(
  hs2dParseStoreConfig(appConfig.get('store')),
  provider,
  new Hs2dStoreFulfillment(
    new Hs2dSettingsStoreLedgerPersistence('my-game'),
    new Hs2dSettingsStoreGrantHandler({ gameId: 'my-game' }),
  ),
);
```

`Hs2dSettingsStoreGrantHandler` exposes `getCurrency`, `getInventoryCount`, and
`consumeInventory`. A game already using `GameInventory` should instead use
`Hs2dGameInventoryGrantHandler` and save its inventory from `onChanged`.

Push the scene from the game's menu:

```ts
game.pushScene(new Hs2dPurchaseMenuScene({
  screenWidth,
  screenHeight,
  store,
  resolveImageUri,
}));
```

## Shared Roku message port

Channel Store calls are asynchronous. Give messages to the store before treating
them as remote-control input:

```ts
let message = port.GetMessage();
while (message) {
  if (!store.handleMessage(message)) {
    rokuInput.processMessage(message);
  }
  message = port.GetMessage();
}
```

Do not create a nested `wait()` loop for billing. The provider keeps one operation
in flight, and the normal game loop resolves catalog, purchase, and restore events.
For the web input adapter, register the same handler through
`GameInputAdapterContext.messageHandlers`.

## Fulfillment and restore rules

- Every transaction ID is applied at most once. Order quantity scales currency
  and inventory grants.
- Consumables are fulfilled only by the original purchase result. Restore never
  replays coins or other consumables.
- Non-consumables restore their durable grants.
- Restore reconciles subscription entitlements with the platform's currently
  active purchase list, so an absent subscription loses its entitlement.
- Entitlements and processed transaction IDs are stored separately from the
  game's wallet/inventory.

Without a game backend, consumed currency cannot safely follow a player after an
uninstall or across devices. The local ledger prevents duplicate application on
one installation; it is not a server receipt-validation system.

## Platform responsibilities

The Hs2d provider intentionally stops at the billing boundary:

- Roku owns product price, availability, account, and final confirmation UI.
- The web emulator uses config metadata, `window.confirm`, and local persistent
  storage so browser development exercises the same service and scene.
- The game owns product copy, images, grant IDs, and the meaning of each grant.
- Receipt validation, a backend ledger, and Roku push notifications are optional
  higher-level concerns and are not required by this simple purchase path.
