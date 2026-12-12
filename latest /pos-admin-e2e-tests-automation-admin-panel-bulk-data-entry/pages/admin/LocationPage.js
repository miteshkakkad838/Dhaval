// pages/admin/LocationPage.js

class LocationPage {
  constructor(page) {
    this.page = page;

    // Simple named inputs
    this.nameField                 = page.locator('[name="name"]').first();
    this.codeField                 = page.locator('[name="code"]').first();
    this.emailField                = page.locator('[name="email"]').first();
    this.phoneField                = page.locator('[name="phone_numbers[0][phone]"]').first();
    this.mobileField               = page.locator('[name="mobile"]').first();
    this.faxField                  = page.locator('[name="fax"]').first();
    this.registrationField         = page.locator('[name="registration_number"]').first();
    this.sstNumberField            = page.locator('[name="sst_number"]').first();
    this.websiteField              = page.locator('[name="web_site"]').first();

    // Address inputs
    this.addressLine1Field         = page.locator('[name="address_line_1"]').first();
    this.addressLine2Field         = page.locator('[name="address_line_2"]').first();
    this.areaCodeField             = page.locator('[name="area_code"]').first();

    // VueMultiselect dropdowns — identified by their placeholder text
    this.countryDropdown           = page.locator('.multiselect:has(input[placeholder="Select Country"])');
    this.stateDropdown             = page.locator('.multiselect:has(input[placeholder="Select State"])');
    this.cityDropdown              = page.locator('.multiselect:has(input[placeholder="Select City"])');
    this.brandDropdown             = page.locator('.multiselect:has(input[placeholder="Select Brands"])');
    this.regionDropdown            = page.locator('.multiselect:has(input[placeholder="Select Region"])');

    // Business rules
    this.salesReturnDaysField      = page.locator('[name="sales_return_days_limit"]').first();
    this.creditNoteExpiryField     = page.locator('[name="credit_note_expiration_days"]').first();
    this.cashOutLimitInfoField     = page.locator('[name="cash_out_limit_info"]').first();
    this.cashOutLimitWarningField  = page.locator('[name="cash_out_limit_warning"]').first();
    this.cashOutLimitRestrictField = page.locator('[name="cash_out_limit_restrict"]').first();
    this.priceFallDownField        = page.locator('[name="price_fall_down_percentage"]').first();
    this.openTimeField             = page.locator('[name="open_time"]').first();
    this.closeTimeField            = page.locator('[name="close_time"]').first();

    // Text fields
    this.receiptFooterField        = page.locator('[name="receipt_footer"]').first();
    this.disclaimerField           = page.locator('[name="disclaimer"]').first();

    // Status toggle — first form-check-input on the page (Status field)
    this.statusToggle              = page.locator('input.form-check-input').first();

    // Buttons — scoped outside any dialog
    this.saveButton                = page.locator('button[type="submit"]').filter({ hasNot: page.locator('[role="dialog"]') }).first();
    this.cancelButton              = page.locator('button:has-text("Cancel")').filter({ hasNot: page.locator('[role="dialog"]') }).first();

    // Success: app redirects to the locations list (/admin/locations)
    // Use a locator that only exists on the list page, not the create page
    this.successToast              = page.locator('.alertify-notifier .ajs-success, h2:has-text("Locations"), table').first();
    this.errorToast                = page.locator('.alertify-notifier .ajs-error, .alertify-notifier .ajs-danger, .alertify-notifier .ajs-warning').first();
    this.validationErrors          = page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
  }

  /** Close the Notifications modal if it is blocking the page */
  async _dismissModal() {
    const dialog = this.page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
      await this.page.locator('[role="dialog"] button:has-text("Close")').first().click({ timeout: 5000 }).catch(() => {});
      await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    }
  }

  async save() {
    await this._dismissModal();
    // Use the main form Submit button (not the one inside the modal)
    await this.page.locator('button[type="submit"]').last().click();
  }

  /**
   * Reliable success signal: a real save returns 302 → redirects to the
   * locations LIST (/admin/locations). A failed save stays on /create.
   * (The transient "added successfully" alertify toast also confirms it.)
   */
  async expectCreated(timeout = 10000) {
    await this.page.waitForURL(/\/admin\/locations(\?.*)?$/, { timeout });
  }

  /**
   * Open the edit page of a previously-created location by its code.
   * Uses the list search box so it works regardless of pagination.
   */
  async gotoEditByCode(code) {
    await this.page.goto('/admin/locations');
    await this.page.waitForLoadState('networkidle');
    await this._dismissModal();

    // Filter the list down to the matching row via the search box
    const searchBox = this.page.locator('input[type="search"]').first();
    await searchBox.fill(code);
    await this.page.waitForTimeout(1500); // allow the (debounced) filter to apply

    const editHref = await this.page.evaluate((c) => {
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      for (const row of rows) {
        if (row.textContent.includes(c)) {
          const link = row.querySelector('a[href*="/edit"]');
          if (link) return link.getAttribute('href');
        }
      }
      return null;
    }, code);

    if (!editHref) throw new Error(`Location with code "${code}" not found in list after search`);

    await this.page.goto(editHref);
    await this.page.waitForLoadState('networkidle');
    await this._dismissModal();
  }

  /** VueMultiselect: dismiss any open modal, click wrapper, type, pick option */
  async selectDropdownOption(multiselectWrapper, value) {
    await this._dismissModal();
    await multiselectWrapper.click();
    const input = multiselectWrapper.locator('.multiselect__input');
    await input.fill(value);
    await this.page
      .locator('.multiselect__option span')
      .filter({ hasText: value })
      .first()
      .click();
  }

  async fillForm(data) {
    if (data.name             !== undefined) await this.nameField.fill(data.name);
    if (data.code             !== undefined) await this.codeField.fill(data.code);
    if (data.email            !== undefined) await this.emailField.fill(data.email);
    if (data.phone            !== undefined) await this.phoneField.fill(data.phone);
    if (data.mobile           !== undefined) await this.mobileField.fill(data.mobile);
    if (data.fax              !== undefined) await this.faxField.fill(data.fax);
    if (data.registrationNumber !== undefined) await this.registrationField.fill(data.registrationNumber);
    if (data.sstNumber        !== undefined) await this.sstNumberField.fill(data.sstNumber);
    if (data.website          !== undefined) await this.websiteField.fill(data.website);

    if (data.addressLine1     !== undefined) await this.addressLine1Field.fill(data.addressLine1);
    if (data.addressLine2     !== undefined) await this.addressLine2Field.fill(data.addressLine2);
    if (data.areaCode         !== undefined) await this.areaCodeField.fill(data.areaCode);

    if (data.country  !== undefined) await this.selectDropdownOption(this.countryDropdown, data.country);
    if (data.state    !== undefined) await this.selectDropdownOption(this.stateDropdown,   data.state);
    if (data.city     !== undefined) await this.selectDropdownOption(this.cityDropdown,     data.city);
    if (data.brand    !== undefined) await this.selectDropdownOption(this.brandDropdown,    data.brand);
    if (data.region   !== undefined) await this.selectDropdownOption(this.regionDropdown,   data.region);

    if (data.salesReturnDays      !== undefined) await this.salesReturnDaysField.fill(data.salesReturnDays);
    if (data.creditNoteExpiry     !== undefined) await this.creditNoteExpiryField.fill(data.creditNoteExpiry);
    if (data.cashOutLimitInfo     !== undefined) await this.cashOutLimitInfoField.fill(data.cashOutLimitInfo);
    if (data.cashOutLimitWarning  !== undefined) await this.cashOutLimitWarningField.fill(data.cashOutLimitWarning);
    if (data.cashOutLimitRestrict !== undefined) await this.cashOutLimitRestrictField.fill(data.cashOutLimitRestrict);

    if (data.receiptFooter !== undefined) await this.receiptFooterField.fill(data.receiptFooter);
    if (data.disclaimer    !== undefined) await this.disclaimerField.fill(data.disclaimer);

    if (data.openTime  !== undefined) await this.openTimeField.fill(data.openTime);
    if (data.closeTime !== undefined) await this.closeTimeField.fill(data.closeTime);
  }
}

module.exports = { LocationPage };
