// Standalone startup test with in-memory workspace and settings only.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(`${__dirname}/../src/${name}.js`,'utf8');
const main=source('main');
const code=source('sidebar')+'\n'+main.slice(main.indexOf('module.exports=class Zhixing'));
const noop=()=>{};
class Stub{mount(){} start(){}}
async function start({mobile=false,stored,sidebar,restored=false}={}){
  const events=[],commands={},side='zhixing-sidebar';
  const leaf=where=>({where,async setViewState({type,active}){events.push([where,type,active])}});
  const note=Object.freeze({view:{getViewType:()=> 'markdown'}});
  const ws={activeLeaf:note,on:noop,onLayoutReady:fn=>fn(),getLeavesOfType:type=>type===side&&restored?[leaf('existing')]:[],
    getLeftLeaf:()=>leaf('side'),getLeaf:mode=>leaf(mode),revealLeaf:l=>events.push(l.where)};
  const context={module:{},Platform:{isMobile:mobile},Plugin:class{},Workbench:Stub,TYPE:'center',Preferences:Stub,
    ZPlan:Stub,ZLedgerStore:Stub,ZRecordStore:Stub,ZAssistant:Stub,zHealthArm:noop,zHealthStartAuto:noop,
    zLayout:()=>({hidden:[]}),zEventCategoryId:noop,zTemplateKinds:{},zThemes:{},zMobileEntry:noop,
    zBoardIcon:'',zBoardPath:'',zBuddyIcon:'',zBuddyPath:'',addIcon:noop,Notice:class{constructor(msg){events.push(msg)}}};
  vm.runInNewContext(code,context);
  const plugin=new context.module.exports();
  Object.assign(plugin,{app:{workspace:ws,loadLocalStorage:key=>key.endsWith(':entries-v1')?{sidebar}:null},
    loadData:async()=>stored,register:noop,registerView:noop,addRibbonIcon:noop,addSettingTab:noop,
    addCommand:({id,callback})=>{commands[id]=callback}});
  await plugin.onload();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ws.activeLeaf,note);
  return {events,commands};
}
(async()=>{
  const background=['side','zhixing-sidebar',false],center=['tab','center',true];
  assert.deepEqual((await start()).events,[['side','zhixing-sidebar',true],'side']);
  assert.deepEqual((await start({stored:{startup:false},restored:true})).events,['existing']);
  assert.deepEqual((await start({stored:{startup:true}})).events,[background,center,'tab']);
  assert.deepEqual((await start({mobile:true})).events,[background]);
  assert.deepEqual((await start({mobile:true,restored:true})).events,[]);
  assert.deepEqual((await start({mobile:true,stored:{startup:true}})).events,[background,center,'tab']);
  const {events,commands}=await start({sidebar:false});
  assert.deepEqual(events,[]);
  await commands.open();await commands['open-sidebar']();
  assert.deepEqual(events,[center,'tab',['side','zhixing-sidebar',true],'side']);
  console.log('startup37 OK');
})().catch(error=>{console.error(error);process.exitCode=1});
