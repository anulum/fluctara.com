// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — A confirmation that screen readers announce

/**
 * Show a message in a region that is on the page before the message arrives.
 * A screen reader announces a change inside a live region, not a region that comes with its text.
 * While it is empty, the region takes no space between the other elements.
 */
export function PoliteMessage({ message, className }: { message: string | null; className: string }) {
  return (
    <div aria-live="polite" className="empty:absolute">
      {message && <p className={className}>{message}</p>}
    </div>
  );
}
