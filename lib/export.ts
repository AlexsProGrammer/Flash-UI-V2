import type JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { Project, SavedStyle, Variant } from '../types';

const MAX_IMPORT_MB = 50;
const MAX_IMPORT_BYTES = MAX_IMPORT_MB * 1024 * 1024;

/** Keeps a file path inside the ZIP: no `..`, no leading `/`. */
const cleanPath = (path: string) =>
    path.split(/[/\\]/).filter(part => part !== '' && part !== '.' && part !== '..').join('/') || 'file';

const slug = (text: string) =>
    text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);

// The schema is only needed to check an imported file
const loadSchema = () => import('./projectSchema');

// Loaded when the first ZIP is made
const createZip = async () => new (await import('jszip')).default();

function addFiles(zip: JSZip, variant: Variant) {
    const used = new Set<string>();
    variant.currentFiles.forEach(file => {
        let name = cleanPath(file.name);
        // Different names may be equal once cleaned
        for (let i = 2; used.has(name); i++) name = `${i}-${cleanPath(file.name)}`;
        used.add(name);
        zip.file(name, file.content);
    });
}

export const downloadVariantAsZip = async (variant: Variant) => {
    const zip = await createZip();
    addFiles(zip, variant);
    const content = await zip.generateAsync({ type: "blob" });
    saveAs(content, `${slug(variant.name) || 'variant'}-${variant.id}.zip`);
};

export const downloadProjectAsZip = async (project: Project) => {
    const zip = await createZip();
    const root = zip.folder(slug(project.title) || 'project')!;

    // The number keeps folders apart when designs share a name
    Object.values(project.variants).forEach((variant, i) => {
        const name = slug(variant.name || variant.styleDirective || variant.styleSpec?.name || '') || 'design';
        addFiles(root.folder(`${String(i + 1).padStart(2, '0')}-${name}`)!, variant);
    });

    const content = await zip.generateAsync({ type: "blob" });
    saveAs(content, `${slug(project.title) || 'project'}-${project.id}.zip`);
};

const toJsonBlob = (data: unknown) => new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });

const withoutHistory = (project: Project): Project => ({
    ...project,
    variants: Object.fromEntries(
        Object.entries(project.variants).map(([id, v]) => [id, { ...v, history: [], historyIndex: -1 }])
    )
});

/** Leaves out the version history if the file would be too large to import again. */
function toImportableBlob(projects: Project[], wrap: (projects: Project[]) => unknown): Blob {
    const blob = toJsonBlob(wrap(projects));
    return blob.size <= MAX_IMPORT_BYTES ? blob : toJsonBlob(wrap(projects.map(withoutHistory)));
}

export const exportProjectAsJson = (project: Project) => {
    const blob = toImportableBlob([project], ([p]) => p);
    saveAs(blob, `${slug(project.title) || 'project'}-${project.id}.json`);
};

export const exportAllProjects = (projects: Project[]) => {
    const blob = toImportableBlob(projects, list => ({ projects: list }));
    saveAs(blob, `flash-ui-backup-${new Date().toISOString().slice(0, 10)}.json`);
};

export const importProjectsFromJson = async (file: File): Promise<Project[]> => {
    if (file.size > MAX_IMPORT_BYTES) throw new Error(`The file is larger than ${MAX_IMPORT_MB} MB.`);
    return (await loadSchema()).parseImport(await file.text());
};

export const exportStyles = (styles: SavedStyle[]) => {
    const name = styles.length === 1 ? slug(styles[0].spec.name) || 'style' : 'flash-ui-styles';
    saveAs(toJsonBlob({ styles }), `${name}.json`);
};

export const importStylesFromJson = async (file: File): Promise<SavedStyle[]> => {
    if (file.size > MAX_IMPORT_BYTES) throw new Error(`The file is larger than ${MAX_IMPORT_MB} MB.`);
    return (await loadSchema()).parseStyles(await file.text());
};
