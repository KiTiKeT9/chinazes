// One SDK instance per run. The authtoken travels only over the parent IPC pipe.
process.on('disconnect', () => process.exit(0));
process.once('message', async ({ addr, authtoken }) => {
  try {
    const ngrok = require('@ngrok/ngrok');
    if (!authtoken) return process.send({ type: 'loaded' });
    const listener = await ngrok.forward({
      addr,
      authtoken,
      onStatusChange: (status) => process.send({ type: 'status', status }),
    });
    const url = new URL(listener.url());
    if (url.href !== url.origin + '/') throw Error('Invalid ngrok endpoint');
    process.send({ type: 'url', url: url.origin });
  } catch (error) {
    // SDK errors can contain credentials. Only expose a numeric diagnostic identifier.
    const code = String(error?.message || '').match(/ERR_NGROK_\d+/)?.[0];
    process.send({ type: 'error', code });
  }
});
