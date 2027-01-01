(async()=>{
  const {ai}=plugin,v=ai.app.vault,host=add(document.body,'div','zxob'),ok=(x,m)=>{if(!x)throw Error(m)};
  const cfg={...ai.config,accessMode:'custom',enabled:true,allowVault:false,allowBusiness:false,allowWrites:false,autoFolder:false,exclude:['私人'],provider:'custom',baseUrl:'https://offline.invalid/v1',model:'fixture'};
  const tree=new Map();let calls=0,reviews=0,history;
  const make=async path=>{if(tree.has(path))throw Error('duplicate');const folder={path,children:[]};tree.set(path,folder);return folder};
  v.getAbstractFileByPath=v.getAbstractFileByPathInsensitive=p=>tree.get(p);v.createFolder=make;
  ai.prepare=async(t,c)=>{calls++;history=c.history;throw Error('ordinary')};ai.provider.keyState=async()=> 'session';
  await ai.configure(cfg);const chat=ai.attach(host),send=async text=>{chat.input.value=text;await chat.send();return chat.messages.at(-1)?.content||''};
  const command='帮我在知识库根目录创建一个叫「AI学习」的文件夹。';
  try{
    ok((await send(command)).includes('尚未授权')&&!tree.size,'missing permission');
    const box=zAIOpenSettings(ai),el=box.querySelector('[name="autoFolder"]');ok(!el.disabled&&!el.checked,'independent');el.click();await [...box.querySelectorAll('button')].find(b=>b.textContent==='保存设置').onclick();
    ok(ai.config.autoFolder&&!ai.config.allowVault&&!ai.config.allowBusiness,'save');
    ai.review=async()=>{reviews++;return false};
    ok((await send(command)).includes('已新建')&&tree.has('AI学习')&&!reviews,'single '+chat.log.textContent);
    ok((await send(command)).includes('已存在'),'dup');await chat.send(true);
    await send('在「AI学习」文件夹下新建资料文件夹');ok(tree.has('AI学习/资料'),'parent');
    await send('在不存在下创建一个叫「示例」的文件夹');ok(tree.size===2,'missing parent');
    for(const text of ['新建文件夹：.obsidian/秘密','新建文件夹：私人/记录','创建文件夹：../记录','新建文件夹：/系统','创建文件夹：草稿.md','创建文件夹的方法','新建文件夹A和B','新建文件夹：a//b','创建一个空文件夹','创建文件夹需要哪些权限','新建文件夹：密码'])await send(text);
    ok(tree.size===2&&!reviews&&!calls,'validation');
    const multi='新建文件夹：阅读/书摘/今年';await send(multi);ok(reviews===1&&tree.size===2,'cancel');
    ai.review=async()=>true;await send(multi);ok(tree.size===5&&tree.has('阅读/书摘/今年'),'nested');
    await send('普通对话');ok(calls===1&&!history.length,'isolation');
    await ai.configure({...cfg,allowVault:true,allowWrites:true});ai.review=async()=>false;await send('新建文件夹：需确认');ok(tree.size===5,'writes only');
    ai.review=async()=>{await ai.configure(cfg);return true};await send('新建文件夹：授权撤销');ok(tree.size===5,'revoked');
    return {root:true,parent:true,nested:true,privacy:true,safety:true,consent:true,revoke:true};
  }finally{ai.detach(chat);host.remove()}
})()
