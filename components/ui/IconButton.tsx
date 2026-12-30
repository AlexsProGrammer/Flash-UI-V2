/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';

type IconButtonProps = Omit<React.ComponentPropsWithRef<'button'>, 'aria-label'> & {
    /** What the button does. It is the accessible name and the tooltip. */
    label: string;
};

/** A button that only shows an icon. */
export const IconButton = ({ label, title, children, ...props }: IconButtonProps) => (
    <button type="button" aria-label={label} title={title ?? label} {...props}>
        {children}
    </button>
);
