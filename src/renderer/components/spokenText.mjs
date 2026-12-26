import { sileroText } from './sileroText.mjs';

// Keep formatting in the transcript, but never pass Markdown controls, emoji,
// raw links or a punctuation-only utterance to a voice.
export function speechChunks(source, max = 210, silero = false) {
  let text = String(source ?? '').normalize('NFC')
    .replace(/(?:\x60{3}|~~~)[\s\S]*?(?:\x60{3}|~~~|$)/g, '\nКод в чате.\n')
    .replace(/!\[[^\]]*\]\([^\n]*?\)/g,' ')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:)[^)\n]*\)/gi,'$1')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ссылка в чате ')
    .replace(/^[ \t]*(?:[-+*>#•]+\s*|\d{1,3}[.)]\s+)/gm, '')
    .replace(/<[/!]?[a-z][^>\n]*>/gi,' ')
    .replace(/(?:^|\s)(?:[:;=8][-^']?[)(DPpдД]+|[)(]{2,})(?=\s|$)/gu,' ')
    .replace(/[0-9#*]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3\u{e0020}-\u{e007f}]/gu,' ')
    .replace(/[\x60*_~#|<>{}[\]()«»“”"„^\\]/g,' ')
    .replace(/:[a-z][\w+-]*:/gi,' ')
    .replace(/(\d+)\s*%/g,(_,n)=>n+' '+(/1[1-4]$/.test(n)?'процентов':/1$/.test(n)?'процент':/[234]$/.test(n)?'процента':'процентов'))
    .replace(/\b[Cc]\+\+/g,'си плюс плюс')
    .replace(/\bWar\s+Thunder\b/gi,'Вар Тандер')
    .replace(/(?:^|\s)[—–-](?=\s|$)/g,' ')
    .replace(/(\d),(?=\d)/g,'$1.')
    // Silero interprets an internal comma as a prosodic pause. Never feed it punctuation runs.
    .replace(/[,;:]+/g,silero?', ':' ')
    .replace(/ *,(?: *,)* *(?=[.!?]|\n|$)/g,'')
    .replace(/ +,/g,',')
    .replace(/(?:\.{2,}|…)/g,'.')
    .replace(/[?!]+/g,m=>m.includes('?')?'?':'!')
    .replace(/[ \t]+/g,' ').replace(/ +([.!?])/g,'$1')
    .replace(/\s*\n+\s*/g, '\n').trim();
  if (silero) text=sileroText(text);
  const chunks=[];
  let current='';
  function add(part) {
    if (!/[\p{L}\p{N}]/u.test(part)) return;
    if (part.length>max) {
      for (const word of part.split(/\s+/)) {
        if(word.length<=max) add(word);
        else for(let i=0;i<word.length;i+=max) add(word.slice(i,i+max));
      }
      return;
    }
    if (current&&current.length+1+part.length>max) { chunks.push(current);current=''; }
    current=current?current+' '+part:part;
  }
  for (const row of text.split('\n')) {
    const line=row.trim().replace(/^[^a-zа-яё0-9\p{L}\p{N}]+/iu,'');
    if(!line) continue;
    for(const phrase of line.split(/(?<=[.!?])\s+/u)) add(phrase);
    if(current&&row!==text&&!/[.!?]$/.test(current)&&current.length<max) current+='.';
  }
  if(current)chunks.push(current);
  return chunks;
}
