/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useProjectStore } from '../../store';
import { FileAsset } from '../../types';

/** Changes the current files of a design as one undo step. Does nothing if `change` returns them as they are. */
export function applyToVariant(
    projectId: string,
    variantId: string,
    change: (files: FileAsset[]) => FileAsset[],
    description: string
) {
    const { projects, applyEdit } = useProjectStore.getState();
    const variant = projects[projectId]?.variants[variantId];
    if (!variant || variant.status === 'generating' || variant.status === 'streaming') return;
    const files = change(variant.currentFiles);
    if (files !== variant.currentFiles) applyEdit(projectId, variantId, files, description);
}
