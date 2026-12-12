// pages/TransferStatusPage.js
// Handles the status-transition dialogs for a stock transfer. The row kebab action is
// opened by StockTransferPage.action(key, label); these methods then drive the dialog
// that appears and confirm it.
//
// Known so far: Open = an alertify confirm ("…Are you sure you want to open… Yes/No") →
// click "Yes" (.ajs-ok). Ship/Received/Approve/Close dialogs are handled generically
// (fill any date with today, pick "Direct" routing if present, click the primary button);
// refined as their exact structure is confirmed during the state-machine walk.

class TransferStatusPage {
  constructor(page) { this.page = page; }

  async _captureDialog() {
    return this.page.evaluate(() => {
      const m = document.querySelector('.alertify .ajs-dialog, .modal-content, [role="dialog"], .swal2-popup');
      if (!m) return null;
      return {
        text: m.textContent.replace(/\s+/g, ' ').trim().substring(0, 220),
        buttons: Array.from(m.querySelectorAll('button')).map(b => b.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean),
        hasDate: !!m.querySelector('.dp__input, input[placeholder*="Date" i]'),
        hasRouting: /transit|direct|route/i.test(m.textContent || ''),
      };
    });
  }

  /** Generic confirm: optionally fill a date + pick routing, then click the primary button. */
  async _confirm({ date = false, routing = null, packageType = null, qtyInPackage = null, primary = ['Yes', 'Confirm', 'Submit', 'Save'] } = {}) {
    const page = this.page;
    const dlg = await this._captureDialog();
    if (dlg) console.log('   dialog:', JSON.stringify(dlg));

    if (routing && routing !== 'direct' && routing.viaTransitLocation) {
      // pick "via transit" option then choose the transit location
      await page.locator('label:has-text("Transit"), input[value*="transit" i]').first().click().catch(() => {});
      await page.waitForTimeout(500);
      await page.locator('.modal-content .multiselect, [role="dialog"] .multiselect').first().click().catch(() => {});
      await page.locator('.multiselect__option').filter({ hasText: routing.viaTransitLocation }).first().click().catch(() => {});
    } else if (routing === 'direct') {
      await page.locator('label:has-text("Direct"), input[value="direct" i]').first().click().catch(() => {});
    }
    if (packageType) {
      await page.locator('.modal-content .multiselect, [role="dialog"] .multiselect').first().click().catch(() => {});
      await page.locator('.multiselect__option').filter({ hasText: packageType }).first().click().catch(() => {});
    }
    if (qtyInPackage != null) {
      await page.locator('.modal-content input[type="number"], [role="dialog"] input[type="number"]').first().fill(String(qtyInPackage)).catch(() => {});
    }
    if (date) {
      await page.locator('.dp__input, input[placeholder*="Date" i]').first().click().catch(() => {});
      await page.waitForTimeout(400);
      await page.locator('.dp__today').first().click().catch(() => {});
      await page.locator('.dp__action_select, button:has-text("Select")').first().click().catch(() => {});
    }

    const sel = ['.ajs-ok', ...primary.map(t => `.alertify button:has-text("${t}")`), ...primary.map(t => `.modal-content button:has-text("${t}")`), ...primary.map(t => `[role="dialog"] button:has-text("${t}")`)].join(', ');
    await page.locator(sel).first().click({ timeout: 10000 });
    await page.waitForTimeout(3500);
    return page.evaluate(() => (document.querySelector('.alertify-notifier .ajs-message') || {}).textContent?.replace(/\s+/g, ' ').trim() || null);
  }

  async open() { return this._confirm({ primary: ['Yes', 'Confirm'] }); }

  /**
   * Request Order Approve. The kebab "Approve" navigates to a "Package Type details"
   * page (/stock-transfers/{id}/shipping-details): pick a Package Type ("Select Type"),
   * set Package Type Quantity, then click the "Approve" button.
   */
  async approve(packageType, qtyInPackage) {
    const page = this.page;
    await page.waitForTimeout(2000); // page load
    const ms = page.locator('.multiselect:has(input[placeholder="Select Type"]), tbody .multiselect').first();
    if (await ms.count() > 0) {
      await ms.click().catch(() => {});
      await page.waitForTimeout(500);
      const opt = packageType
        ? page.locator('.multiselect__option').filter({ hasText: packageType }).first()
        : page.locator('.multiselect__option').first();
      await opt.click().catch(() => {});
      await page.waitForTimeout(400);
    }
    if (qtyInPackage != null) {
      await page.locator('tbody input[type="number"], input[type="number"]').first().fill(String(qtyInPackage)).catch(() => {});
      await page.waitForTimeout(300);
    }
    await page.locator('button:has-text("Approve")').last().click({ timeout: 10000 }).catch((e) => console.log('approve btn err', e.message));
    await page.waitForTimeout(3000);
    const ok = page.locator('.ajs-ok, .alertify button:has-text("Yes")').first();
    if (await ok.count() > 0 && await ok.isVisible().catch(() => false)) { await ok.click().catch(() => {}); await page.waitForTimeout(3000); }
    return page.evaluate(() => (document.querySelector('.alertify-notifier .ajs-message') || {}).textContent?.replace(/\s+/g, ' ').trim() || null);
  }

  /**
   * Ship dialog: requires a "shipped type" (this is the direct-vs-transit routing).
   * routing = 'direct' | { viaTransitLocation: name }. Driver/Vehicle are optional.
   */
  async markAsShipped(routing = 'direct') {
    const page = this.page;
    const scope = '.modal-content';
    // shipped type = the FIRST multiselect in the dialog. Options include "Direct"
    // (direct shipment) and transit options — this is the routing choice.
    const typeMs = page.locator(`${scope} .multiselect`).first();
    await typeMs.click({ timeout: 10000 });
    await page.waitForTimeout(500);
    const opts = await page.evaluate(() => Array.from(document.querySelectorAll(`.modal-content .multiselect__option`)).map(o => o.textContent.replace(/\s+/g, ' ').trim()).filter(t => !/No elements|List is empty/.test(t)));
    const wantTransit = routing && routing.viaTransitLocation;
    const target = wantTransit ? (opts.find(o => /transit/i.test(o)) || opts[1] || opts[0]) : (opts.find(o => /^direct/i.test(o)) || opts[0]);
    await page.locator(`${scope} .multiselect__option`).filter({ hasText: target }).first().click().catch(() => {});
    await page.waitForTimeout(600);
    if (wantTransit) {
      const transitMs = page.locator(`${scope} .multiselect`).nth(1);
      await transitMs.click().catch(() => {});
      await page.locator(`${scope} .multiselect__option`).filter({ hasText: routing.viaTransitLocation }).first().click().catch(() => {});
      await page.waitForTimeout(400);
    }
    await page.locator(`${scope} button:has-text("Submit")`).first().click({ timeout: 10000 });
    await page.waitForTimeout(4000);
    return page.evaluate(() => (document.querySelector('.alertify-notifier .ajs-message') || {}).textContent?.replace(/\s+/g, ' ').trim() || null);
  }

  async markAsReceived(receivedDate = true) { return this._confirm({ date: !!receivedDate, primary: ['Receive', 'Mark', 'Submit', 'Yes', 'Confirm'] }); }

  /**
   * Delivery-note page (/stock-transfers/{id}/delivery-note): the "Received" qty input
   * defaults to the full shipped quantity. For a FULL receipt, just click "Close".
   * For a partial receipt, set opts.received first then click "Partial Receive".
   */
  async addDeliveryNote({ received } = {}) {
    const page = this.page;
    await page.waitForTimeout(1500);
    if (received != null) {
      await page.locator('tbody input[type="number"]').first().fill(String(received)).catch(() => {});
      await page.waitForTimeout(400);
      await page.locator('button:has-text("Partial Receive")').first().click({ timeout: 10000 }).catch(() => {});
    } else {
      await page.locator('button:has-text("Close")').filter({ hasNotText: 'Back' }).last().click({ timeout: 10000 });
    }
    await page.waitForTimeout(1800);
    const ok = page.locator('.ajs-ok, .alertify button:has-text("Yes")').first();
    if (await ok.count() > 0 && await ok.isVisible().catch(() => false)) { await ok.click().catch(() => {}); await page.waitForTimeout(3000); }
    await page.waitForTimeout(2500);
    return page.evaluate(() => (document.querySelector('.alertify-notifier .ajs-message') || {}).textContent?.replace(/\s+/g, ' ').trim() || null);
  }

  /** Full-receipt close from the delivery-note page. */
  async closeTransfer() { return this.addDeliveryNote({}); }
  async confirmDiscrepancy() { return this._confirm({ primary: ['Confirm', 'Yes'] }); }
  /** Cancel a transfer (Draft/Open) — alertify confirm. */
  async cancel() { return this._confirm({ primary: ['Yes', 'Confirm'] }); }
}

module.exports = { TransferStatusPage };
