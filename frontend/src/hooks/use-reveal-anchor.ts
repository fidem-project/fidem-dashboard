import { useEffect } from "react";
import { useLocation } from "react-router";

/**
 * Opens the element the hash of the address names, if it is `<details>`, and scrolls to it. The browser does neither
 * by itself: the router changes the hash without a navigation, and a direct link loads before the page renders.
 */
export function useRevealAnchor(): void {
  const { hash, key } = useLocation();
  // `key` changes on every navigation, so a second click on the same link opens the entry the user has closed.
  useEffect(() => {
    if (hash === "") {
      return;
    }
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
    }
    target?.scrollIntoView();
  }, [hash, key]);
}
