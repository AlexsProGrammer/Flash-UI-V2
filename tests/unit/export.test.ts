import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { downloadProjectAsZip, downloadVariantAsZip } from '../../lib/export';
import { useProjectStore } from '../../store';
import { file, seedProject, variant } from './helpers';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

async function savedPaths() {
    const blob = vi.mocked(saveAs).mock.lastCall![0] as Blob;
    const zip = await JSZip.loadAsync(blob);
    return Object.values(zip.files).filter(f => !f.dir).map(f => f.name);
}

describe('ZIP export', () => {
    it('keeps designs with the same name apart', async () => {
        const id = seedProject(variant('a', { name: 'Same' }), variant('b', { name: 'Same' }), variant('c', { name: 'Same' }));
        await downloadProjectAsZip(useProjectStore.getState().projects[id]);
        expect(await savedPaths()).toEqual([
            'test/01-same/index.html', 'test/02-same/index.html', 'test/03-same/index.html'
        ]);
    });

    it('keeps unsafe file names inside the folder', async () => {
        const names = ['../../evil.js', '/etc/passwd', 'a\\..\\b.css', 'evil.js'];
        await downloadVariantAsZip(variant('a', { currentFiles: names.map(name => file(name, name)) }));
        const paths = await savedPaths();
        expect(paths).toHaveLength(4);
        for (const path of paths) expect(path).not.toMatch(/^\/|\.\.|\\/);
    });
});
