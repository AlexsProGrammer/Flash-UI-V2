/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The AI service, loaded with the first request. It brings the Gemini SDK and the
 * validation library along, which the start screen doesn't need.
*/

import type { aiService as Service } from './service';

/** Every public method of the service is async, so each call can wait for the load. */
export const aiService = new Proxy({} as typeof Service, {
    get: (_, name: keyof typeof Service) => async (...args: unknown[]) => {
        const { aiService: service } = await import('./service');
        return (service[name] as (...args: unknown[]) => unknown).apply(service, args);
    }
});
