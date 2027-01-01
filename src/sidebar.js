const Z_SIDE='zhixing-sidebar';
class ZEntries{
  constructor(owner){
    this.owner=owner;this.app=owner.app;this.ws=this.app.workspace;this.views=new Set();
    this.key=Z_SIDE+':entries-v1';this.ribbonEnabled=false;this.sidebarEnabled=true;
    try{
      const saved=this.app.loadLocalStorage(this.key);
      if(typeof saved?.sidebar==='boolean'){this.sidebarEnabled=saved.sidebar;this.ribbonEnabled=saved.ribbon===true}
    }catch{this.ribbonEnabled=true}
  }
  persist(){this.app.saveLocalStorage(this.key,{ribbon:this.ribbonEnabled,sidebar:this.sidebarEnabled})}
  syncRibbon(){if(this.ribbon)this.ribbon.classList.toggle('zh-ribbon-off',!this.ribbonEnabled)}
  settings(){return {ribbon:this.ribbonEnabled,sidebar:this.sidebarEnabled}}
  async ready(reveal=false){
    if(this.closed||!this.sidebarEnabled)return;
    const restored=this.ws.getLeavesOfType(Z_SIDE).length>0;
    if(restored&&!reveal)return;
    if((!restored&&!this.ws.getLeftLeaf)||!await this.open(reveal))this.ribbon?.classList.remove('zh-ribbon-off');
  }
  async open(reveal){
    if(this.closed)return;
    if(this.pending){const leaf=await this.pending;if(leaf&&reveal&&!this.closed)await this.ws.revealLeaf(leaf);return leaf}
    this.pending=this.activate(reveal);
    try{return await this.pending}finally{this.pending=null}
  }
  async activate(reveal){
    try{
      let leaf=this.ws.getLeavesOfType(Z_SIDE)[0];
      if(!leaf){
        leaf=this.ws.getLeftLeaf(false);
        if(!leaf)throw Error('没有可用侧栏');
        await leaf.setViewState({type:Z_SIDE,active:reveal});
      }
      if(reveal&&!this.closed)await this.ws.revealLeaf(leaf);
      return leaf;
    }catch{if(!this.closed)new Notice('未能打开侧栏工作台，可在命令面板使用「打开工作台」。')}
  }
  async apply(next,previous){
    if(next.sidebar!==previous.sidebar){
      if(next.sidebar){if(!await this.open(true))throw Error('请检查左侧栏是否可用')}
      else{if(this.pending)await this.pending;for(const leaf of this.ws.getLeavesOfType(Z_SIDE))leaf.detach()}
    }
    this.sidebarEnabled=next.sidebar;this.ribbonEnabled=next.ribbon;this.syncRibbon();this.persist();
  }
  refresh(){for(const view of this.views)view.applyTheme()}
  stop(){this.closed=true;this.views.clear()}
}
// Preserve the existing sidebar leaf ID so saved Obsidian layouts reopen in place.
class ZSidebar extends Workbench{
  getViewType(){return Z_SIDE}
  getDisplayText(){return '知行工作台 · 侧栏'}
  async onOpen(){
    const previous=this.owner.currentWorkbench;
    await super.onOpen();
    this.owner.entries.views.add(this);
    if(previous?.root&&this.app.workspace.activeLeaf!==this.leaf&&this.owner.currentWorkbench===this)this.owner.currentWorkbench=previous;
  }
  async onClose(){this.owner.entries.views.delete(this);await super.onClose()}
}
function zWorkbenchLeaves(owner){
  const ws=owner.app.workspace;
  return [...new Set([...ws.getLeavesOfType(TYPE),...ws.getLeavesOfType(Z_SIDE)])];
}
