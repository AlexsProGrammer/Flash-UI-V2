/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';

/** The small red cross on the corner of a thumbnail. Its parent needs `relative group`. */
export const RemoveBadge = ({ label, onClick }: { label: string; onClick: (e: React.MouseEvent) => void }) => (
    <IconButton
        label={label}
        onClick={onClick}
        className="hover-only absolute -top-2.5 -right-2.5 max-sm:-top-5 max-sm:-right-5 w-6 h-6 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
    >
        <span className="w-4 h-4 bg-red-600 text-white rounded-full flex items-center justify-center">
            <X size={10} />
        </span>
    </IconButton>
);
