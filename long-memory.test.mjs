import test from 'node:test';
import assert from 'node:assert/strict';
import { firstProfile, saveFact, memoryCommand, systemPrompt } from './src/renderer/components/assistants.mjs';
import { matchFacts, changeFact, taskChange, documentIntent, kindOf } from './src/renderer/components/longMemory.mjs';
import { searchFolders } from './src/main/chez-documents.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('Старые записи сохраняют область видимости и ограничения локальной модели', () => {
  const profile = {...firstProfile(), facts:[
    {id:'old',text:'Люблю туман',project:'',device:true},
    {id:'other',text:'Играю в Atlas',project:'private'},
  ]};
  assert.equal(kindOf(profile.facts[0]),'preference');
  assert.equal(kindOf(profile.facts[1]),'game');
  const edited = saveFact(profile,'Люблю синтвейв','old');
  assert.equal(edited.facts[0].device,true);
  assert.throws(()=>saveFact(profile,'Исправить','other'));
  assert.throws(()=>changeFact(profile,'other',{pinned:true}));
  assert.doesNotMatch(systemPrompt(edited,'Чез','музыка'),/синтвейв|Atlas/);
  assert.match(systemPrompt({...edited,provider:'lmstudio'},'Чез','музыка'),/синтвейв/);
});

test('Команды для дел, предпочтений и документов распознаются только с начала реплики', () => {
  assert.deepEqual(memoryCommand('Запомни игру: Atlas — глава 2'),{kind:'game', text:'Atlas — глава 2'});
  assert.deepEqual(memoryCommand('Добавь дело: проверить отчёт'),{kind:'task',text:'проверить отчёт'});
  assert.deepEqual(memoryCommand('Какие у меня незавершённые дела?'),{list:true,category:'task'});
  assert.deepEqual(memoryCommand('Покажи выполненные задачи'),{list:true,category:'done'});
  assert.deepEqual(memoryCommand('Запомни предпочтение: краткость'),{kind:'preference',text:'краткость'});
  assert.deepEqual(documentIntent('Чез, найди в моих документах данные отчёта'),{query:'данные отчёта'});
  assert.equal(documentIntent('Объясни фразу «найди в файлах»'),null);
  assert.equal(memoryCommand('Как завершить задачу?'),null);
});

test('Дела закрываются только при однозначном совпадении и не попадают в подсказку модели после закрытия', () => {
  let p = saveFact(firstProfile(),'Сдать отчёт',undefined,'',{kind:'task'});
  p = saveFact(p,'Сдать проект',undefined,'',{kind:'task'});
  assert.throws(()=>taskChange(p,memoryCommand('Заверши дело сдать')),/несколько/);
  const next = taskChange(p,memoryCommand('Закрой задачу сдать отчет')).updated;
  assert.equal(matchFacts(next.facts,'done').length,1);
  assert.match(systemPrompt(next,'','Что осталось?'),/Сдать проект/);
  assert.doesNotMatch(systemPrompt(next,'','отчёт'),/отчёт/);
  assert.equal(matchFacts(taskChange(next,memoryCommand('Верни дело отчёт')).updated.facts,'task').length,2);
  assert.equal(matchFacts(p.facts,'task','отчет сдать').length,1);
});

test('Закрепление и релевантность работают в пределах лимита контекста', () => {
  let p = saveFact(firstProfile(),'Играть в шахматы', undefined,'',{kind:'game'});
  p = saveFact(p,'Я отвечаю за сервер');
  p = changeFact(p,p.facts[0].id,{pinned:true});
  for(let i=0;i<12;i++) p = saveFact(p,'Справка ' + i);
  const context = systemPrompt(p,'','Какие игры?');
  assert.match(context,/шахматы/);
  assert.match(context,/сервер/);
  assert.equal(JSON.parse(context.split('\n').at(-1)).length,8);
});

test('Локальный поиск ограничен выбранной папкой, выдаёт текст рядом с совпадением и пропускает ссылки', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'chez-docs-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dir = path.join(root,'documents');
  await fs.mkdir(path.join(dir,'project'),{recursive:true});
  await fs.writeFile(path.join(root,'external.txt'),'отчёт SECRET');
  await fs.mkdir(path.join(root,'outside'));
  await fs.writeFile(path.join(root,'outside','secret.txt'),'отчёт SECRET');
  await fs.symlink(path.join(root,'outside'),path.join(dir,'junction'),process.platform==='win32'?'junction':'dir');
  await fs.link(path.join(root,'external.txt'),path.join(dir,'linked.txt'));
  await fs.writeFile(path.join(dir,'other.bin'),'отчёт SECRET');
  await fs.writeFile(path.join(dir,'.hidden.md'),'отчёт SECRET');
  await fs.writeFile(path.join(dir,'bad.md'),Buffer.from([0xff,0x80]));
  await fs.writeFile(path.join(dir,'huge.txt'),'отчёт SECRET'+'x'.repeat(1024*1024));
  await fs.writeFile(path.join(dir,'project','tasks.md'),'начало\n'+'x'.repeat(18000)+'\nОтчёт готов');
  await fs.writeFile(path.join(dir,'отчет.csv'),'count,3');
  const roots = [{id:'x',dir:await fs.realpath(dir)}];
  const result = await searchFolders(roots,'ОТЧЕТ');
  assert.equal(result.hits.length,2);
  assert.equal(result.hits[0].name,'отчет.csv');
  assert.equal(result.hits[1].line,3);
  assert.equal(result.hits[1].fragment.length,8000);
  assert.match(result.hits[1].fragment,/Отчёт готов/);
  assert.doesNotMatch(JSON.stringify(result),/SECRET|начало/);
  assert.deepEqual(await searchFolders(roots,'отчёт',()=>true),{cancelled:true});
  assert.equal((await searchFolders(roots,'отчет отсутствует')).hits.length,0);
  assert.ok((await searchFolders(roots,' ')).error);
});
