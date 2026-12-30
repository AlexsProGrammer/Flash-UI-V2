/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState } from 'react';
import { MAX_IMAGES, prepareImage } from '../lib/ai/images';
import { showError, showInfo } from '../utils/toastNotifications';

export const useAttachedImages = () => {
    const [images, setImages] = useState<string[]>([]);

    const addFromInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
        // Copy the list before resetting the input, which empties it
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';

        const room = MAX_IMAGES - images.length;
        if (files.length > room) {
            showInfo(`You can attach up to ${MAX_IMAGES} images`, 'The extra ones were left out.', 'image-limit');
        }

        const results = await Promise.allSettled(files.slice(0, room).map(prepareImage));
        const added = results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
        if (added.length < results.length) showError('✕ Some images could not be read');
        setImages(prev => [...prev, ...added].slice(0, MAX_IMAGES));
    };

    const remove = (index: number) => setImages(prev => prev.filter((_, i) => i !== index));
    const clear = () => setImages([]);

    return { images, addFromInput, remove, clear };
};
