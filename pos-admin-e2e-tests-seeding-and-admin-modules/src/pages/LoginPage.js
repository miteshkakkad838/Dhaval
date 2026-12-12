// @ts-check
// src/pages/LoginPage.js
//
// Login, used once by global.setup.js and again by the cases that need a
// different identity: read-only (STK-020), no-permission (NEG-010) and a
// second counter (STK-016, NEG-016).
//
// StockPositionPage lives here too: it is the inventory oracle every M9
// assertion compares against, and it is read-only for this suite.

const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { route } = require('../config/selectors');

class LoginPage extends BasePage {
  /** The login screen itself — named `open` so it does not shadow BasePage.goto(path). */
  async open() {
    await this.page.goto(route('route.login'), { waitUntil: 'domcontentloaded' });
  }

  /**
   * @param {string} username
   * @param {string} password
   */
  async login(username, password) {
    await this.open();
    await this.fill('login.username', username);
    await this.fill('login.password', password);
    await this.click('login.submit');
  }

  async expectLoggedIn() {
    await expect(this.loc('login.loggedInMarker')).toBeVisible({ timeout: 30000 });
  }

  /**
   * @param {string} username
   * @param {string} password
   */
  async loginAndVerify(username, password) {
    await this.login(username, password);
    await this.expectLoggedIn();
  }

  errorMessage() {
    return this.loc('login.error');
  }
}

class StockPositionPage extends BasePage {
  /** @param {string} product */
  async gotoFor(product) {
    await this.page.goto(route('route.stockPosition'), { waitUntil: 'domcontentloaded' });
    await this.fill('inv.stockPositionSearch', product);
    await this.page.keyboard.press('Enter');
  }

  /**
   * On-hand for a product at the active location. Every M9 assertion compares
   * this before and after a finalise, so it reads live and never caches.
   * @param {string} product
   */
  async onHand(product) {
    await this.gotoFor(product);
    const text = await this.textOf('inv.stockPositionOnHand');
    const match = text.replace(/[,\s]/g, '').match(/-?\d+(\.\d+)?/);
    return match ? Number(match[0]) : Number.NaN;
  }
}

module.exports = { LoginPage, StockPositionPage };
