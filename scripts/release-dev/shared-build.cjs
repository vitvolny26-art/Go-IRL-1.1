"use strict";
const {readFile,writeFile}=require("node:fs/promises");
const {join}=require("node:path");
async function stampSharedBuild(root,releaseId,sha){
 if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(releaseId)||!/^[a-f0-9]{40}$/.test(sha))throw Error("Invalid release identity");
 const htmlPath=join(root,"index.html");
 const html=await readFile(htmlPath,"utf8");
 if(!html.includes("</head>")||html.includes('name="go-irl-release-id"'))throw Error("Unexpected HTML");
 await writeFile(htmlPath,html.replace("</head>",'<meta name="go-irl-release-id" content="'+releaseId+'"><meta name="go-irl-git-sha" content="'+sha+'"></head>'));
 const source=await readFile(join(__dirname,"service-worker.dev.js"),"utf8");
 await writeFile(join(root,"service-worker.js"),source.replace("__RELEASE_ID__",releaseId));
}
module.exports={stampSharedBuild};
