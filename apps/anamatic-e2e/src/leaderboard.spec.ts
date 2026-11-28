import { expect, test } from '@playwright/test';

const ownGame = {
    _id: '507f1f77bcf86cd799439011',
    username: 'Alex',
    isOwnGame: true,
    characters: ['H', 'Ä', 'U', 'S', 'E', 'R', 'N', 'T', 'O'],
    totalScore: 24,
    wordsCount: 1,
};
const otherGame = {
    ...ownGame,
    _id: '507f1f77bcf86cd799439012',
    username: 'Sam',
    isOwnGame: false,
};

const leaderboardUrl = '**/api/game/leaderboard';

test.beforeEach(async ({ page }) => {
    await page.route('**/api/auth/refresh', (route) => route.fulfill({ json: { access_token: 'test-token' } }));
    await page.route('**/api/status/', (route) => route.fulfill({ json: { awake: true } }));
});

test('opens the leaderboard from the profile and returns to it', async ({ page }) => {
    await page.route('**/api/game/{last,best}', (route) => route.fulfill({ json: [] }));
    await page.route(leaderboardUrl, (route) => route.fulfill({ json: [] }));
    await page.goto('/personal');
    await page.getByRole('button', { name: 'Bestenliste' }).click();

    await expect(page.getByRole('heading', { name: 'Bestenliste', exact: true })).toBeVisible();
    await expect(page.getByText('Bisher wurden noch keine Spiele gespielt.')).toBeVisible();
    await page.getByRole('button', { name: 'Zurück' }).click();
    await expect(page).toHaveURL(/\/personal$/);
});

test('shows a spinner while the leaderboard is pending and then shows the games', async ({ page }) => {
    let sendLeaderboard!: () => void;
    const responseReady = new Promise<void>((resolve) => {
        sendLeaderboard = resolve;
    });
    await page.route(leaderboardUrl, async (route) => {
        await responseReady;
        await route.fulfill({ json: [ownGame, otherGame] });
    });
    await page.goto('/leaderboard');

    const loading = page.getByRole('status').filter({ hasText: 'Lade Bestenliste' });
    await expect(loading).toBeVisible();
    await expect(loading.locator('mat-spinner')).toBeVisible();
    await expect(page.getByText('Fehler beim Laden der Bestenliste.')).toHaveCount(0);

    sendLeaderboard();
    await expect(page.locator('.leaderboard-entry')).toHaveCount(2);
    await expect(loading).toHaveCount(0);
});

test('shows the error message when loading actually fails', async ({ page }) => {
    await page.route(leaderboardUrl, (route) => route.fulfill({ status: 500 }));
    await page.goto('/leaderboard');
    await expect(page.getByRole('alert')).toHaveText(/Fehler beim Laden der Bestenliste\./);
    await expect(page.getByText('Lade Bestenliste...')).toHaveCount(0);
});

test('resumes an owned game with its saved board, words, and score', async ({ page }) => {
    // The leaderboard can respond before the separate backend status check reports ready.
    await page.route('**/api/status/', (route) => route.fulfill({ json: { awake: false } }));
    await page.route(leaderboardUrl, (route) => route.fulfill({ json: [ownGame, otherGame] }));
    await page.route(`**/api/game/${ownGame._id}`, (route) =>
        route.fulfill({ json: { ...ownGame, words: [{ word: 'Häuser', points: 24 }] } }),
    );
    await page.goto('/leaderboard');

    const ownRow = page.locator('.leaderboard-entry').filter({ hasText: ownGame.username });
    const otherRow = page.locator('.leaderboard-entry').filter({ hasText: otherGame.username });
    await expect(ownRow.getByRole('button', { name: 'Herausfordern' })).toHaveCount(0);
    await expect(otherRow.getByRole('button', { name: 'Herausfordern' })).toBeVisible();
    await expect(otherRow.getByRole('button', { name: 'Weiterspielen' })).toHaveCount(0);
    await ownRow.getByRole('button', { name: 'Weiterspielen' }).click();

    await expect(page).toHaveURL(new RegExp(`/game/${ownGame._id}$`));
    await expect(page.getByText('Deine Punktzahl: 24')).toBeVisible();
    await expect(page.locator('app-letters-display .box:not(.action)')).toHaveText(ownGame.characters);

    const dwdsUrl = 'https://www.dwds.de/wb/H%C3%A4user';
    const wordLink = page.getByRole('link', { name: 'Häuser | 24' });
    await expect(wordLink).toHaveAttribute('href', dwdsUrl);
    await page.context().route(dwdsUrl, (route) => route.fulfill({ body: 'DWDS definition' }));
    const newTab = page.waitForEvent('popup');
    await wordLink.click();
    await expect(await newTab).toHaveURL(dwdsUrl);
    await expect(page).toHaveURL(new RegExp(`/game/${ownGame._id}$`));
});
