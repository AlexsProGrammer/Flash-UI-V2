/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { Suspense, lazy, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Dashboard } from './components/dashboard/Dashboard';
import { GlobalSettingsModal } from './components/GlobalSettingsModal';
import { ApiKeyWarning } from './components/ApiKeyWarning';
import { useProjectStore } from './store';
import { useStorageStatus, watchOtherTabs } from './lib/storage';
import { overlayHost } from './lib/overlayHost';
import { showWarning } from './utils/toastNotifications';
import { Toaster, toast } from 'sonner';

// The editor brings Monaco along, so it is loaded when it is first opened
const EditorLayout = lazy(() => import('./components/editor/EditorLayout').then(m => ({ default: m.EditorLayout })));

const Loading = ({ children }: { children: React.ReactNode }) => (
  <main className="w-full h-full flex items-center justify-center bg-[#09090b] text-sm text-white/60">
    <h1 role="status">{children}</h1>
  </main>
);

function App() {
  const viewMode = useProjectStore(state => state.viewMode);
  const loaded = useStorageStatus(state => state.loaded);

  useEffect(() => {
    let warning: string | number | undefined;
    const stop = watchOtherTabs(() => {
      warning ??= showWarning(
        'Flash UI is open in another tab',
        'The tabs overwrite each other\'s changes. Close one of them.'
      );
    });
    return () => {
      stop();
      if (warning !== undefined) toast.dismiss(warning);
    };
  }, []);

  return (
    <>
      {createPortal(<Toaster position="bottom-right" theme="dark" />, overlayHost)}
      {!loaded ? (
        <Loading>Loading your projects...</Loading>
      ) : (
        <>
          <ApiKeyWarning />
          <GlobalSettingsModal />
          {viewMode === 'dashboard' ? <Dashboard /> : (
            <Suspense fallback={<Loading>Loading the editor...</Loading>}>
              <EditorLayout />
            </Suspense>
          )}
        </>
      )}
    </>
  );
}

export default App;