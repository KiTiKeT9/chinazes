// Keep independent groups of VP8 frames. Eviction never splits a GOP, so the
// exported WebM begins with a decodable frame even after hours of gameplay.
export function replayBuffer(seconds, maxBytes = 72 * 1024 * 1024) {
  const groups = [];
  let size = 0, end = 0;
  return {
    add(frame) {
      if (frame.key) groups.push({start:frame.ms, size:0, frames:[]});
      if (!groups.length) return;
      const group = groups.at(-1);
      group.frames.push(frame);
      group.size += frame.data.length;
      size += frame.data.length;
      end = frame.ms;
      while (groups.length && (size > maxBytes || groups[0].start < end - seconds*1000))
        size -= groups.shift().size;
    },
    duration() { return groups.length ? (end-groups[0].start)/1000 : 0; },
    export(width, height) {
      if (!groups.length) throw Error('Буфер ещё пуст.');
      return webm(groups, width, height, end);
    },
  };
}

function integer(n) {
  const bytes = [];
  do { bytes.unshift(n & 255); n = Math.floor(n / 256); } while (n);
  return new Uint8Array(bytes);
}
function element(id, payload) {
  const parts = Array.isArray(payload) ? payload :
    [typeof payload==='string' ? new TextEncoder().encode(payload) :
      typeof payload==='number' ? integer(payload) : payload];
  const size = parts.reduce((sum,part)=>sum+part.byteLength,0);
  // A fixed-width 4-byte EBML size is sufficient for the whole bounded buffer.
  if (size >= 0x0fffffff) throw Error('Слишком большой клип.');
  return [integer(id),integer(0x10000000 + size), ...parts];
}
function webm(groups, width, height, end) {
  const start = groups[0].start;
  const header = element(0x1a45dfa3,[
    ...element(0x4286,1),...element(0x42f7,1),...element(0x42f2,4),...element(0x42f3,8),
    ...element(0x4282,'webm'),...element(0x4287,2),...element(0x4285,2),
  ]);
  const duration = new Uint8Array(8);
  new DataView(duration.buffer).setFloat64(0,end-start+1000/24);
  const info = element(0x1549a966,[
    ...element(0x2ad7b1,1000000),...element(0x4489,duration),
    ...element(0x4d80,'Chinazes'),...element(0x5741,'Chinazes'),
  ]);
  const tracks = element(0x1654ae6b,element(0xae,[
    ...element(0xd7,1),...element(0x73c5,1),...element(0x83,1),...element(0x86,'V_VP8'),
    ...element(0xe0,[...element(0xb0,width),...element(0xba,height)]),
  ]));
  const parts = [...info,...tracks], cues = [];
  let offset = parts.reduce((sum,p)=>sum+p.length,0);
  for (const group of groups) {
    const time = group.start-start;
    const blocks = element(0xe7,time);
    for (const frame of group.frames) {
      const dt = frame.ms-group.start;
      blocks.push(...element(0xa3,[new Uint8Array([0x81,dt>>8,dt&255,frame.key?128:0]), frame.data]));
    }
    cues.push(...element(0xbb,[...element(0xb3,time),...element(0xb7,[...element(0xf7,1),...element(0xf1,offset)])]));
    const cluster = element(0x1f43b675,blocks);
    parts.push(...cluster);
    offset += cluster.reduce((sum,p)=>sum+p.length,0);
  }
  parts.push(...element(0x1c53bb6b,cues));
  return new Blob([...header,...element(0x18538067,parts)],{type:'video/webm'});
}

export async function encodeReplay(track, seconds, status, failure) {
  const reader = new MediaStreamTrackProcessor({track}).readable.getReader();
  const buffer = replayBuffer(seconds);
  let encoder, width, height, stopped = false, first, lastKey = -Infinity, last = -Infinity, announced=-1;
  function stop() {
    stopped = true;
    track.stop();
    reader.cancel().catch(()=>{});
    if (encoder && encoder.state!=='closed') encoder.close();
  }
  function failed() {
    if (!stopped) { stop(); failure(); }
  }
  function configure(frame) {
    const scale = Math.min(1,1280/frame.displayWidth,720/frame.displayHeight);
    width = Math.max(2,2*Math.floor(frame.displayWidth*scale/2));
    height = Math.max(2,2*Math.floor(frame.displayHeight*scale/2));
    encoder = new VideoEncoder({
      error:failed,
      output(chunk) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        buffer.add({ms:Math.round((chunk.timestamp-first)/1000),key:chunk.type==='key',data});
        const second=Math.floor(buffer.duration());
        if (announced!==second) {announced=second;status(second);}
      },
    });
    encoder.configure({codec:'vp8',width,height,bitrate:3000000,framerate:24,latencyMode:'realtime'});
  }
  async function pump() {
    while (!stopped) {
      const {value:frame,done} = await reader.read();
      if (done) return failed();
      try {
        if (stopped) break;
        if (!encoder) { first = frame.timestamp; configure(frame); }
        if (frame.timestamp-last < 39000 || encoder.encodeQueueSize>3) continue;
        last=frame.timestamp;
        const keyFrame = last-lastKey >= 1000000;
        if (keyFrame) lastKey=last;
        encoder.encode(frame,{keyFrame});
      } finally { frame.close(); }
    }
  }
  pump().catch(failed);
  return {stop, async save() {
    if (!encoder || stopped || buffer.duration()<0.5) throw Error('Буфер ещё пуст.');
    await encoder.flush();
    lastKey = -Infinity;
    return buffer.export(width,height);
  }};
}
