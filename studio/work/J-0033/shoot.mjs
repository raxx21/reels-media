import puppeteer from 'puppeteer-core';
const exe='/root/.cache/hyperframes/chrome/chrome-headless-shell/linux-158.0.8127.107/chrome-headless-shell-linux64/chrome-headless-shell';
const only=process.argv[2]?process.argv[2].split(',').map(Number):null;
const b=await puppeteer.launch({executablePath:exe,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
const pg=await b.newPage();await pg.setViewport({width:1080,height:1920});
pg.on('console',m=>console.log('PAGE',m.text()));pg.on('pageerror',e=>console.log('ERR',e.message));
await pg.goto('http://127.0.0.1:8765/index.html');await pg.waitForFunction('window.ready===true',{timeout:120000});
const n=await pg.evaluate('window.N');
for(let i=0;i<n;i++){if(only&&!only.includes(i+1))continue;const t=Date.now();await pg.evaluate(i=>window.shot(i),i);await pg.screenshot({path:`sb/f${String(i+1).padStart(2,'0')}.png`});console.log('shot',i+1,Date.now()-t,'ms')}
await b.close();
