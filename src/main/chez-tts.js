const { spawn } = require('node:child_process');
const path = require('node:path');

// Fixed script only. The message travels as UTF-8 data on stdin.
// Windows reports viseme timestamps relative to the beginning of the generated WAV.
const renderSpeech = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
$text = $request.text
Add-Type -AssemblyName System.Speech
$s = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$audio = [IO.MemoryStream]::new()
try {
  if ($request.list) {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $names = @($s.GetInstalledVoices() | Where-Object {
      $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'ru'
    } | ForEach-Object { $_.VoiceInfo.Name })
    [Console]::Out.Write((ConvertTo-Json -Compress -InputObject $names))
    exit 0
  }
  $voice = $null
  foreach ($candidate in $s.GetInstalledVoices()) {
    if ($candidate.Enabled -and $candidate.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'ru') {
      if ($candidate.VoiceInfo.Name -eq $request.voice) { $voice = $candidate; break }
      if (!$voice -or $candidate.VoiceInfo.Name -match 'Irina') { $voice = $candidate }
    }
  }
  if ($null -eq $voice) { exit 3 }
  $s.SelectVoice($voice.VoiceInfo.Name)
  $fmt = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $s.SetOutputToAudioStream($audio, $fmt)
  Register-ObjectEvent -InputObject $s -EventName VisemeReached -SourceIdentifier mouth
  $s.Speak($text)
  $s.SetOutputToNull()
  $cues = @(Get-Event | ForEach-Object {
    $eventArgs = $_.SourceEventArgs
    [PSCustomObject]@{ ms=[int]$eventArgs.AudioPosition.TotalMilliseconds; id=$eventArgs.Viseme }
  })
  [Console]::Out.Write((ConvertTo-Json -Compress -Depth 4 -InputObject @{
    cues=$cues; pcm=[Convert]::ToBase64String($audio.ToArray())
  }))
} finally {
  Unregister-Event -SourceIdentifier mouth -ErrorAction SilentlyContinue
  $s.Dispose()
  $audio.Dispose()
}
exit 0
`;

const piper=require('./chez-piper');
const kit=require('./chez-speechkit');
const silero=require('./chez-silero');
const root=()=>path.join(require('electron').app.getPath('userData'),'voices');
function voiceCatalog(){
  return {packs:piper.catalog(root()),silero:silero.catalog(root()),speechkit:!!kit.read()};
}
const jobs = new Map();
function cancelSpeech(sender) {
  jobs.get(sender)?.kill();
  piper.dispose(sender,true);
  silero.dispose(sender,true);
}

async function synthesize(sender, text, voice, engine='native', rate=1, expression) {
  if (process.platform !== 'win32' || typeof text !== 'string' || !text.trim() || text.length > 1000)
    return null;
  cancelSpeech(sender);
  const speed=[0.88,1,1.14].includes(rate)?rate:1;
  if(engine==='silero') return silero.voice(sender,root(),voice,text,speed,expression);
  if(engine==='piper') return piper.voice(sender,root(),voice,text,speed);
  if(engine==='speechkit'){
    const controller=new AbortController();
    const job={kill:()=>controller.abort()};
    jobs.set(sender,job);
    sender.once('destroyed',job.kill);
    try{return await kit.speechKit(text,voice,speed,kit.read(),controller.signal);}
    catch{return null;}
    finally{sender.removeListener('destroyed',job.kill);if(jobs.get(sender)===job)jobs.delete(sender);}
  }
  return render(sender, { text, voice: typeof voice === 'string' ? voice.slice(0, 180) : '' });
}
let names;
function voices(sender) {
  if (process.platform !== 'win32') return [];
  return (names ||= render(sender, { list: true }).then((result) => {
    if (!Array.isArray(result)) {
      names = null;
      return [];
    }
    return result;
  }));
}
function render(sender, request) {
  return new Promise((resolve) => {
    const exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const child = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', renderSpeech], {
      windowsHide: true,
      timeout: 18000,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    if (!request.list) jobs.set(sender, child);
    const cancel = () => child.kill();
    sender.once('destroyed', cancel);
    const chunks = [];
    child.stdout.on('data', (data) => chunks.push(data));
    child.on('error', () => resolve(null));
    child.on('close', (code) => {
      sender.removeListener('destroyed', cancel);
      if (jobs.get(sender) === child) jobs.delete(sender);
      try {
        resolve(code === 0 && !child.killed ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null);
      } catch {
        resolve(null);
      }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(request), 'utf8');
  });
}
module.exports = { synthesize, cancelSpeech, voices,voiceCatalog,
  installVoice:id=>id==='silero-ru'?silero.install(root()):piper.install(root(),id),saveSpeechKey:kit.save };
