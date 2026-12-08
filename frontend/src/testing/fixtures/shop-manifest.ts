import type { Manifest } from "@/protocol.gen";
import shopManifest from "@/testing/fixtures/shop-manifest.json";

/**
 * The manifest of `examples/shop` as fidem builds it: `make fixtures` saves it. The import of JSON widens the literals
 * to strings, so the type of the manifest is asserted.
 */
export const SHOP_MANIFEST = shopManifest as Manifest;
