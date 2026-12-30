import { describe, expect, it } from 'vitest';
import { buildPreview } from '../../lib/preview/buildPreview';
import { ELEMENT_ID } from '../../lib/preview/elements';
import { file } from './helpers';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const scripts = (html: string) => [...parse(html).querySelectorAll('script')].map(s => s.textContent);
const styles = (html: string) => [...parse(html).querySelectorAll('style')].map(s => s.textContent).join('\n');

const page = (head: string, body = '') => file('index.html', `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`);

describe('buildPreview', () => {
    it('keeps `$\'` and `$&` in code as they are', () => {
        const js = `const price = '$' + 5; const a = "$'"; const b = '$&';`;
        const css = `p::after { content: "$& $'"; }`;
        const html = buildPreview([page(''), file('script.js', js), file('styles.css', css)]);
        expect(scripts(html)).toContain(js);
        expect(styles(html)).toBe(css);
    });

    it('does not let `</script>` in a string end the script', () => {
        const js = `document.title = '</script><p id="out">';`;
        const html = buildPreview([page('', '<div></div>'), file('script.js', js)]);
        expect(parse(html).getElementById('out')).toBeNull();
        expect(scripts(html).some(s => s?.includes('<\\/script><p'))).toBe(true);
    });

    it.each(['style.css', 'css/main.css'])('loads the stylesheet the page links, such as %s', name => {
        const html = buildPreview([page(`<link rel="stylesheet" href="./${name}">`), file(name, 'body { color: red }')]);
        expect(styles(html)).toContain('color: red');
        expect(parse(html).querySelector('link')).toBeNull();
    });

    it('loads a script under the name the page links', () => {
        const html = buildPreview([page('', '<script src="app.js"></script>'), file('app.js', 'window.ran = 1')]);
        expect(scripts(html)).toContain('window.ran = 1');
    });

    it('keeps the page\'s own classes in dark mode', () => {
        const files = [file('index.html', '<html class="theme-a"><body></body></html>')];
        const root = parse(buildPreview(files, { dark: true })).documentElement;
        expect([...root.classList].sort()).toEqual(['dark', 'theme-a']);
    });

    it('numbers the elements in the preview only', () => {
        const files = [page('', '<p>a</p>')];
        expect(buildPreview(files)).toContain(`${ELEMENT_ID}="0"`);
        expect(files[0].content).not.toContain(ELEMENT_ID);
    });
});
