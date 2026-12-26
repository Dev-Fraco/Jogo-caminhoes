// Testa o app num celular simulado. Uso: node app.cjs [pasta com ROMs de teste] [pasta de imagens]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), roms = process.argv[2], shots = process.argv[3];
const type = { '.html': 'text/html', '.js': 'text/javascript' };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': type[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(0);
  const url = `http://localhost:${srv.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && errors.push(m.text()));
  const shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const lcd = () => page.evaluate(() => document.getElementById('lcd').toDataURL());
  const cdp = await ctx.newCDPSession(page);
  const center = async s => { const b = await page.locator(s).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; };
  const touch = (t, pts) => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: pts.map((p, id) => ({ x: p.x, y: p.y, id })) });
  const press = async (s, ms = 90) => { await touch('touchStart', [await center(s)]); await page.waitForTimeout(ms); await touch('touchEnd', []); await page.waitForTimeout(90); };
  await page.goto(url);
  await page.waitForSelector('.cart'); await page.waitForTimeout(300);
  assert.equal(await page.locator('.cart').count(), 3);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral');
  await shot('1-estante');

  // jogar com dois dedos: direcional + A
  await page.getByText('Estrada', { exact: true }).tap(); await page.waitForTimeout(1200);
  await press('[data-k=start]'); await page.waitForTimeout(1200);
  const d = await center('#dpad'), a = await center('[data-k=a]');
  await touch('touchStart', [{ x: d.x + d.w * .35, y: d.y }, a]); await page.waitForTimeout(400);
  assert.deepEqual(await page.locator('#pad .on').evaluateAll(n => n.map(x => x.dataset.k).sort()), ['a', 'right']);
  await shot('2-jogo');
  await touch('touchMove', [{ x: d.x - d.w * .35, y: d.y }, a]); await page.waitForTimeout(100);
  assert.deepEqual(await page.locator('#pad .on').evaluateAll(n => n.map(x => x.dataset.k).sort()), ['a', 'left']);
  await touch('touchEnd', []);
  assert.equal(await page.locator('#pad .on').count(), 0);

  // salvar, avançar, carregar
  await page.tap('#menu'); await page.waitForTimeout(200);
  const saved = await lcd();
  await page.getByLabel('Salvar no espaço 1').tap(); await page.waitForTimeout(400);
  await shot('3-menu');
  await page.tap('#resume'); await page.waitForTimeout(700);
  assert.notEqual(await lcd(), saved, 'o jogo não voltou a andar');
  await page.tap('#menu'); await page.waitForTimeout(200);
  await page.getByLabel('Carregar o espaço 1').tap(); await page.waitForTimeout(100);
  // sair e continuar, mesmo recarregando a página
  await page.tap('#exit'); await page.waitForSelector('#home:not([hidden])'); await page.waitForTimeout(300);
  await page.reload(); await page.waitForSelector('.cart'); await page.waitForTimeout(300);
  await page.getByText(/Continuar,/).tap(); await page.waitForTimeout(300);
  assert((await page.textContent('#msg')).includes('Continuando'));
  await page.setViewportSize({ width: 839, height: 380 }); await page.waitForTimeout(300); await shot('4-deitado');
  const over = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), l = r('#lcd'); return ['#dpad', '#ab [data-k=b]', '#ss [data-k=start]', '#menu', '#exit'].filter(s => { const q = r(s); return q.right > l.left && q.left < l.right && q.bottom > l.top && q.top < l.bottom; }); });
  assert.deepEqual(over, [], 'controles sobre a tela do jogo');
  await page.setViewportSize({ width: 412, height: 839 });
  await page.tap('#exit'); await page.waitForTimeout(400);

  if (roms) { // arquivos de fora: .gb, .gbc, .zip e um arquivo errado
    const zip = path.join(require('os').tmpdir(), `cartucho-${process.pid}.zip`);
    execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1],"w",8);z.write(sys.argv[2],"pasta/CPU_Teste (World).gb")', zip, path.join(roms, 'cpu_instrs.gb')]);
    await page.setInputFiles('#file', [path.join(roms, 'dmg-acid2.gb'), path.join(roms, 'cgb-acid2.gbc'), zip]); await page.waitForTimeout(500);
    fs.unlinkSync(zip);
    assert.equal(await page.locator('.cart').count(), 6);
    for (const n of ['dmg-acid2', 'cgb-acid2', 'CPU Teste']) { await page.getByRole('heading', { name: n }).tap(); await page.waitForTimeout(900); if (n !== 'CPU Teste') await shot('5-' + n); await page.tap('#exit'); await page.waitForTimeout(400); }
    await shot('6-estante-cheia');
    await page.setInputFiles('#file', path.join(root, 'app.js')); await page.waitForTimeout(300);
    assert((await page.textContent('#msg')).includes('não é um jogo'));
    await page.getByLabel('Apagar CPU Teste').tap(); await page.tap('#askYes'); await page.waitForTimeout(400);
    assert.equal(await page.locator('.cart').count(), 5);
  }
  // o som sai de verdade?
  const sound = await page.evaluate(() => { const o = AudioBufferSourceNode.prototype.start; window.peak = 0; window.blocks = 0; AudioBufferSourceNode.prototype.start = function (t) { blocks++; for (const v of this.buffer.getChannelData(0)) peak = Math.max(peak, Math.abs(v)); return o.call(this, t); }; });
  await page.getByText('Cobrinha', { exact: true }).tap(); await page.waitForTimeout(3000);
  console.log('som:', await page.evaluate(() => ({ peak, blocos: blocks })));
  assert(await page.evaluate(() => peak > 0.02 && blocks > 80));
  await shot('7-cobrinha');
  assert.deepEqual(errors, []);
  console.log('app ok');
  await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
