const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("../build/panel-tools/node_modules/esbuild");
const result=esbuild.buildSync({entryPoints:[path.join(__dirname,"panel.js")],bundle:true,
  nodePaths:[path.resolve(__dirname,"../validation/node_modules")],minify:true,write:false,target:"es2020"});
const leaflet=path.resolve(__dirname,"../build/panel-tools/node_modules/leaflet");
const css=fs.readFileSync(path.join(leaflet,"dist/leaflet.css"),"utf8").replace(/url\(images[^)]+\)/g,"none");
const license=fs.readFileSync(path.join(leaflet,"LICENSE"),"utf8");
const html=fs.readFileSync(path.join(__dirname,"panel.template.html"),"utf8");
const page=html.replace("/*MAPCSS*/",()=>css+"\n/*"+license+"*/").replace("/*BUNDLE*/",()=>result.outputFiles[0].text);
for (const name of ["index.html","Denuncias.html"]) {
  fs.writeFileSync(path.join(__dirname,name),page);
}
