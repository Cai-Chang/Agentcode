const fs = require('node:fs')
const { Resvg } = require('./tools/node_modules/@resvg/resvg-js')
const sharp = require('../apps/web/node_modules/sharp')
const read = p => fs.readFileSync(p, 'utf8')
const save = (p,b) => fs.writeFileSync(p,b)
const svg = read('branding/beiliande.svg')
const ink = svg.slice(svg.indexOf('<path'), svg.indexOf('</svg>'))
const render = (src,width) => new Resvg(src,{fitTo:{mode:'width', value:width}}).render().asPng()
const square = (n,pad) => render(`<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="white" rx="14"/><g transform="translate(6 6)">${ink}</g></svg>`,n)
for(const name of ['icon','icon-windows','icon-macos']) save('apps/desktop/resources/'+name+'.png',square(1024))
for(const theme of ['','-dark']) for(const scale of [1,2]) {
 const src=`<svg width="600" height="196" xmlns="http://www.w3.org/2000/svg"><circle cx="300" cy="76" r="60" fill="white"/><g transform="translate(248 24) scale(2)">${ink}</g><text x="300" y="182" font-family="Segoe UI" font-weight="700" font-size="31" text-anchor="middle" fill="${theme?'white':'#183170'}">Beiliande</text></svg>`
 save('apps/desktop/installer/assets/brand'+theme+(scale===2?'-2x':'')+'.png',render(src,600*scale))
}
save('apps/desktop/installer/assets/uninstaller-sidebar.png',render(`<svg width="164" height="314" xmlns="http://www.w3.org/2000/svg"><rect width="164" height="314" fill="#eef2fa"/><g transform="translate(30 92) scale(2)">${ink}</g></svg>`,164))
const sizes=[16,20,24,32,40,48,64,128,256]
const head=Buffer.alloc(6+16*sizes.length)
head[2]=1
head[4]=sizes.length
let offset=head.length
const bitmaps=sizes.map((s,i)=>{
 const png=square(s), pos=6+16*i
 head[pos]=head[pos+1]=s%256
 head[pos+4]=1
 head[pos+6]=32
 head.writeUInt32LE(png.length,pos+8)
 head.writeUInt32LE(offset,pos+12)
 offset+=png.length
 return png
})
save('branding/Beiliande.ico',Buffer.concat([head,...bitmaps]))
function chunk(type,data){
 const header=Buffer.alloc(8)
 header.write(type)
 header.writeUInt32BE(data.length+8,4)
 return Buffer.concat([header,data])
}
save('packages/computer-use/cua-macos/native/DSHComputerUse.icns',chunk('icns',Buffer.concat(['icp4','icp5','icp6','ic07','ic08','ic09','ic10'].map((name,i)=>chunk(name,square(16<<i))))))
save('packages/client/ui-chat/src/client/assets/running-whale@2x.png',render(svg,28))
sharp(render(svg,108)).webp({lossless:true}).toFile('packages/client/ui-brand-official/src/client/assets/breach-atlas.webp')
