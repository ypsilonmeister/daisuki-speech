// Optional UI regression: npm install --no-save playwright && npx playwright install chromium
// node tests/reader.cjs [URL]; CHROME_PATH and SHOTS (output dir) are optional.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = process.argv[2] || pathToFileURL(path.join(__dirname, '../index.html')).href;
const shots = process.env.SHOTS;
const timeout = {timeout: 12000};

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined, args:['--no-sandbox']});
  try {
    for (const [width, height] of [[360,740], [390,844], [1363,936]]) {
      const context = await browser.newContext({viewport:{width,height},acceptDownloads:true}); const page = await context.newPage();
      const exceptions = [];
      page.on('pageerror', e => exceptions.push(String(e)));
      await page.addInitScript(() => {
        // Exercise manual-copy fallback even when host clipboard permissions differ.
        Object.defineProperty(navigator, 'clipboard', {value: {
          writeText:async () => { throw new Error('clipboard disabled in test'); }
        }});
      });
      await page.goto(url);
      await page.locator('.line').first().waitFor(timeout);
      const geom = await page.evaluate(() => ({
        y:document.querySelector('#roll2').getBoundingClientRect().top,
        overflow:document.documentElement.scrollWidth > innerWidth,
        sections:document.querySelectorAll('section.line').length
      }));
      assert.ok(geom.y >= 0 && geom.y < height - 44);
      assert.equal(geom.overflow,false); assert.equal(geom.sections,11);
      if (shots) {
        fs.mkdirSync(shots,{recursive:true});
        await page.screenshot({path:path.join(shots,'reader-'+width+'.png')});
      }
      await page.locator('summary').click();
      await page.locator('#cats button').filter({hasText:'乗り物'}).click();
      await page.locator('#subjects button:visible').first().click();
      const title=await page.locator('#script-title').innerText();
      assert.notEqual(title,'「締切」の演説');
      assert.equal(await page.locator('#picker').evaluate(e=>e.open),false);
      await page.locator('#roll2').click();
      await page.locator('#scene-jump').selectOption('2');
      await page.waitForFunction(()=>document.activeElement.textContent==='情景の畳みかけ');
      const section=page.locator('.line').nth(2), text=section.locator('.txt');
      const before=await text.textContent();
      await section.locator('.edit').focus(); await page.keyboard.press('Enter');
      const input=page.locator('#edit-value');
      assert.equal(await input.inputValue(),before);
      assert.match(before,/\n/);
      await input.fill('消さないで\nまだ編集中'); await page.keyboard.press('Escape');
      assert.equal(await text.textContent(),before);
      await section.locator('.edit').click(); await input.fill('一行目\n\n最後の行 <b>文字</b> 🌠');
      if (shots && width===390) await page.screenshot({path:path.join(shots,'editor-390.png')});
      await page.getByRole('button',{name:'保存して固定'}).click();
      const edited=await text.textContent();
      assert.equal(edited,'一行目\n\n最後の行 <b>文字</b> 🌠');
      assert.equal(await section.locator('.reroll').isDisabled(),true); assert.equal(await text.locator('b').count(),0);
      await page.locator('#roll').click(); assert.equal(await text.textContent(),edited);
      const all=await page.locator('.line .txt').allTextContents();
      await page.locator('#share').click();
      const link=await page.locator('#manual-copy').inputValue();
      assert.match(link,/#s=v2\.[A-Za-z0-9_-]+$/);
      if (url.startsWith('file:')) assert.match(link,/^https:\/\/ypsilonmeister\.github\.io\/daisuki-speech\//);
      await page.locator('#close-copy').click();
      const fresh=await page.context().newPage();
      await fresh.goto(url.split('#')[0]+'#'+link.split('#')[1]);
      assert.deepEqual(await fresh.locator('.line .txt').allTextContents(),all);
      assert.equal(await fresh.locator('.line').nth(2).locator('.reroll').isDisabled(),true);
      await fresh.close();
      await page.locator('#copy').click();
      assert.equal(await page.locator('#manual-copy').inputValue(),all.join('\n\n'));
      await page.locator('#close-copy').click();
      await page.locator('#undo').click(); assert.equal(await text.textContent(),edited);
      await page.locator('#undo').click(); assert.equal(await text.textContent(),before);
      assert.equal(await section.locator('.reroll').isEnabled(),true);
      await section.locator('.lock').click(); assert.equal(await section.locator('.reroll').isEnabled(),false);
      await section.locator('.lock').click(); await section.locator('.reroll').click();
      await page.locator('#undo').click(); assert.equal(await text.textContent(),before);
      const prev=await page.locator('.line .txt').allTextContents();
      await page.locator('#shuffle2').click();
      const next=await page.locator('.line .txt').allTextContents();
      for(const i of [0,1,2,4,5,7]) assert.equal(next[i],prev[i]);
      await page.locator('#undo').click(); assert.deepEqual(await page.locator('.line .txt').allTextContents(),prev);
      await page.evaluate(()=>location.hash='s=v2.broken!'); await page.getByText(/この共有URLは読み込めません/).waitFor();
      assert.deepEqual(await page.locator('.line .txt').allTextContents(),prev);
      // Generate a historical-format link from this same fixture and visit it in the same tab.
      const old=await page.evaluate(()=>ChantEngine.createChantEngine(SpeechAdapter.speechConfig(data)).encodeShare());
      await page.evaluate(x=>location.hash='s='+x,old); await page.getByText(/旧形式のURL/).waitFor();
      assert.equal(await page.locator('#script-title').innerText(),'「締切」の演説');
      if(width===390) {
        const dl=page.waitForEvent('download');
        await page.locator('#png').click(); const file=await dl;
        assert.match(file.suggestedFilename(),/^演説台本-締切\.png$/);
        const bytes=fs.readFileSync(await file.path());
        assert.equal(bytes.toString('latin1',1,4),'PNG');
        const [W,H]=[bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
        assert.equal(W,1200); assert.ok(H>2000 && H<=10000);
        if(shots) fs.writeFileSync(path.join(shots,'export.png'),bytes);
        console.log('PNG:',W,H,'bytes',bytes.length);
        await section.locator('.edit').click(); await input.fill('大'.repeat(50000));
        await page.getByRole('button',{name:'保存して固定'}).click();
        await page.locator('#share').click(); await page.getByText(/共有URLに収まりません/).waitFor();
        await page.locator('#png').click(); await page.getByText(/1枚のPNGに収まりません/).waitFor();
        await page.locator('#undo').click(); await page.locator('#reset').click();
      }
      assert.deepEqual(exceptions,[]);
      console.log(width+'×'+height, JSON.stringify(geom), 'snapshot URL length', link.length);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1});
