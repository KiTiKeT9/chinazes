// All voices are local. The anime presets reuse the installed Russian
// speakers, with individual vocal tract colour and delivery.
const presets = {
  baya: {name:'Бая'},
  kseniya: {name:'Ксения'},
  xenia: {name:'Ксюша'},
  mio: {name:'Мио', base:'kseniya', description:'Мягкая и мечтательная', pitch:6, tempo:-3, colour:1.052, pause:25},
  aki: {name:'Аки', base:'baya', description:'Звонкая и энергичная', pitch:11, tempo:5, colour:1.085, pause:-35},
  yuna: {name:'Юна', base:'xenia', description:'Спокойная и уверенная', pitch:8, tempo:0, colour:1.055, pause:10},
};
const speakers = Object.entries(presets).map(([id,p])=>({
  id, name:p.name, anime:!!p.base, description:p.description,
}));
const moods = {
  conversational: {pitch:0, tempo:1, pause:275},
  curious: {pitch:4, tempo:-3, pause:355},
  joyful: {pitch:7, tempo:6, pause:215},
  gentle: {pitch:2, tempo:-5, pause:315},
  calm: {pitch:-4, tempo:-7, pause:385},
  surprised: {pitch:9, tempo:2, pause:340},
};
const matchWord = words => new RegExp('(?<![а-яё-])('+words+')(?![а-яё-])','iu');
const empathy = matchWord('прости|сожалею|жаль|грустно|тяжело|обидно|больно|не получилось|не вышло|не переживай|ошибка|страшно|плохо|увы|не могу|не удалось');
const surprise = matchWord('ого|вау|ух ты|вот это да|неужели|серьёзно|ничего себе|вот это поворот');
const warmth = matchWord('спасибо|я рядом|обнимаю|спокойной ночи|сладких снов|береги себя|рада тебя видеть|доброе утро');
const joy = matchWord('ура|супер|поздравляю|получилось|отлично|здорово|классно|привет|замечательно|победа|справились');
const emphasis = matchWord('ура|отлично|классно|здорово|справились|получилось|победа|поздравляю|неужели|серьёзно|правда|спасибо|рядом|важно|главное|именно|особенно|вместе');

function emotionOf(text) {
  if (empathy.test(text)) return 'calm';
  if (surprise.test(text)) return 'surprised';
  if (text.endsWith('?')) return 'curious';
  if (warmth.test(text)) return 'gentle';
  if (joy.test(text)||text.endsWith('!')) return 'joyful';
  return 'conversational';
}
const limit=(value,min,max)=>Math.min(max,Math.max(min,value));

function voicePlan(id,text,speed,options) {
  if (typeof id!=='string'||!Object.hasOwn(presets,id)) return null;
  const p=presets[id];
  const requested=options?.mood;
  const mood=typeof requested==='string' && (requested==='neutral'||Object.hasOwn(moods,requested))?requested:'auto';
  const strength=mood==='neutral'?0:limit(Number.isFinite(options?.strength)?options.strength:65,0,100)/100;
  const tempo=[0.88,1,1.14].includes(speed)?speed:1;
  const source=text.replace(/\*/g,'');
  const parts=strength?source.split(/(?<=[.!?])\s+/u):[source];
  const phrases=parts.map((line,i)=>{
    const feeling=mood==='neutral'?'conversational':mood==='auto'?emotionOf(line):mood;
    const shape=moods[feeling];
    const question=line.endsWith('?');
    const excited=line.endsWith('!');
    // Give a question room, and let short replies land. Keep variation
    // deterministic so the preview and the reply have the same character.
    const rise=question?2:excited?1:i===parts.length-1?-1:0;
    const pacing=line.length>75?2:line.length<14?-2:0;
    const pitch=Math.round((p.pitch||0)+strength*(shape.pitch+rise));
    const rate=Math.round(tempo*(100+(p.tempo||0)+strength*(shape.tempo+pacing)));
    const pause=i===parts.length-1||!strength?0:Math.round(
      (285+strength*(shape.pause-285)+(p.pause||0))/tempo);
    // In v5_6_ru a focus marker in a multi-sentence request overrides
    // SSML pitch for the entire utterance. Keep native focus for single lines.
    const canFocus=parts.length===1 && strength>=0.35 && feeling!=='calm' && line.length>9;
    const focus=canFocus ? (line.match(emphasis)?.[0]??null) : null;
    return {text:line,pitch,rate,pause,focus};
  });
  return {id:p.base||id, text:source, speed:tempo, colour:p.colour||1, intensity:strength>=0.8?3:strength>=0.5?2:1, phrases};
}
module.exports={speakers,voicePlan,emotionOf};
