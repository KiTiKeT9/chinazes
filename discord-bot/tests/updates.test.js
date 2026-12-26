import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ChannelType, MessageFlags, PermissionFlagsBits as Perm } from 'discord.js';
import { Updates, updateCommand, registrationForUpdates } from '../src/updates.js';
import { loadReleases, announcement } from '../src/releases.js';

function release(n) {
  return {time:1000*n, id:n, version:'2.0.'+n, tag:'v2.0.'+n, body:'## Изменения\n- Новая версия',
    url:'https://github.com/KiTiKeT9/chinazes/releases/tag/v2.0.'+n};
}

async function setup(t) {
  const dir=await mkdtemp(join(tmpdir(),'chez-updates-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'settings.json');
  const servers=new Map();
  const client={guilds:{cache:servers}};
  const sent=[];
  const releases=[release(5),release(6)];
  const load=async()=>releases;
  const make=()=>new Updates(client,{file,load});
  const app=make();
  function server(id) {
    const channels=new Map();
    const guild={id,channels:{fetch:async id=>channels.get(id)},members:{me:{}}};
    servers.set(id,guild);
    const channel={id:id+'1',guildId:id,type:ChannelType.GuildText,
      permissionsFor:()=>({has:p=>p!==Perm.AttachFiles}),
      send:async data=>{sent.push({channel:channel.id,...data});return {id:String(sent.length)};}};
    channels.set(channel.id,channel);
    const call=async(action,latest=null,target=channel,admin=true)=>{
      let result;
      await app.command({guild,channel,inCachedGuild:()=>true,member:{},memberPermissions:{has:p=>p===Perm.ManageGuild&&admin},
        options:{getSubcommand:()=>action,getChannel:()=>target?.partial?null:target,get:()=>target,getBoolean:()=>latest},
        reply:data=>{result=data;},editReply:data=>{result=data;},
        deferReply:data=>assert.equal(data.flags,MessageFlags.Ephemeral)});
      return result;
    };
    return {guild,channel,call};
  }
  return {server,app,make,sent,releases,file};
}

test('server commands use only the guild installation and preserve manager privileges',()=>{
  const cmd=registrationForUpdates(false);
  assert.deepEqual(cmd.integrationTypes,[0]);
  assert.deepEqual(cmd.contexts,[0]);
  assert.equal(cmd.defaultMemberPermissions,null);
  assert.equal(cmd.options[0].options[0].required,false);
  assert.equal('integrationTypes' in registrationForUpdates(true),false);
  assert.equal('contexts' in registrationForUpdates(true),false);
});

test('set defaults to the current channel only when no explicit option was supplied',async t=>{
  const {server,sent}=await setup(t);
  const a=server('1');
  await a.call('set',true,null,false);
  await a.call('set',true,{id:'99',partial:true});
  await a.call('set',true,{id:'42',guildId:'1'});
  assert.equal(sent.length,0);
  await a.call('set',true,null,true);
  assert.equal(sent.length,1);
  assert.equal(sent[0].channel,a.channel.id);
  await a.call('set',true,{id:a.channel.id},true);
  assert.equal(sent.length,1);
});

test('explicit mention works only for the actual bot and an authorized server member',async t=>{
  const {app,sent,server}=await setup(t);
  app.client.user={id:'888'};
  const {channel,guild}=server('1');
  const replies=[];
  const message={guild,channel,content:'<@888> обновления включить',author:{bot:false},
    member:{permissions:{has:p=>p===Perm.ManageGuild}},reply:r=>replies.push(r)};
  for (const content of ['chez tyan updates set','<@777> обновления включить','<@888> updates set <#999>',
    'текст <@888> updates set','<@888> обновления','<@888> updates set?']) {
    assert.equal(await app.mention({...message,content}),false);
  }
  assert.equal(await app.mention({...message,webhookId:'123'}),false);
  assert.equal(await app.mention({...message,author:{bot:true}}),false);
  assert.equal(await app.mention({...message,member:{permissions:{has:()=>false}}}),true);
  assert.equal(replies.length,1);
  assert.match(replies[0].content,/Управлять сервером/);
  assert.equal(sent.length,0);
  assert.equal(await app.mention(message),true);
  assert.equal(sent.length,1);
  assert.equal(sent[0].channel,channel.id);
  assert.equal(replies.length,1);
  await app.mention({...message,content:'<@!888> Updates set'});
  assert.equal(sent.length,1);
  assert.match(replies.at(-1).content,/уже опубликован/);
});

test('mentions cannot change a different guild or use a blocked channel',async t=>{
  const {app,sent,server}=await setup(t);
  app.client.user={id:'888'};
  const {channel,guild}=server('1');
  const message={guild,channel,content:'<@888> updates set',author:{bot:false},
    member:{permissions:{has:()=>true}},reply:()=>{}};
  app.guildId='2';
  assert.equal(await app.mention(message),false);
  app.guildId='1';
  channel.permissionsFor=()=>({has:permissions=>!Array.isArray(permissions)||!permissions.includes(Perm.UseApplicationCommands)});
  await app.mention(message);
  assert.equal(sent.length,0);
});

test('GitHub feed ignores drafts, previews and non-version tags, orders by publication',async()=>{
  const rows=[6,4,1,5,2].map(id=>({id,published_at:new Date(1000*id).toISOString(),
    tag_name:id===4?'test':'v2.0.'+id,prerelease:id===1,draft:id===2,
    assets:[{state:'uploaded',name:'Chinazes-Setup-2.0.6.exe',size:45}]}));
  const items=await loadReleases(null,async (url,opts)=>{
    assert.ok(url.startsWith('https://api.github.com/repos/KiTiKeT9/chinazes/releases?'));
    assert.equal(opts.headers.Authorization,undefined);
    return Response.json(rows);
  });
  assert.deepEqual(items.map(i=>i.id),[5,6]);
  assert.equal(items[0].setup,null);
  assert.equal(items[1].setup,'https://github.com/KiTiKeT9/chinazes/releases/download/v2.0.6/Chinazes-Setup-2.0.6.exe');
  assert.equal(announcement(items[1]).components[0].toJSON().components.length,2);
  await assert.rejects(loadReleases(null,async()=>new Response(null,{status:403})));
});

test('preview is private and only a server manager may enable a channel',async t=>{
  const {app,sent,server}=await setup(t);
  const a=server('1'), b=server('2');
  assert.equal(updateCommand.defaultMemberPermissions,null);
  for(const action of ['preview','status','off']) {
    const result=await a.call(action,null,a.channel,false);
    assert.equal(result.flags,MessageFlags.Ephemeral);
    assert.match(result.content,/Управлять сервером/);
  }
  assert.equal((await a.call('set',true,a.channel,false)).flags,MessageFlags.Ephemeral);
  assert.match((await a.call('set',true,b.channel)).content,/этом сервере/);
  assert.equal((await a.call('preview')).embeds[0].title,'Chinazes 2.0.6');
  a.channel.permissionsFor=()=>({has:()=>false});
  assert.match((await a.call('set')).content,/права/);
  await app.poll();
  assert.equal(sent.length,0);
});

test('single immediate post, no duplicate on restart, missed releases in order, off is per server',async t=>{
  const {app,sent,server,releases,make}=await setup(t);
  const a=server('1'),b=server('2');
  await a.call('set');
  await a.call('set');
  await b.call('set',false);
  assert.equal(sent.length,1);
  assert.equal(sent[0].channel,a.channel.id);
  assert.deepEqual(sent[0].allowedMentions.parse,[]);
  assert.equal(sent[0].enforceNonce,true);
  assert.match((await a.call('status')).content,/v2\.0\.6/);
  await b.call('off');
  releases.push(release(7),release(8));
  const restored=make();
  await Promise.all([restored.poll(),restored.poll()]);
  assert.deepEqual(sent.map(m=>m.embeds[0].title),['Chinazes 2.0.6','Chinazes 2.0.7','Chinazes 2.0.8']);
  assert.equal(new Set(sent.map(m=>m.nonce)).size,3);
  await make().poll();
  assert.equal(sent.length,3);
});

test('failure is retried after restart without blocking other servers, no embeds fallback',async t=>{
  const {app,make,sent,server,releases,file}=await setup(t);
  const a=server('1'),b=server('2');
  const real=a.channel.send;
  a.channel.send=async()=>{throw Error('missing permissions');};
  b.channel.permissionsFor=()=>({has:p=>p!==Perm.EmbedLinks});
  await a.call('set');
  await b.call('set');
  assert.equal(sent.length,1);
  assert.match(sent[0].content,/Chinazes 2\.0\.6/);
  assert.equal(JSON.parse(await readFile(file,'utf8')).servers[0].pending,6);
  releases.push(release(7));
  await app.poll();
  assert.equal(sent.length,2);
  a.channel.send=real;
  await make().poll();
  assert.deepEqual(sent.slice(2).map(m=>m.embeds[0].title),['Chinazes 2.0.6','Chinazes 2.0.7']);
});

test('the banner and links survive Discord serialization, with dynamic notes for later versions',async()=>{
  const {Client,MessagePayload}=await import('discord.js');
  const client=new Client({intents:[]});
  const last={...release(6),setup:'https://github.com/KiTiKeT9/chinazes/releases/download/v2.0.6/Chinazes-Setup-2.0.6.exe'};
  const message=announcement(last,true,true);
  const payload=MessagePayload.create({client},message).resolveBody();
  await payload.resolveFiles();
  if(message.files){
    assert.equal(payload.body.flags,MessageFlags.IsComponentsV2);
    assert.equal(payload.body.content,undefined);
    assert.equal(payload.files[0].name,'chez-banner.png');
    assert.ok(payload.files[0].data.length>0);
    const blocks=payload.body.components[0].components;
    assert.equal(blocks[0].items[0].media.url,'attachment://chez-banner.png');
    assert.match(blocks[1].content,/2\.0\.6/);
    assert.match(blocks[3].content,/Мио/);
    assert.equal(blocks.at(-1).components[1].url,last.setup);
    const next=announcement(release(7),true,true).components[0].toJSON().components;
    assert.match(next[3].content,/Новая версия/);
    assert.doesNotMatch(next[3].content,/Мио/);
  } else {
    assert.match(payload.body.embeds[0].title,/2\.0\.6/);
  }
  await client.destroy();
});

test('long changelogs fit Discord limits and cannot ping members',()=>{
  const releaseData={...release(6),body:'@everyone <@123456> '+('Очень длинное описание. '.repeat(300))};
  const embed=announcement(releaseData).embeds[0];
  assert.doesNotMatch(embed.description,/@everyone|<@123456>/);
  assert.ok(embed.description.length<=4096);
  assert.ok(announcement(releaseData,false).content.length<=2000);
});
