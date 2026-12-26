// The Russian Silero checkpoint drops digits and can reject the entire SSML
// request on non-Cyrillic letters. Expand before chunking, only for playback.
const small = 'ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать'.split(' ');
const tens = '  двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто'.split(' ');
const hundreds = ' сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот'.split(' ');
const units = [null, ['тысяча','тысячи','тысяч'], ['миллион','миллиона','миллионов'],
  ['миллиард','миллиарда','миллиардов'], ['триллион','триллиона','триллионов']];
function integer(str, feminine=false) {
  if (str.startsWith('0') || str.length>15) return [...str].map(n=>small[n]).join(' ');
  let value=Number(str);
  const words=[];
  for (let level=0; value; level++, value=Math.floor(value/1000)) {
    const group=value%1000;
    if (!group) continue;
    const last=group%100;
    const n=last<20?last:last%10;
    const female=level===1 || (level===0 && feminine);
    const one=female && n===1?'одна':female && n===2?'две':small[n];
    const scale=units[level]?.[n===1?0:n>=2&&n<=4?1:2];
    words.unshift(hundreds[Math.floor(group/100)],tens[Math.floor(last/10)],n?one:'',scale);
  }
  return words.filter(Boolean).join(' ');
}
const terms = new Map(Object.entries({
  chez:'чез', chinazes:'чиназес', qwen:'квен', chatgpt:'чат джи пи ти', ai:'эй ай', api:'эй пи ай',
  windows:'виндоус', youtube:'ютуб', discord:'дискорд', tiktok:'тик ток', github:'гитхаб', python:'пайтон',
  steam:'стим', google:'гугл', spotify:'спотифай', ollama:'оллама', studio:'студио', silero:'силеро',
  strata:'страта', apex:'апекс', nano:'нано', ok:'окей', hello:'хеллоу', world:'ворлд', openai:'оупен эй ай',
}));
const letterNames='эй би си ди и эф джи эйч ай джей кей эл эм эн оу пи кью ар эс ти ю ви даблъю икс уай зед'.split(' ');
const sounds='абкдефгхийклмнопкрстуввхиз';
function pronounce(word) {
  const lower=word.toLowerCase();
  if (terms.has(lower)) return terms.get(lower);
  if (word.length<=5 && (word===word.toUpperCase() || !/[aeiouy]/.test(lower))) {
    return [...lower].map(c=>letterNames[c.charCodeAt(0)-97]).join(' ');
  }
  return lower.replace(/sh/g,'ш').replace(/ch/g,'ч').replace(/ph/g,'ф').replace(/th/g,'т')
    .replace(/ee/g,'и').replace(/oo/g,'у').replace(/x/g,'кс').replace(/[a-z]/g,c=>sounds[c.charCodeAt(0)-97]);
}
function decimal(match,whole,part) {
  const singular=n=>n.endsWith('1')&&!n.endsWith('11');
  const stem=['','десят','сот','тысяч'][part.length];
  if (!stem) return integer(whole)+' точка '+integer(part);
  const fraction=String(Number(part));
  return ' '+integer(whole,true)+(singular(whole)?' целая ':' целых ')+
    integer(fraction,true)+' '+stem+(singular(fraction)?'ая ':'ых ');
}
export function sileroText(text) {
  return text.replace(/\b\d+(?:\.\d+){2,}\b/g,v=>v.split('.').join(' точка '))
    .replace(/(\d+)\.(\d+)/g,decimal)
    .replace(/\d+/g,n=>' '+integer(n)+' ')
    .replace(/[a-z]+/gi,word=>' '+pronounce(word)+' ')
    .replace(/[^а-яёА-ЯЁ ,.!?\n-]/g,' ')
    .replace(/ +([,.!?])/g,'$1').replace(/ +/g,' ').trim();
}
