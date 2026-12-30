/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';

/** A still pattern, so that an idle app does no work. */
export default function DottedGlowBackground() {
  return <div aria-hidden className="dotted-background" />;
}
