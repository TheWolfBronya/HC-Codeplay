#!/usr/bin/env node
// Deterministic Apps Script fixture runner. No live Google service is contacted.
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path'), crypto=require('node:crypto');
const src=path.resolve(__dirname,'../src');
const serviceCalls=[];
function makeContext(omit) {
  const blocked=new Proxy({}, {get:(_,key)=>{throw new Error('UNEXPECTED_EXTERNAL_SERVICE: '+String(key));}});
  const context=vm.createContext({
    Logger:{log:()=>{}}, DriveApp:blocked, Drive:blocked, UrlFetchApp:blocked,
    Utilities:{
      DigestAlgorithm:{SHA_256:'SHA_256'},
      base64Decode:s=>Array.from(Buffer.from(s,'base64')).map(n=>n>127?n-256:n),
      base64Encode:bytes=>Buffer.from(bytes.map(n=>(n+256)%256)).toString('base64'),
      newBlob:(input,mime,name)=>{
        const bytes=typeof input==='string'?Array.from(Buffer.from(input,'utf8')):Array.from(input);
        return {getBytes:()=>bytes.slice(),getContentType:()=>mime,getName:()=>name};
      },
      computeDigest:(_,bytes)=>Array.from(crypto.createHash('sha256')
        .update(Buffer.from(bytes.map(n=>(n+256)%256))).digest()).map(n=>n>127?n-256:n)
    }
  });
  for(const f of fs.readdirSync(src).filter(f=>f.endsWith('.gs')).sort()) {
    if((omit||[]).includes(f))continue;
    vm.runInContext(fs.readFileSync(path.join(src,f),'utf8'),context,{filename:f});
  }
  return context;
}
const ctx=makeContext();
vm.runInContext(`
const FIXTURES={};
const mockSS={getSheetByName:function(name){return {
  getLastRow:function(){return 1;},
  getRange:function(){return {setValues:function(rows){FIXTURES[name]=rows;}};}
};}};
seedOldCurriculum_(mockSS);seedNewCurriculum_(mockSS);seedPrerequisites_(mockSS);
function getLiveConfig_(){return Object.assign({},APP_CONFIG);}
function loadCatalogMap_(name){
 const headers=SHEET_SCHEMAS[name];
 return new Map(FIXTURES[name].map(function(row){
  const obj={};headers.forEach(function(h,i){obj[h]=row[i];});
  obj.total_units=obj.lec_units+obj.lab_units;return [obj.course_code,obj];
 }));
}
function loadPrereqRules_(){return FIXTURES.PREREQUISITES.map(function(row){
 const obj={};SHEET_SCHEMAS.PREREQUISITES.forEach(function(h,i){obj[h]=row[i];});return obj;
});}
function loadAliasMap_(){return new Map([['kursong rizal','RZL001'],['research in psychology','PPSY112']]);}
`,ctx);
const result=vm.runInContext('runAllTests()',ctx);
if(result.passed!==66||result.total!==66)throw new Error(JSON.stringify(result));
const checks=[];
function check(name,fn){fn();checks.push({name,status:'PASS'});}
check('Template configure and print succeed with all Drive/network methods blocked',()=>{
  ctx.mockProps={CURRICULUM_OLD_PDF_ID:'stale-old',CURRICULUM_NEW_PDF_ID:'stale-new',
    TEMPLATE_KLD_LOGO_ID:'stale-logo',TEMPLATE_BP_LOGO_ID:'stale-logo',
    CURRICULUM_TEMPLATE_BINDING_V2:'malformed stale JSON',MASTER_SHEET_ID:'retain-master',
    OCR_PROVIDER:'retain-ocr',OAUTH_CLIENT_ID:'retain-oauth'};
  ctx.PropertiesService={getScriptProperties:()=>{
    serviceCalls.push('PropertiesService');
    return {deleteProperty:key=>{delete ctx.mockProps[key];}};
  }};
  vm.runInContext(`function assertAuthorizedRequest_(roles,token){
    if(roles.length!==1||roles[0]!==APP_CONFIG.ROLES.SYS_ADMIN)throw new Error('ADMIN_ROLE_CONTRACT');
    return {email:'fixture@kld.edu.ph',role:APP_CONFIG.ROLES.SYS_ADMIN};
  }`,ctx);
  const r=vm.runInContext('configureCurriculumTemplates()',ctx);
  if(r.status!=='TEMPLATES_EMBEDDED'||serviceCalls.length)throw new Error('Legacy Properties were consulted');
  vm.runInContext(`
    const mockStudent={curriculum_version:APP_CONFIG.CURRICULUM_IDS.NEW,student_id:'T',surname:'TEST'};
    const prospectus=buildProspectusTemplate_(mockStudent,[],loadCatalogMap_(APP_CONFIG.TABS.CURRICULUM_NEW));
    const html=renderCurriculumTemplate_(prospectus,getCurriculumTemplateBranding_());
    if(html.indexOf('data:image/jpeg;base64,')===-1||html.indexOf('SUMMARY')===-1)throw new Error('PRINT_MODEL');
  `,ctx);
});
check('Optional cleanup removes exactly the five legacy keys and retains operational settings',()=>{
  vm.runInContext('removeLegacyCurriculumTemplateProperties()',ctx);
  const keys=Object.keys(ctx.mockProps).sort().join(',');
  if(keys!=='MASTER_SHEET_ID,OAUTH_CLIENT_ID,OCR_PROVIDER')throw new Error(keys);
});
for(const file of ['14_CurriculumPdf_Old.gs','15_CurriculumPdf_New.gs','16_CurriculumLogoAssets.gs']){
  check('Missing '+file+' fails before bootstrap external writes',()=>{
    const cold=makeContext([file]);
    let message='';try{vm.runInContext('initializeSystem()',cold);}catch(e){message=e.message;}
    if(!message.startsWith('CURRICULUM_ASSET_MISSING:'))throw new Error(message||'No failure');
  });
}
check('Missing asset-store module produces a clear bootstrap error',()=>{
  const cold=makeContext(['17_CurriculumAssetStore.gs']);
  let message='';try{vm.runInContext('initializeSystem()',cold);}catch(e){message=e.message;}
  if(!message.startsWith('PROJECT_MODULE_MISSING:'))throw new Error(message||'No failure');
});
check('HTML client script and manifest parse',()=>{
  const html=fs.readFileSync(path.join(src,'Index.html'),'utf8');
  for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
  JSON.parse(fs.readFileSync(path.join(src,'appsscript.json'),'utf8'));
});
check('Curriculum loaders contain no Drive, URL-fetch or property reads',()=>{
  const store=fs.readFileSync(path.join(src,'17_CurriculumAssetStore.gs'),'utf8');
  const beforeCleanup=store.slice(0,store.indexOf('function removeLegacyCurriculumTemplateProperties()'));
  const templates=fs.readFileSync(path.join(src,'13_ProspectusTemplates.gs'),'utf8');
  const executable=(beforeCleanup+templates).replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
  if(/\b(?:DriveApp|Drive|UrlFetchApp|PropertiesService)\s*\./.test(executable))throw new Error('External loader remains');
});
const output={fixtureSuite:result,integrationChecks:checks,liveServicesUsed:false};
fs.writeFileSync(path.resolve(__dirname,'../test-results.json'),JSON.stringify(output,null,2));
process.stdout.write(JSON.stringify({fixtures:result.passed+'/'+result.total,integrationChecks:checks.length,liveServicesUsed:false})+'\n');
