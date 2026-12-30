/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Readable error types for AI requests.
*/

import type { ApiError } from '@google/genai';
import type { FileAsset } from '../../types';

export type AiErrorKind =
    | 'key' | 'rate' | 'busy' | 'model' | 'cut-off' | 'blocked' | 'invalid' | 'network'
    | 'cancelled' | 'interrupted' | 'unknown';

const MESSAGES: Record<AiErrorKind, string> = {
    key: 'Your API key was rejected.',
    rate: 'Too many requests. Wait a moment, then retry.',
    busy: 'Gemini is overloaded right now.',
    model: 'This model is not available.',
    'cut-off': 'The design was too long and got cut off.',
    blocked: 'Gemini declined this request.',
    invalid: 'The reply was incomplete.',
    network: 'No connection to Gemini.',
    cancelled: 'Generation cancelled.',
    interrupted: 'Interrupted',
    unknown: 'The request failed.'
};

export class AiError extends Error {
    /** The files that were complete before the reply broke off */
    files?: FileAsset[];

    constructor(
        readonly kind: AiErrorKind,
        message: string = MESSAGES[kind],
        /** Wait time asked for by the API, in milliseconds */
        readonly retryAfter?: number,
        options?: { cause?: unknown }
    ) {
        super(message, options);
        this.name = 'AiError';
    }
}

function kindOfStatus(status: number, message: string): AiErrorKind {
    if (status === 401 || status === 403 || (status === 400 && /api.?key/i.test(message))) return 'key';
    if (status === 429) return 'rate';
    if (status === 404) return 'model';
    if ([500, 502, 503, 504].includes(status)) return 'busy';
    return 'unknown';
}

// Checked by name, so that the SDK isn't loaded just to recognise its errors
const isApiError = (error: unknown): error is ApiError =>
    error instanceof Error && error.name === 'ApiError' && typeof (error as ApiError).status === 'number';

export function toAiError(error: unknown): AiError {
    if (error instanceof AiError) return error;
    const cause = { cause: error };

    if (isApiError(error)) {
        const kind = kindOfStatus(error.status, error.message);
        // The message is the JSON error body, which may hold a RetryInfo entry
        const delay = error.message.match(/"retryDelay":\s*"([\d.]+)s"/);
        return new AiError(
            kind,
            kind === 'unknown' ? `The request failed (HTTP ${error.status}).` : undefined,
            delay ? Number(delay[1]) * 1000 : undefined,
            cause
        );
    }

    // What fetch throws without a connection differs between browsers
    const message = error instanceof Error ? error.message : String(error);
    if (/failed to fetch|networkerror|network error|load failed|sending request/i.test(message)) {
        return new AiError('network', undefined, undefined, cause);
    }
    if (error instanceof SyntaxError) return new AiError('invalid', undefined, undefined, cause);
    return new AiError('unknown', undefined, undefined, cause);
}
