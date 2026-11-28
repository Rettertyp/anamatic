import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    // Roll the first face of each die so the board always has multiple E tiles.
    await page.addInitScript(() => {
        Math.random = () => 0;
    });
    await page.route('**/api/auth/refresh', (route) => route.fulfill({ status: 401 }));
    await page.route('**/api/status/', (route) => route.fulfill({ json: { awake: true } }));
});

test('shares the draft between mouse clicks and keyboard edits', async ({ page }) => {
    await page.route('**/api/word/ee', (route) => route.fulfill({ json: { wordExists: true, points: 2 } }));
    await page.goto('/game');

    const input = page.getByRole('textbox', { name: 'Eingabe' });
    const tiles = page.getByRole('button', { name: 'e', exact: true });
    const submit = page.getByRole('button', { name: 'Wort eingeben' });
    const shift = page.getByRole('button', { name: 'Umschalttaste' });
    await expect(submit).toBeDisabled();
    await input.press('Enter');
    await expect(page.locator('.wordbox-word')).toHaveCount(0);
    await input.fill(' ');
    await input.press('Enter');
    await expect(input).toHaveValue(' ');
    await expect(shift).toHaveAttribute('aria-pressed', 'true');
    await input.press('Shift+E');
    await expect(input).toHaveValue(' E');
    await expect(shift).toHaveAttribute('aria-pressed', 'false');
    await input.clear();

    await tiles.nth(1).click();
    await expect(input).toHaveValue('e');
    await expect(tiles.nth(0)).toBeEnabled();
    await expect(tiles.nth(1)).toBeDisabled();
    await expect(submit).toBeDisabled();
    await input.press('Enter');
    await expect(input).toHaveValue('e');

    await input.press('e');
    await expect(tiles.nth(0)).toBeDisabled();
    await expect(tiles.nth(1)).toBeDisabled();
    await input.press('Backspace');
    await expect(tiles.nth(0)).toBeEnabled();
    await expect(tiles.nth(1)).toBeDisabled();

    await input.press('e');
    await input.press('Home');
    await input.press('Delete');
    await expect(tiles.nth(0)).toBeDisabled();
    await expect(tiles.nth(1)).toBeEnabled();
    await input.press('e');
    await expect(submit).toBeEnabled();
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(tiles.nth(1)).toBeEnabled();
    await expect(submit).toBeDisabled();
    await expect(page.locator('.wordbox-word')).toHaveText('ee | 2');
    await expect(page.locator('app-word-display .pending')).toHaveCount(0);
});

test.describe('touch input', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 640 } });

    test('Backspace removes the last letter and frees its exact tile', async ({ page }) => {
        await page.goto('/game');

        const input = page.getByRole('textbox', { name: 'Eingabe' });
        const backspace = page.getByRole('button', { name: 'Letztes Zeichen löschen' });
        const submit = page.getByRole('button', { name: 'Wort eingeben' });
        const lowercaseTiles = page.getByRole('button', { name: 'e', exact: true });
        await expect(backspace).toBeDisabled();
        await page.getByRole('button', { name: 'E', exact: true }).nth(1).tap();
        await lowercaseTiles.nth(0).tap();
        await expect(submit).toBeEnabled();

        await backspace.tap();
        await expect(input).toHaveValue('E');
        await expect(input).not.toBeFocused();
        await expect(lowercaseTiles.nth(0)).toBeEnabled();
        await expect(lowercaseTiles.nth(1)).toBeDisabled();
        await expect(submit).toBeDisabled();

        await backspace.tap();
        await expect(input).toHaveValue('');
        await expect(lowercaseTiles.nth(1)).toBeEnabled();
        await expect(backspace).toBeDisabled();
    });

    test('turns off Shift after the first letter and allows enabling it again mid-word', async ({ page }) => {
        await page.route('**/api/word/Er', (route) => route.fulfill({ json: { wordExists: true, points: 2 } }));
        await page.goto('/game');

        const input = page.getByRole('textbox', { name: 'Eingabe' });
        const shift = page.getByRole('button', { name: 'Umschalttaste' });
        const uppercaseTiles = page.getByRole('button', { name: 'E', exact: true });
        const lowercaseTiles = page.getByRole('button', { name: 'e', exact: true });
        const submit = page.getByRole('button', { name: 'Wort eingeben' });
        await expect(shift).toHaveAttribute('aria-pressed', 'true');
        await uppercaseTiles.nth(1).tap();
        await expect(shift).toHaveAttribute('aria-pressed', 'false');
        await expect(lowercaseTiles.nth(0)).toBeEnabled();
        await expect(lowercaseTiles.nth(1)).toBeDisabled();
        await expect(input).toHaveValue('E');
        await expect(input).not.toBeFocused();
        await expect(submit).toBeDisabled();

        await page.getByRole('button', { name: 'r', exact: true }).tap();
        await expect(input).toHaveValue('Er');
        await submit.tap();
        await expect(input).toHaveValue('');
        await expect(lowercaseTiles.nth(1)).toBeEnabled();
        await expect(shift).toHaveAttribute('aria-pressed', 'false');
        await expect(page.getByRole('link', { name: 'Er | 2' })).toHaveAttribute('href', 'https://www.dwds.de/wb/Er');

        await lowercaseTiles.nth(0).tap();
        await shift.tap();
        await page.getByRole('button', { name: 'R', exact: true }).tap();
        await expect(input).toHaveValue('eR');
        await expect(shift).toHaveAttribute('aria-pressed', 'true');
        await shift.tap();
        await page.reload();
        await expect(shift).toHaveAttribute('aria-pressed', 'true');
    });
});

test('shows each pending word only after it has been waiting for two seconds', async ({ page }) => {
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    const firstResponse = new Promise<void>((resolve) => {
        resolveFirst = resolve;
    });
    const secondResponse = new Promise<void>((resolve) => {
        resolveSecond = resolve;
    });
    await page.route(/\/api\/word\/(er|re)$/, async (route) => {
        await (route.request().url().endsWith('/er') ? firstResponse : secondResponse);
        await route.fulfill({ json: { wordExists: false } });
    });
    await page.clock.install();
    await page.goto('/game');

    const input = page.getByRole('textbox', { name: 'Eingabe' });
    const pending = page.locator('app-word-display .pending');
    await input.fill('er');
    const firstRequest = page.waitForRequest('**/api/word/er');
    await input.press('Enter');
    await firstRequest;
    await page.clock.runFor(1200);

    await input.fill('re');
    const secondRequest = page.waitForRequest('**/api/word/re');
    await input.press('Enter');
    await secondRequest;
    await expect(pending).toHaveCount(0);
    await page.clock.runFor(900);
    await expect(pending).toHaveText('er');

    resolveFirst();
    await expect(pending).toHaveCount(0);
    await page.clock.runFor(1200);
    await expect(pending).toHaveText('re');
    await expect(pending.getByRole('link')).toHaveCount(0);

    resolveSecond();
    await expect(pending).toHaveCount(0);
    await expect(page.getByText('re', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 're', exact: true })).toHaveCount(0);
});
