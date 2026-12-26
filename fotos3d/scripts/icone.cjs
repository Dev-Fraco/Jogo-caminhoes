// Desenha o ícone e a tela de abertura em todos os tamanhos do Android. Uso: node scripts/icone.cjs
const { chromium } = require('playwright'), { readdirSync, existsSync } = require('fs'), res = `${__dirname}/../android/app/src/main/res/`;
const cube = `<g transform="translate(50 52)"><path d="M0-30 27-15V15L0 30-27 15V-15z" fill="#1c3fd6"/><path d="M0-30 27-15 0 0-27-15z" fill="#8fa5ff"/><path d="M0 0v30L-27 15V-15z" fill="#1c3fd6"/><path d="M0 0v30L27 15V-15z" fill="#102a9c"/></g>`;
const art = (bg, k, shape = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" style="position:absolute;inset:0;width:100%;height:100%">${bg ? `<rect width="100" height="100" fill="#f7b3bc" rx="${shape}"/>` : ''}<g transform="translate(50 50) scale(${k}) translate(-50 -52)">${cube}</g></svg>`;
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const shot = async (file, w, h, html) => { await p.setViewportSize({ width: w, height: h }); await p.setContent(`<body style="margin:0">${html}`); await p.screenshot({ path: file, omitBackground: true }); };
  for (const [d, s] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
    await shot(`${res}mipmap-${d}/ic_launcher.png`, s, s, art(1, 1.15, 20)); await shot(`${res}mipmap-${d}/ic_launcher_round.png`, s, s, art(1, 1.1, 50));
    await shot(`${res}mipmap-${d}/ic_launcher_foreground.png`, s * 2.25, s * 2.25, art(0, 0.8));
  }
  for (const d of readdirSync(res)) if (existsSync(`${res}${d}/splash.png`)) await shot(`${res}${d}/splash.png`, d.includes('land') ? 800 : 480, d.includes('land') ? 480 : 800, `<div style="position:absolute;inset:0;background:#f7b3bc"></div><div style="position:absolute;left:50%;top:50%;width:200px;height:200px;margin:-100px">${art(0, 1)}</div>`);
  await b.close();
})();
