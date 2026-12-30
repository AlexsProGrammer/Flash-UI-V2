import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../../components/ErrorBoundary';

const Broken = (): never => {
    throw new Error('Broken data');
};

it('shows a way out instead of a blank page when the app crashes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const element = document.body.appendChild(document.createElement('div'));
    createRoot(element).render(<ErrorBoundary><Broken /></ErrorBoundary>);
    await vi.waitFor(() => expect(element.textContent).toContain('Something went wrong'));
    expect(element.textContent).toContain('Export my projects');
});
