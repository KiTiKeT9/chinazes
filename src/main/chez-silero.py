"""Offline Silero worker. Only the application supplies the model path and digest."""
import base64
import ctypes
import hashlib
import json
import sys
from html import escape

out = sys.stdout
sys.stdout = sys.stderr
model_path, digest = sys.argv[1:]
with open(model_path, 'rb') as package:
    if hashlib.file_digest(package, 'sha256').hexdigest() != digest:
        raise RuntimeError('Invalid Silero model')
    package.seek(0)
    import torch
    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    model = torch.package.PackageImporter(package).load_pickle('tts_models', 'model')


def colour_voice(samples, ratio):
    # Move the broad vocal resonances, retaining the original harmonics,
    # phase, unvoiced consonants and duration. Pitch comes from the model.
    if ratio == 1 or samples.numel() < 1024:
        return samples
    window = torch.hann_window(1024)
    spectrum = torch.stft(samples, 1024, 256, window=window, return_complex=True)
    envelope = spectrum.abs().clamp_min(1e-4).log().T.unsqueeze(1)
    for _ in range(2):
        envelope = torch.nn.functional.avg_pool1d(envelope, 15, 1, 7, count_include_pad=False)
    envelope = envelope[:, 0].T
    bins = torch.arange(spectrum.shape[0])
    target = bins / ratio
    left = target.floor().long()
    shifted = torch.lerp(envelope[left], envelope[left+1], (target-left)[:, None])
    weight = ((5800 - bins * 48000 / 1024) / 2000).clamp(0, 1)[:, None]
    gain = ((shifted - envelope) * weight).clamp(-0.52, 0.52).exp()
    return torch.istft(spectrum * gain, 1024, 256, window=window, length=samples.numel())


def prosody(phrases):
    tags = []
    for part in phrases:
        text = escape(part['text'], quote=False)
        if part.get('focus'):
            word = escape(part['focus'], quote=False)
            text = text.replace(word, f'*{word}*', 1)
        tags.append(f'<prosody rate="{part["rate"]}%" pitch="{part["pitch"]:+d}%">{text} </prosody>')
        if part['pause']:
            tags.append(f'<break time="{part["pause"]}ms"/>')
    return '<speak>' + ''.join(tags) + '</speak>'


@torch.inference_mode()
def render(request):
    args = dict(speaker=request['id'], sample_rate=48000, put_accent=True, put_yo=True,
                put_stress_homo=True, put_yo_homo=True)
    try:
        samples = model.apply_tts(ssml_text=prosody(request['phrases']), intensity=request['intensity'], **args)
    except (RuntimeError, ValueError, AssertionError, IndexError):
        # The emphasis predictor can reject a word alignment. Keep the reply.
        rate = round(request['speed'] * 100)
        text = escape(request['text'], quote=False)
        samples = model.apply_tts(ssml_text=f'<speak><prosody rate="{rate}%">{text}</prosody></speak>', **args)
    if not 0 < samples.numel() <= 48000 * 100:
        return None
    samples = colour_voice(samples, request['colour'])
    samples = samples / (samples.abs().max() / 0.98).clamp_min(1.0)
    pcm = samples.clamp(-1, 1).mul(32767).round().to(torch.int16).contiguous()
    raw = ctypes.string_at(pcm.data_ptr(), pcm.numel() * 2)
    return base64.b64encode(raw).decode('ascii')


for line in sys.stdin:
    try:
        result = render(json.loads(line))
    except Exception:
        result = None
    print(json.dumps(result), file=out, flush=True)
