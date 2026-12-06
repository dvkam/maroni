# Umami Embed

This workspace provides the iframe UI for the [Umami Embed client](https://github.com/trilitech/umami-embed). The client opens the iframe and sends wallet requests through the message API. Use the client repository for host integration.

Users sign in through a social provider. The iframe prompts the user before signing operations or payloads when the client has permission to request them. Mainnet client permissions live in `src/mainnet-client-permissions.json`.

The Kanvas preview origin is temporary. Remove it when the integration no longer uses it.
