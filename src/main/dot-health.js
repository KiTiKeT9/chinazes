// /readyz can be 200 even when the control plane refuses every poll.
function pollHealth(metrics, previous = {}, now = Date.now()) {
  const count = name => Number(metrics.match(new RegExp('^commands_poll_' + name + '(?:\\{[^}]*\\})? (\\S+)', 'm'))?.[1] || 0);
  const cycles = count('cycles_total');
  const errors = count('errors_total');
  const last = count('last_successful_timestamp_seconds');
  const denied = metrics.split('\n').reduce((total, line) => {
    if (!line.startsWith('http_client_request_duration_seconds_count{') ||
        !line.includes('/poll"') || !/http_response_status_code="40[13]"/.test(line)) return total;
    return total + Number(line.split(' ').pop());
  }, 0);
  const rejected = denied > (previous.denied || 0) ||
    (previous.rejected && cycles - errors <= previous.cycles - previous.errors);
  const ready = !rejected && cycles > errors && last > 0 && now - last * 1000 < 120000;
  return { cycles, errors, denied, rejected, ready };
}

// Only diagnose a rejected poll. Never send the user's tunnel ID or key.
async function regionBlocked(request = fetch) {
  try {
    const response = await request('https://api.openai.com/v1/models', {
      redirect: 'error', signal: AbortSignal.timeout(3500),
    });
    if (response.status !== 403) {
      await response.body?.cancel();
      return false;
    }
    return (await response.json()).error?.code === 'unsupported_country_region_territory';
  } catch {
    return false;
  }
}
module.exports = { pollHealth, regionBlocked };
