/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React from 'react';
import { get } from 'idb-keyval';
import { useProjectStore } from '../store';
import { exportAllProjects } from '../lib/export';
import { STORAGE_NAME } from '../lib/storage';
import type { Project } from '../types';

const BUTTON = 'text-sm rounded-lg px-4 py-2 border border-white/15 text-white/80 hover:text-white hover:bg-white/10 transition-colors';

/** What is on screen is newer than what is saved, so it comes first. */
async function exportProjects() {
    let projects = Object.values(useProjectStore.getState().projects) as Project[];
    if (projects.length === 0) {
        const saved = await get(STORAGE_NAME);
        projects = Object.values(saved?.state.projects ?? {});
    }
    exportAllProjects(projects);
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
    state = { error: null as Error | null };

    static getDerivedStateFromError(error: Error) {
        return { error };
    }

    componentDidCatch(error: Error) {
        console.error(error);
    }

    render() {
        if (!this.state.error) return this.props.children;

        return (
            <div role="alert" className="w-full h-full flex flex-col items-center justify-center gap-4 bg-[#09090b] text-white p-6 text-center">
                <h1 className="text-2xl font-bold">Something went wrong</h1>
                <p className="text-sm text-white/60 max-w-md break-words">{this.state.error.message}</p>
                <div className="flex gap-3">
                    <button className={BUTTON} onClick={() => window.location.reload()}>Reload</button>
                    <button className={BUTTON} onClick={() => exportProjects().catch(console.error)}>Export my projects</button>
                </div>
            </div>
        );
    }
}
