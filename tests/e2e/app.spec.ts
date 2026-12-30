import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { KEY, expect, expectSaved, generate, newProject, test } from './gemini';

const cards = (page: Page) => page.getByRole('button', { name: /^Open .* in the editor$/ });
const preview = (page: Page) => page.frameLocator('iframe[title="Preview"]');

test('generate, edit and reload keeps everything', async ({ page }) => {
    await generate(page);
    await cards(page).first().click();
    await expect(preview(page).getByRole('heading')).toHaveText('Fresh bread');

    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await preview(page).getByRole('heading').click();
    const text = page.getByRole('textbox', { name: 'Text', exact: true });
    await text.fill('Warm rolls');
    await text.blur();
    await expect(preview(page).getByRole('heading')).toHaveText('Warm rolls');
    await expectSaved(page, 'Warm rolls');

    await page.reload();
    await expect(cards(page)).toHaveCount(3);
    await cards(page).first().click();
    await expect(preview(page).getByRole('heading')).toHaveText('Warm rolls');
    // The files that the page links, under their own names
    await expect(preview(page).getByRole('heading')).toHaveCSS('color', 'rgb(163, 52, 31)');
});

test('a generated page cannot read the API key', async ({ page }) => {
    await generate(page);
    const card = page.frameLocator('iframe[title^="Preview of"]').first();
    await expect(card.locator('#out')).toHaveText('blocked / nothing');

    await cards(page).first().click();
    await expect(preview(page).locator('#out')).toHaveText('blocked / nothing');
    await expect(page.locator('iframe[title="Preview"]')).not.toHaveAttribute('sandbox', /allow-same-origin/);
    expect(await page.evaluate(() => localStorage.getItem('flashui_gemini_key'))).toBe(KEY);
});

test('a link in a design does not open the app inside the preview', async ({ page }) => {
    await generate(page);
    await cards(page).first().click();
    await preview(page).getByRole('link', { name: 'Pricing' }).click();
    await expect(page.getByText(/\/pricing/)).toBeVisible();
    await expect(preview(page).getByRole('heading')).toHaveText('Fresh bread');
});

test('a failed generation says why and can be retried', async ({ page, gemini }) => {
    await newProject(page);
    gemini.failWith = 404;
    await page.getByRole('button', { name: 'Generate Variants' }).click();
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(3);
    await expect(page.getByRole('paragraph').filter({ hasText: 'This model is not available.' })).toHaveCount(3);

    gemini.failWith = null;
    await page.getByRole('button', { name: 'Retry' }).first().click();
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(2);
    await expect(page.frameLocator('iframe[title^="Preview of"]').first().getByRole('heading')).toHaveText('Fresh bread');
});

test('a closed project can be brought back', async ({ page }) => {
    await generate(page);
    await page.getByRole('button', { name: 'Close project Bakery' }).click();
    await expect(cards(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(cards(page)).toHaveCount(3);
});

test('a broken saved setting does not blank the app', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('flashui_models', '{not json'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByRole('button', { name: 'Start New Project' })).toBeVisible();
});

test('the Generate button is on screen at 390 px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await newProject(page);
    const button = page.getByRole('button', { name: 'Generate Variants' });
    await expect(button).toBeInViewport({ ratio: 1 });
});

test('the axe scan has no critical findings', async ({ page }) => {
    const scan = async (screen: string) => {
        // Text that is still fading in would be measured too faint
        await page.evaluate(() => Promise.all(document.getAnimations()
            .filter(a => a.effect?.getComputedTiming().iterations !== Infinity)
            .map(a => a.finished.catch(() => {}))));
        const { violations } = await new AxeBuilder({ page }).exclude('iframe').analyze();
        const critical = violations.filter(v => v.impact === 'critical');
        expect(critical.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' ')}`), screen).toEqual([]);
    };

    await page.goto('/');
    await page.getByRole('alertdialog').waitFor();
    await scan('key warning');
    await newProject(page);
    await scan('brief');
    await page.getByRole('button', { name: 'Generate Variants' }).click();
    await expect(cards(page)).toHaveCount(3);
    await scan('dashboard');
    await cards(page).first().click();
    await expect(preview(page).getByRole('heading')).toBeVisible();
    await scan('editor');
    await page.getByRole('button', { name: 'Code', exact: true }).click();
    await expect(page.locator('.monaco-editor').first()).toBeVisible();
    await scan('code');
});

test('a design can be renamed from the variant menu', async ({ page }) => {
    await generate(page);
    await cards(page).first().click();
    await page.getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    const field = page.getByRole('textbox', { name: 'New design name' });
    await field.fill('Sourdough');
    await field.press('Enter');
    await expect(page.getByRole('button', { name: 'Actions for Sourdough' })).toBeVisible();
});
