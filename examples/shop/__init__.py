"""A shop on fidem, kept in memory: the dashboard shows it in development, and the frontend tests its graphs on it.

A customer places an order, pays for it or cancels it, and a staff member adds products. The events of an order
reserve the stock, email the customer and ship a paid order, an order without stock is cancelled. The example
declares a bit of everything the dashboard shows: commands with and without events, a handler that publishes
an event, staged handlers, a chain of guards from an input, message and effect middlewares and dependencies
of every lifetime.

Run it from the root of the repository against `make dev`:

    make example

`make fixtures` saves its manifest to `frontend/src/testing/fixtures/shop-manifest.json`.
"""
