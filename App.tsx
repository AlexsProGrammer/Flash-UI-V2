/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect } from 'react';
import { Dashboard } from './components/dashboard/Dashboard';
import { EditorLayout } from './components/editor/EditorLayout';
import { GlobalSettingsModal } from './components/GlobalSettingsModal';
import { ApiKeyWarning } from './components/ApiKeyWarning';
import { useProjectStore } from './store';
import { useStorageStatus, watchOtherTabs } from './lib/storage';
import { showWarning } from './utils/toastNotifications';
import { Toaster, toast } from 'sonner';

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
      <Toaster position="bottom-right" theme="dark" />
      {!loaded ? (
        <div role="status" className="w-full h-full flex items-center justify-center bg-[#09090b] text-sm text-white/40">
          Loading your projects...
        </div>
      ) : (
        <>
          <ApiKeyWarning />
          <GlobalSettingsModal />
          {viewMode === 'dashboard' ? <Dashboard /> : <EditorLayout />}
        </>
      )}
    </>
  );
}

export default App;