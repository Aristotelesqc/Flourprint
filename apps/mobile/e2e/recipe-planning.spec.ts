import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { expectRecipeRevision, enterEditor, editorSection, showPlanning } from './ui-actions';

const routed = (page: Page) => page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)');
// L111 adds weighing checkboxes to Planning; assertions below still forbid authoring inputs.
const modal = (page: Page) => page.locator('ion-modal:not(.overlay-hidden)');
const footer = (page: Page) =>
  routed(page).locator('ion-footer:visible, [data-testid="recipe-draft-bar"]:visible');
const scrollTop = (page: Page) =>
  routed(page)
    .locator('ion-content')
    .evaluate(
      async (host) =>
        (
          await (
            host as HTMLElement & { getScrollElement(): Promise<HTMLElement> }
          ).getScrollElement()
        ).scrollTop,
    );
const setScroll = (page: Page, top: number) =>
  routed(page)
    .locator('ion-content')
    .evaluate(async (host, value) => {
      (
        await (
          host as HTMLElement & { getScrollElement(): Promise<HTMLElement> }
        ).getScrollElement()
      ).scrollTop = value;
    }, top);

for (const english of [false, true]) {
  test(`Recipe tabs keep their complete labels inside separate buttons at larger text${english ? ' @en' : ''}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 851 });
    await page.goto('/recipes');
    await page.getByText('Poolish + tangzhong', { exact: true }).first().click();
    await expectRecipeRevision(page, 1);
    await expect(routed(page)).toHaveCount(1);
    await page.addStyleTag({ content: 'html, body { font-size: 20.8px !important; }' });
    const tabs = routed(page).getByRole('tablist');
    const bounds = await tabs.getByRole('tab').evaluateAll((buttons) =>
      buttons.map((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const rect = button.getBoundingClientRect();
        return {
          label: button.textContent,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          text: [...range.getClientRects()].map((r) => ({
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
          })),
        };
      }),
    );
    expect(bounds.map((b) => b.label)).toEqual(
      english ? ['Recipe', 'Planning', 'History'] : ['Recette', 'Planification', 'Historique'],
    );
    expect(new Set(bounds.map((button) => button.top)).size).toBe(1);
    for (const button of bounds)
      for (const text of button.text) {
        expect(text.left, button.label ?? '').toBeGreaterThanOrEqual(button.left - 1);
        expect(text.right, button.label ?? '').toBeLessThanOrEqual(button.right + 1);
        expect(text.top).toBeGreaterThanOrEqual(button.top - 1);
        expect(text.bottom).toBeLessThanOrEqual(button.bottom + 1);
      }
  });
  const suffix = english ? ' @en' : '';
  const openSaved = async (page: Page) => {
    await page.setViewportSize({ width: english ? 393 : 360, height: 851 });
    await page.emulateMedia({ colorScheme: english ? 'light' : 'dark' });
    await page.goto('/recipes');
    await page.getByText('Poolish + tangzhong', { exact: true }).first().click();
    await expectRecipeRevision(page, 1);
    await expect(routed(page)).toHaveCount(1);
  };
  const recipe = (page: Page) =>
    routed(page).getByRole('tab', { name: english ? 'Recipe' : 'Recette', exact: true });
  const planningPencils = (page: Page) =>
    routed(page).getByRole('button', { name: /Edit .+ in recipe|Modifier .+ dans la recette/ });
  const scheduleDetails = (page: Page) =>
    routed(page).getByRole('button', {
      name: english ? 'Schedule details' : 'Détail de l’échéancier',
      exact: true,
    });
  const close = async (page: Page) => {
    await modal(page)
      .getByRole('button', { name: english ? 'Close' : 'Fermer', exact: true })
      .click();
    await expect(modal(page)).toHaveCount(0);
  };

  test(`Planning uses relative times until a clock anchor is chosen${suffix}`, async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-05T08:00:00-05:00') });
    await openSaved(page);
    await page.setViewportSize({ width: 360, height: 851 });
    await page.addStyleTag({ content: 'html, body { font-size: 20.8px !important; }' });
    await showPlanning(page);
    const view = routed(page);
    const time = view.getByTestId('planning-step-time-poolish');
    const relative = view.getByRole('button', {
      name: english ? 'Relative' : 'Relatif',
      exact: true,
    });
    const datetime = view.locator('input[type="datetime-local"]:visible');
    await expect(relative).toHaveAttribute('aria-pressed', 'true');
    await scheduleDetails(page).click();
    await expect(time).toHaveText(/^\+0 min\s*–\s*\+12 h$/);
    await expect(datetime).toHaveCount(0);

    await view.getByRole('button', { name: english ? 'Now' : 'Maintenant', exact: true }).click();
    await expect(time).toHaveText(
      english ? /^08:00\s*AM\s*–\s*08:00\s*PM$/i : /^08:00\s*–\s*20:00$/,
    );
    await relative.click();
    await expect(time).toHaveText(/^\+0 min\s*–\s*\+12 h$/);

    await view
      .getByRole('button', { name: english ? 'At a time' : 'À une heure', exact: true })
      .click();
    await expect(datetime).toHaveValue('');
    await expect(time).toHaveText(/^\+0 min\s*–\s*\+12 h$/);
    await datetime.fill('2026-11-05T07:00');
    await expect(time).toHaveText(
      english ? /^07:00\s*AM\s*–\s*07:00\s*PM$/i : /^07:00\s*–\s*19:00$/,
    );
    await datetime.fill('');
    await expect(time).toHaveText(/^\+0 min\s*–\s*\+12 h$/);
    await view
      .getByRole('button', { name: english ? 'Ready by' : 'Prêt pour', exact: true })
      .click();
    await expect(datetime).toHaveValue('');
    await expect(time).toHaveText(/^\+0 min\s*–\s*\+12 h$/);
  });

  test(`Planning phase windows show elapsed time, cooling and unknown constraints${suffix}`, async ({
    page,
  }) => {
    await openSaved(page);
    await page.setViewportSize({ width: 360, height: 851 });
    await page.addStyleTag({ content: 'html, body { font-size: 20.8px !important; }' });
    await showPlanning(page);

    const view = routed(page);
    const total = view.getByTestId('planning-window-total');
    const cooking = view.getByTestId('planning-window-cooking');
    await expect(total).toContainText('+20 h 10 min');
    await expect(view.getByTestId('planning-window-component:poolish')).toContainText('+12 h');
    await expect(cooking).toContainText('+20 h 10 min');
    await expect(view.getByTestId('planning-window-mainDough')).toBeVisible();
    await expect(scheduleDetails(page)).toHaveAttribute('aria-expanded', 'false');

    await view
      .getByRole('button', { name: english ? 'Ready by' : 'Prêt pour', exact: true })
      .click();
    const when = view.locator('input[type="datetime-local"]:visible');
    await when.fill('2026-11-05T14:00');
    const finish = english ? /04:00\s*PM/i : /16:00/;
    await expect(total).toContainText(finish);
    await expect(cooking).toContainText(finish);
    await when.fill('');

    await recipe(page).click();
    await enterEditor(page);
    await editorSection(page, 'steps');
    await view
      .getByRole('button', {
        name: english ? 'Edit step Mix' : 'Modifier l’étape Pétrissage',
        exact: true,
      })
      .click();
    const duration = modal(page).getByLabel(english ? 'Duration of Mix' : 'Durée : Pétrissage', {
      exact: true,
    });
    await duration.fill('');
    await duration.press('Enter');
    await close(page);
    await showPlanning(page);
    await expect(total).toContainText(english ? 'Mix' : 'Pétrissage');
    await expect(total).not.toContainText(/\+|20 h 10 min/);

    const target = view.getByRole('combobox', {
      name: english ? /^Ready at the end of/ : /^Prêt à la fin de/,
    });
    const date = '2026-11-05T14:00';
    const refusalText = english
      ? 'The end of the selected step depends on steps without a duration.'
      : 'La fin de l’étape choisie dépend d’étapes sans durée.';
    const refusal = view.getByRole('alert').filter({ hasText: refusalText });
    await expect(target).toHaveValue('bake');
    await when.fill(date);
    await expect(refusal).toHaveCount(1);
    await expect(refusal).toBeVisible();
    await expect(target).toHaveAttribute('aria-invalid', 'true');
    await expect(target).toHaveAccessibleDescription(refusalText);
    await expect(total).toContainText(english ? 'Mix' : 'Pétrissage');
    const poolishWindow = view.getByTestId('planning-window-component:poolish');
    await expect(poolishWindow).toContainText('+12 h');
    await scheduleDetails(page).click();
    const poolishTime = view.getByTestId('planning-step-time-poolish');
    await expect(poolishTime).toHaveText(/^\+0 min\s*–\s*\+12 h$/);

    await target.selectOption('poolish');
    await expect(when).toHaveValue(date);
    await expect(refusal).toHaveCount(0);
    await expect(target).not.toHaveAttribute('aria-invalid', 'true');
    await expect(target).not.toHaveAttribute('aria-describedby', /.+/);
    await expect(poolishTime).toContainText(english ? /02:00\s*PM/i : /14:00/);

    await target.selectOption('bake');
    await expect(refusal).toBeVisible();
    await when.fill('');
    await expect(refusal).toHaveCount(0);
    await expect(poolishTime).toHaveText(/^\+0 min\s*–\s*\+12 h$/);
  });

  test(`Planning displays generated times and keeps time, target and scroll across tabs${suffix}`, async ({
    page,
  }) => {
    await openSaved(page);
    await showPlanning(page);
    await routed(page)
      .getByRole('button', { name: english ? 'Ready by' : 'Prêt pour', exact: true })
      .click();
    const when = routed(page).locator('input[type="datetime-local"]:visible');
    const target = routed(page).getByRole('combobox', {
      name: english ? /^Ready at the end of/ : /^Prêt à la fin de/,
    });
    await when.fill('2026-11-05T14:00');
    await target.selectOption('proof');
    const details = scheduleDetails(page);
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    await details.press('Enter');
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await setScroll(page, 260);
    await expect.poll(() => scrollTop(page)).toBe(260);
    await expect(planningPencils(page)).toHaveCount(0);
    const timing = routed(page).getByTestId('planning-step-time-proof');
    await expect(timing).toHaveText(/\d.*–.*\d/);
    const timingBefore = await timing.innerText();
    await recipe(page).click();
    await showPlanning(page);
    await expect.poll(() => scrollTop(page)).toBe(260);
    await expect(when).toHaveValue('2026-11-05T14:00');
    await expect(target).toHaveValue('proof');
    await expect(details).toHaveAttribute('aria-expanded', 'true');
    await expect(
      routed(page).locator('input:not([type="datetime-local"]):not([type="checkbox"]):visible'),
    ).toHaveCount(0);
    await expect(timing).toHaveText(timingBefore);
    await details.click();
    await expect(details).toHaveAttribute('aria-expanded', 'false');
    await expect(routed(page).getByTestId('planning-window-total')).toBeVisible();
  });

  test(`Recipe owns authored durations; Planning preserves pending invalid composition${suffix}`, async ({
    page,
  }) => {
    await openSaved(page);
    await enterEditor(page);
    await editorSection(page, 'steps');
    const openMix = () =>
      routed(page)
        .getByRole('button', {
          name: english ? 'Edit step Mix' : 'Modifier l’étape Pétrissage',
          exact: true,
        })
        .click();
    await openMix();
    const duration = modal(page).getByLabel(english ? 'Duration of Mix' : 'Durée : Pétrissage', {
      exact: true,
    });
    await duration.fill('12 min');
    await duration.press('Enter');
    await close(page);
    await editorSection(page, 'composition');
    const water = routed(page).getByLabel(
      english ? 'Water, Final mix (g)' : 'Eau, Mélange final (g)',
      { exact: true },
    );
    await water.fill('abc');
    await water.blur();
    await showPlanning(page);
    await scheduleDetails(page).click();
    await expect(routed(page).locator('input:not([type="checkbox"]):visible')).toHaveCount(0);
    await expect(
      routed(page).getByText('12 min', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(planningPencils(page)).toHaveCount(0);
    await recipe(page).click();
    await enterEditor(page);
    await expect(water).toHaveValue('abc');
    await expect(water).toHaveAttribute('aria-invalid', 'true');
    await expect(
      footer(page).getByRole('button', {
        name: english ? 'Save' : 'Enregistrer',
        exact: true,
      }),
    ).toBeDisabled();
    await water.fill('200');
    await water.press('Enter');
    await editorSection(page, 'steps');
    await openMix();
    await expect(duration).toHaveValue('12 min');
    await close(page);
    await footer(page)
      .getByRole('button', { name: english ? 'Save' : 'Enregistrer', exact: true })
      .click();
    await expect(footer(page).getByRole('status')).toHaveCount(0);
    await showPlanning(page);
    await expect(
      routed(page).getByText('12 min', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(routed(page).locator('input:not([type="checkbox"]):visible')).toHaveCount(0);
  });

  test(`Method uses the existing fermentation authoring path and preserves Auto${suffix}`, async ({
    page,
  }) => {
    await openSaved(page);
    await enterEditor(page);
    await editorSection(page, 'result');
    const auto = routed(page).getByRole('button', {
      name: english
        ? 'Bulk fermentation: duration from the model'
        : 'Pointage : durée selon le modèle',
      exact: true,
    });
    await auto.click();
    await expect(auto).toHaveAttribute('aria-pressed', 'true');
    await expect(
      routed(page).getByLabel(english ? 'Duration of Bulk fermentation' : 'Durée : Pointage', {
        exact: true,
      }),
    ).toHaveCount(0);
    await editorSection(page, 'steps');
    await routed(page)
      .getByRole('button', {
        name: english ? 'Edit step Bulk fermentation' : 'Modifier l’étape Pointage',
        exact: true,
      })
      .click();
    await expect(
      modal(page).getByLabel(english ? 'Duration of Bulk fermentation' : 'Durée : Pointage', {
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(modal(page).getByText(english ? /^Duration:/ : /^Durée:/)).toBeVisible();
    await close(page);
    await expect(auto).toHaveAttribute('aria-pressed', 'true');
    await showPlanning(page);
    await expect(routed(page).locator('input:not([type="checkbox"]):visible')).toHaveCount(0);
    await expect(routed(page).getByText(/^≈ /).filter({ visible: true })).not.toHaveCount(0);
    await recipe(page).click();
    await enterEditor(page);
    await editorSection(page, 'result');
    await expect(auto).toHaveAttribute('aria-pressed', 'true');
  });

  test(`A fold style survives clearing and retyping its interval; explicit removal resets it${suffix}`, async ({
    page,
  }) => {
    await openSaved(page);
    await enterEditor(page);
    await editorSection(page, 'steps');
    const bulk = routed(page).getByRole('button', {
      name: english ? 'Edit step Bulk fermentation' : 'Modifier l’étape Pointage',
      exact: true,
    });
    await bulk.click();
    const count = modal(page).getByLabel(english ? 'Number of sets' : 'Nombre de séries', {
      exact: true,
    });
    const interval = modal(page).getByLabel(
      english ? 'Interval between sets' : 'Intervalle entre les séries',
      { exact: true },
    );
    const style = modal(page).getByLabel('Style', { exact: true });
    await count.fill('3');
    await count.press('Enter');
    await interval.fill('20 min');
    await interval.press('Enter');
    await style.selectOption('coilFold');
    await interval.fill('');
    await interval.press('Enter');
    await interval.fill('40 min');
    await interval.press('Enter');
    await expect(style).toHaveValue('coilFold');
    await close(page);
    await footer(page)
      .getByRole('button', { name: english ? 'Save' : 'Enregistrer', exact: true })
      .click();
    await enterEditor(page);
    await editorSection(page, 'steps');
    await bulk.click();
    await expect(style).toHaveValue('coilFold');
    await modal(page)
      .getByRole('button', {
        name: english ? 'Remove the folds' : 'Retirer les rabats',
        exact: true,
      })
      .click();
    await count.fill('2');
    await count.press('Enter');
    await interval.fill('20 min');
    await interval.press('Enter');
    await expect(style).toHaveValue('');
  });

  test(`Hydration lock exists in editing only; consultation shows hydration without edit button or lock glyph${suffix}`, async ({
    page,
  }) => {
    await openSaved(page);
    const hydrationEdit = routed(page).getByRole('button', {
      name: english ? 'Edit hydration' : 'Modifier l’hydratation',
      exact: true,
    });
    await expect(hydrationEdit).toHaveCount(0);
    await expect(
      routed(page).getByRole('img', {
        name: english ? /Hydration (locked|unlocked)/ : /Hydratation (verrouillée|déverrouillée)/,
      }),
    ).toHaveCount(0);
    await enterEditor(page);
    await expect(footer(page).getByRole('status')).toHaveText(english ? 'Up to date' : 'À jour');
    await expect(
      footer(page).getByRole('button', {
        name: english ? 'Save' : 'Enregistrer',
        exact: true,
      }),
    ).toBeDisabled();
    const lock = routed(page).getByRole('button', {
      name: english ? /^Lock the hydration at/ : /^Verrouiller l’hydratation à/,
    });
    await expect(lock).toBeVisible();
    await lock.click();
    const rate = routed(page).getByLabel(english ? 'Hydration (%)' : 'Hydratation (%)', {
      exact: true,
    });
    await expect(rate).toBeDisabled();
    await expect(rate).toHaveAttribute('aria-describedby', /.+/);
    expect(
      await rate.evaluate((input) => {
        const id = input.getAttribute('aria-describedby');
        return id ? document.getElementById(id)?.textContent : undefined;
      }),
    ).toContain(english ? 'locked' : 'verrouillée');
    await footer(page)
      .getByRole('button', { name: english ? 'Save' : 'Enregistrer', exact: true })
      .click();
    await expectRecipeRevision(page, 2);
    await expect(hydrationEdit).toHaveCount(0);
    await expect(
      routed(page).getByRole('img', {
        name: english ? /Hydration (locked|unlocked)/ : /Hydratation (verrouillée|déverrouillée)/,
      }),
    ).toHaveCount(0);
    await enterEditor(page);
    await routed(page)
      .getByRole('button', {
        name: english ? 'Unlock the hydration' : 'Déverrouiller l’hydratation',
        exact: true,
      })
      .click();
    await expect(rate).toBeEnabled();
    await expect(rate).not.toHaveAttribute('aria-describedby', /.+/);
    await footer(page)
      .getByRole('button', { name: english ? 'Save' : 'Enregistrer', exact: true })
      .click();
    await expectRecipeRevision(page, 3);
    await expect(hydrationEdit).toHaveCount(0);
    await expect(
      routed(page).getByRole('img', {
        name: english ? /Hydration (locked|unlocked)/ : /Hydratation (verrouillée|déverrouillée)/,
      }),
    ).toHaveCount(0);
  });
}

test('removing a step from the Recipe sheet dismisses it and returns focus to a visible action', async ({
  page,
}) => {
  await page.goto('/recipes');
  await page.getByText('Poolish + tangzhong', { exact: true }).first().click();
  await expectRecipeRevision(page, 1);
  await expect(routed(page)).toHaveCount(1);
  await routed(page)
    .getByRole('button', { name: 'Modifier l’étape Façonnage', exact: true })
    .click();
  await expect(modal(page)).toBeVisible();
  await modal(page).getByRole('button', { name: 'Supprimer l’étape', exact: true }).click();
  const confirmation = page
    .locator('ion-modal:not(.overlay-hidden)')
    .filter({ has: page.getByRole('heading', { name: 'Façonnage', exact: true }) });
  await confirmation
    .getByRole('button', { name: 'Annuler', exact: true })
    .filter({ hasText: 'Annuler' })
    .click();
  await expect(confirmation).toBeHidden();
  await expect(modal(page)).toBeVisible();
  await expect(modal(page).locator('ion-title')).toHaveText('Façonnage');
  await modal(page).getByRole('button', { name: 'Supprimer l’étape', exact: true }).click();
  await confirmation.getByRole('button', { name: 'Supprimer l’étape', exact: true }).dblclick();
  await expect(confirmation).toBeHidden();
  await expect(modal(page)).toHaveCount(0);
  const methodHeading = routed(page)
    .getByTestId('recipe-method')
    .locator('[tabindex="-1"]')
    .first();
  await expect(methodHeading).toBeFocused();
  await expect(
    routed(page).getByRole('button', { name: 'Modifier l’étape Façonnage', exact: true }),
  ).toHaveCount(0);
  await showPlanning(page);
  await expect(
    routed(page).getByRole('button', { name: 'Modifier Façonnage dans la recette', exact: true }),
  ).toHaveCount(0);
  await expect(routed(page).locator('input:not([type="checkbox"]):visible')).toHaveCount(0);
});
