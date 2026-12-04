const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

async function runVerification() {
  console.log('--- STARTING PHASE 5 KALA CUSTOM VERIFICATION ---');
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page = await browser.newPage();
  const results = {
    viewports: {},
    sections: {},
    validation: {},
    links: {},
    screenshots: {}
  };

  const artifactDir = path.resolve('C:/Users/91766/.gemini/antigravity/brain/d36d000a-422f-42f4-9479-0d1025c8fb31');

  try {
    // 1. Test Viewports & Overflow
    const viewports = [
      { width: 1440, height: 900, name: 'desktop-1440' },
      { width: 1280, height: 800, name: 'laptop-1280' },
      { width: 768, height: 1024, name: 'tablet-768' },
      { width: 390, height: 844, name: 'mobile-390' },
      { width: 360, height: 740, name: 'small-mobile-360' },
    ];

    for (const vp of viewports) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await page.goto('http://localhost:5173/custom-apparel', { waitUntil: 'networkidle2' });

      const overflow = await page.evaluate(() => {
        const docEl = document.documentElement;
        return {
          scrollWidth: docEl.scrollWidth,
          clientWidth: docEl.clientWidth,
          hasOverflow: docEl.scrollWidth > docEl.clientWidth,
        };
      });

      results.viewports[vp.name] = {
        viewport: `${vp.width}x${vp.height}`,
        hasOverflow: overflow.hasOverflow,
        scrollWidth: overflow.scrollWidth,
        clientWidth: overflow.clientWidth,
      };
      console.log(`[Viewport ${vp.name}] ${vp.width}px: Overflow = ${overflow.hasOverflow}`);
    }

    // 2. Desktop Screenshots & Section Verifications (at 1440px)
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:5173/custom-apparel', { waitUntil: 'networkidle2' });

    // Section A
    const heroTitle = await page.$eval('.kala-custom-hero-title', el => el.innerText);
    const heroDesc = await page.$eval('.kala-custom-hero-desc', el => el.innerText);
    const hasHeroStartBtn = await page.$('#start-project-hero-btn') !== null;

    results.sections.sectionA = {
      heroTitle: heroTitle.replace(/\n/g, ' '),
      hasCorrectHeadline: heroTitle.includes('YOUR VISION') && heroTitle.includes('OUR CRAFT'),
      hasHeroStartBtn,
      heroDescPresent: heroDesc.length > 20
    };

    // Section B
    const serviceCards = await page.$$eval('.kala-service-card', cards => {
      return cards.map(c => ({
        title: c.querySelector('.kala-service-title')?.innerText,
        features: Array.from(c.querySelectorAll('.kala-service-features li')).map(li => li.innerText.trim())
      }));
    });
    results.sections.sectionB = {
      cardCount: serviceCards.length,
      cards: serviceCards
    };

    // Section C
    const processSteps = await page.$$eval('.kala-process-card', steps => {
      return steps.map(s => ({
        num: s.querySelector('.kala-process-number')?.innerText,
        title: s.querySelector('.kala-process-title')?.innerText
      }));
    });
    results.sections.sectionC = {
      stepCount: processSteps.length,
      steps: processSteps
    };

    // Section D (MOQ)
    const moqHeadline = await page.$eval('.kala-moq-headline', el => el.innerText);
    results.sections.sectionD = {
      moqHeadline,
      has25Moq: moqHeadline.includes('25')
    };

    // Section E (Enquiry Form Validation)
    // Click submit empty
    await page.click('.kala-submit-btn');
    await new Promise(r => setTimeout(r, 300));

    const validationErrors = await page.$$eval('.field-error-text', els => els.map(e => e.innerText));
    results.validation.emptySubmitErrors = validationErrors;

    // Fill below MOQ (e.g. quantity = 10)
    await page.type('#custom-full-name', 'Vikramaditya Rathore');
    await page.type('#custom-email', 'vikram@example.com');
    await page.type('#custom-phone', '9876543210');
    
    // Clear and type 10 in quantity
    await page.evaluate(() => {
      const qInput = document.getElementById('custom-quantity');
      qInput.value = '';
    });
    await page.type('#custom-quantity', '10');
    await page.type('#custom-design-req', 'Need 10 embroidered t-shirts with chest logo');

    await page.click('.kala-submit-btn');
    await new Promise(r => setTimeout(r, 300));

    const moqErrors = await page.$$eval('.field-error-text', els => els.map(e => e.innerText));
    results.validation.underMoqErrors = moqErrors;

    // Section F (Business Branding link)
    const bizBrandingLink = await page.$eval('.kala-business-callout-actions a', a => a.getAttribute('href'));
    results.links.businessBrandingHref = bizBrandingLink;

    // Section G (Closing CTA)
    const closingTitle = await page.$eval('.closing-cta-title', el => el.innerText);
    results.sections.sectionG = {
      closingTitle,
      hasWhatsAppBtn: await page.$('.kala-closing-cta-section .kala-btn-whatsapp') !== null
    };

    // Take Desktop Screenshot
    const desktopScreenshotPath = path.join(artifactDir, 'kala_custom_desktop.png');
    await page.screenshot({ path: desktopScreenshotPath, fullPage: true });
    results.screenshots.desktop = desktopScreenshotPath;
    console.log(`Saved desktop screenshot to ${desktopScreenshotPath}`);

    // Take Mobile Screenshot (390px)
    await page.setViewport({ width: 390, height: 844 });
    await page.goto('http://localhost:5173/custom-apparel', { waitUntil: 'networkidle2' });
    const mobileScreenshotPath = path.join(artifactDir, 'kala_custom_mobile.png');
    await page.screenshot({ path: mobileScreenshotPath, fullPage: true });
    results.screenshots.mobile = mobileScreenshotPath;
    console.log(`Saved mobile screenshot to ${mobileScreenshotPath}`);

    console.log('--- RESULTS SUMMARY ---');
    console.log(JSON.stringify(results, null, 2));

  } catch (err) {
    console.error('Verification error:', err);
  } finally {
    await browser.close();
  }
}

runVerification();
