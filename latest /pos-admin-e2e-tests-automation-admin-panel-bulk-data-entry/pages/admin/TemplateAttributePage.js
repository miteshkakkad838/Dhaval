// pages/admin/TemplateAttributePage.js
// Module: Inventory → Templates → (row) Attributes
// URL: https://posqa.artisanscloud.com.my/admin/templates/<templateId>/attributes
//
// Screen shape (as rendered by QA):
//   Heading           "Attributes of Template: <name>"
//   Table             Name, Code, Field Type, Created By/At, Updated By/At, Action(Edit|Delete)
//   Buttons           "Back to Templates", "Attach Attribute"
//
// "Attach Attribute" opens a modal (`.fixed.inset-0.z-[9000]`) holding a
// SINGLE-select "Select Attribute" picker and a Submit button — so several
// attributes are attached one at a time, not in one go.
//
// Detaching uses the same AlertifyJS confirmation as the Templates list
// (`.alertify .ajs-dialog`, YES = `button.ajs-ok`). It sets no `role="dialog"`
// and never enters `#headlessui-portal-root`, so the usual dialog selectors
// find nothing and the control can look dead when it is not.

class TemplateAttributePage {
  constructor(page) {
    this.page = page;

    // ─── Screen ───
    this.heading = page.locator('h1,h2,h3').filter({ hasText: /Attributes of Template/i }).first();
    this.attachButton = page.locator('button:has-text("Attach Attribute"), a:has-text("Attach Attribute")').first();
    this.backButton = page.locator('button:has-text("Back to Templates"), a:has-text("Back to Templates")').first();
    this.listSearchField = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();

    // ─── Attach modal ───
    this.attachModal = page.locator('div.fixed.inset-0').filter({ hasText: /Attach Attribute To Template/i }).first();
    this.attributeDropdown = page.locator('.multiselect:has(input[placeholder="Select Attribute"])');
    this.attachSubmitButton = this.attachModal.locator('button:has-text("Submit")').first();

    // ─── Feedback ───
    this.toast = page.locator('.alertify-notifier .ajs-message').first();
    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    this.validationMessages = this.validationErrors.filter({ hasNotText: /^\s*\*\s*$/ });

    // ─── Confirmation dialog (AlertifyJS — NOT role="dialog") ───
    this.confirmDialog = page.locator('.alertify .ajs-dialog');
    this.confirmYesButton = this.confirmDialog.locator('button.ajs-ok');
    this.confirmNoButton = this.confirmDialog.locator('button.ajs-cancel');
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  async goto(templateId) {
    await this.page.goto(`/admin/templates/${templateId}/attributes`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(1200);
  }

  /** The template name this screen belongs to, read from the heading */
  async templateName() {
    const text = await this.heading.innerText().catch(() => '');
    return text.replace(/\s+/g, ' ').replace(/^Attributes of Template:\s*/i, '').trim();
  }

  // ─── Reading ─────────────────────────────────────────────────────────────────

  /** Attribute names currently attached, in table order */
  async attachedNames() {
    return this.page.evaluate(() => [...document.querySelectorAll('tbody tr')]
      .filter((r) => !/No records to show/i.test(r.innerText))
      .map((r) => (r.querySelector('td')?.innerText || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean));
  }

  /** Full rows keyed by column header */
  async attachedRows() {
    return this.page.evaluate(() => {
      const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.replace(/\s+/g, ' ').trim());
      return [...document.querySelectorAll('tbody tr')]
        .filter((r) => !/No records to show/i.test(r.innerText))
        .map((r) => {
          const tds = [...r.querySelectorAll('td')];
          const out = {};
          heads.forEach((h, i) => { if (tds[i]) out[h] = tds[i].innerText.replace(/\s+/g, ' ').trim(); });
          return out;
        });
    });
  }

  async isEmpty() {
    return (await this.attachedNames()).length === 0;
  }

  // ─── Attaching ───────────────────────────────────────────────────────────────

  async openAttachModal() {
    await this.attachButton.click();
    await this.attachModal.waitFor({ state: 'visible', timeout: 15000 });
    await this.page.waitForTimeout(500);
  }

  /** Options the picker offers (real ones only) */
  async availableAttributes() {
    const ms = this.attributeDropdown.first();
    const cls = (await ms.getAttribute('class')) || '';
    if (!cls.includes('multiselect--active')) {
      await ms.locator('.multiselect__tags').click();
      await this.page.waitForTimeout(1200);
    }
    const opts = await ms.locator('.multiselect__option').allInnerTexts().catch(() => []);
    return opts.map((o) => o.replace(/\s+/g, ' ').trim())
      .filter((o) => !/No elements found|List is empty/i.test(o));
  }

  async selectAttribute(name) {
    const ms = this.attributeDropdown.first();
    const cls = (await ms.getAttribute('class')) || '';
    if (!cls.includes('multiselect--active')) {
      await ms.locator('.multiselect__tags').click();
      await this.page.waitForTimeout(1000);
    }
    // Exact match: "Style" and "Styles" both exist, and a substring filter would
    // happily pick the wrong one.
    const option = ms.locator('.multiselect__option')
      .filter({ hasNotText: /No elements found|List is empty/i })
      .filter({ hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
      .first();
    await option.waitFor({ state: 'visible', timeout: 15000 });
    await option.click();
    await this.page.waitForTimeout(400);
  }

  async submitAttach() {
    // An open option list sits over the Submit button and swallows the click.
    // Blur the picker to close just the list — Escape would dismiss the whole
    // modal and take the Submit button with it.
    const ms = this.attributeDropdown.first();
    const cls = (await ms.getAttribute('class')) || '';
    if (cls.includes('multiselect--active')) {
      await ms.locator('.multiselect__input').first().evaluate((e) => e.blur()).catch(() => {});
      await this.page.waitForTimeout(400);
    }
    await this.attachSubmitButton.click();
    await this.page.waitForTimeout(3000);
  }

  /**
   * Attach one attribute end to end. Returns true when the attribute is listed
   * afterwards — the screen is re-read rather than trusting the modal closing.
   */
  async attach(templateId, attributeName) {
    await this.goto(templateId);
    await this.openAttachModal();
    await this.selectAttribute(attributeName);
    await this.submitAttach();
    await this.goto(templateId);
    return (await this.attachedNames()).includes(attributeName);
  }

  /** Attach several, one at a time — the picker takes a single value per submit */
  async attachAll(templateId, attributeNames) {
    const result = {};
    for (const name of attributeNames) {
      result[name] = await this.attach(templateId, name);
    }
    return result;
  }

  // ─── Detaching ───────────────────────────────────────────────────────────────

  /** Detach an attribute; returns true when the row is gone afterwards */
  async detach(templateId, attributeName, { confirm = true } = {}) {
    await this.goto(templateId);
    const row = this.page.locator('tbody tr').filter({ hasText: attributeName }).first();
    if (!(await row.count())) return true;

    await row.locator('button.action-pill--delete, button:has-text("Delete")').first().click();
    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
    await (confirm ? this.confirmYesButton : this.confirmNoButton).click();
    await this.page.waitForTimeout(2500);

    await this.goto(templateId);
    return !(await this.attachedNames()).includes(attributeName);
  }
}

module.exports = { TemplateAttributePage };
