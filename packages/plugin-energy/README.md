# @tgbotpress/plugin-energy

Energy management plugin package. The `./initialize` entry seeds safe, disabled starter configuration into an empty energy setup when the host starts with this package version. It creates no fabricated orders, trades, users, wallet addresses, credentials, grants, or chain activity. The `./units`, `./poll`, and `./nl-api` entries provide shared business rules and API contracts.

The `./payment-options` entry determines which TRX or USDT balance purchase buttons are shown for a package, and omits currencies without a positive configured price. Package administration stores both prices; a USDT price of zero means that balance-payment option is closed for that package. The `./purchase-message` entry formats the Telegram message with real line breaks and only the available prices.

The `./purchase-message` entry formats the Telegram package confirmation text with real line breaks and only the configured payment methods.

The nine energy admin pages live in `ui-src`. `npm run build:ui` creates the versioned browser JavaScript and CSS shipped in this package. Hosts implementing admin UI bridge version 1 serve these files from the active plugin package after authentication. Updating a package takes effect when the host activates the persisted override on restart. Changes to bridge imports require a compatible host before publishing.

The energy platform page displays the five NL-API pool prices (1 hour, 1 day, 3 days, 30 days, and transfer count) in TRX. The host fetches them with the platform's encrypted API credentials and returns only validated price values to the plugin UI; credentials remain server-side.
