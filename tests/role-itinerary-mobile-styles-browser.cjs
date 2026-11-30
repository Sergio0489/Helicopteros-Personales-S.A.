'use strict';
// Fictional UI only; no Firebase, accounts or operational data.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
let browser,unavailable='';
before(async()=>{
 try{browser=await chromium.launch({...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});}
 catch(error){if(process.platform==='darwin'&&/bootstrap_check_in|Permission denied \(1100\)/.test(error.message)){unavailable=error.message;return;}throw error;}
});
after(async()=>{await browser?.close();});
test('itinerary toolbar and WhatsApp button align on desktop, iPhone and iPad',async t=>{
 if(!browser){t.skip('Chromium cannot start in this macOS session; CI uses its installed Chrome.');return;}
 const ui=fs.readFileSync(path.join(root,'itinerary-ui.js'),'utf8');
 assert.match(ui,/hp-tool-buttons/,'the itinerary UI renders the toolbar grid');
 assert.match(ui,/hp-primary hp-tool-action/,'the published WhatsApp link uses the toolbar button style');
 const baseCSS=fs.readFileSync(path.join(root,'itinerary.css'),'utf8'),mobileCSS=fs.readFileSync(path.join(root,'itinerary-mobile-fixes.css'),'utf8');
 const devices=[
  {name:'desktop',width:1280,height:900,columns:3,mobile:false},
  {name:'iPhone',width:390,height:844,columns:2,mobile:true},
  {name:'iPad portrait',width:820,height:1180,columns:2,mobile:true}
 ];
 for(const device of devices){
  const context=await browser.newContext({viewport:{width:device.width,height:device.height},isMobile:device.mobile,hasTouch:device.mobile,deviceScaleFactor:device.mobile?2:1});
  const page=await context.newPage();
  const actions=[
   '<a class="hp-primary hp-tool-action" href="https://wa.me/?text=Horario%20ficticio">Compartir horario por WhatsApp</a>',
   ...['Agendar vuelo','Horario monomotores','Prioridades de asignación','Aeronaves por tipo de vuelo','Prioridad de monomotores','Revisar cierre','Publicar horario'].map(label=>'<button type="button">'+label+'</button>')
  ].join('');
  await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+baseCSS+'\n'+mobileCSS+'</style></head><body><main class="hp-itinerary"><div class="hp-tools"><div class="hp-tool-filter"><label>Categoría<select><option>Todas</option></select></label><button type="button">Actualizar</button></div><div class="hp-tool-buttons">'+actions+'</div><label class="hp-check hp-tool-night"><input type="checkbox">Habilitar horario nocturno</label></div></main></body></html>');
  const grid=page.locator('.hp-tool-buttons');
  const layout=await grid.evaluate(el=>{
   const style=getComputedStyle(el),box=el.getBoundingClientRect();
   return {columns:style.gridTemplateColumns.trim().split(/\s+/).length,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,width:box.width,items:[...el.children].map(node=>{const r=node.getBoundingClientRect();return {width:r.width,height:r.height,right:r.right,display:getComputedStyle(node).display};})};
  });
  assert.equal(layout.columns,device.columns,device.name+': columnas esperadas');
  assert.equal(layout.items.length,8,device.name+': enlace WhatsApp y siete acciones');
  assert.ok(layout.scrollWidth<=layout.clientWidth+1,device.name+': no hay desbordamiento horizontal');
  assert.ok(layout.items.every(item=>Math.abs(item.width-layout.items[0].width)<1),device.name+': ancho uniforme por celda');
  assert.ok(layout.items.every(item=>item.right<=device.width+1),device.name+': botones dentro de la pantalla');
  const share=page.getByRole('link',{name:'Compartir horario por WhatsApp'});
  assert.equal(await share.evaluate(el=>getComputedStyle(el).display),'flex',device.name+': WhatsApp con estilo de botón');
  assert.ok((await share.boundingBox()).height>=(device.width<=420?54:52),device.name+': altura táctil mínima');
  await context.close();
 }
});
